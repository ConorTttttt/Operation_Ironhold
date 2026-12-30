/* The host must play every movement input the joining player predicted with,
   whatever the two frame rates, the jitter or a lost packet do. Uses the real
   motor, host, fixed clock and replay. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {DuoHost,FixedClock,movePlayer,config}=require('./duo-core.js'),{replayUnacknowledged}=require('./stability.js');
const env={move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
const cmd=(seq,o={})=>({seq,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,jumpPress:0,reloadPress:0,...o});
const host=()=>{const h=new DuoHost({mode:'pvp',...env,bufferInputs:true});h.startImmediately();return h;};
/** 40 s of zig-zag walking. Returns correction sizes and how far the host runs behind. */
function match({hostFps=60,clientFps=60,jitter=0,loss=0,drift=1}){
  let seed=9;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const h=host(),c=new DuoHost({mode:'pvp',...env}),hc=new FixedClock(),cc=new FixedClock(),me=c.players.p2;c.startImmediately();
  let up=[],down=[],unacked=[],seq=0,nextHost=3,nextClient=0;const off=[],behind=[];
  for(let ms=0;ms<40000;ms++){
    if(ms>=nextClient){nextClient+=1000/clientFps;cc.advance(drift/clientFps,()=>{
      const i=cmd(++seq,{forward:1,strafe:Math.floor(seq/40)%2?1:-1,yaw:seq*.01});
      c.accept(i,'p2');c.step();unacked.push(i);if(rnd()>=loss)up.push([ms+20+rnd()*jitter,i]);});}
    if(ms>=nextHost){nextHost+=1000/hostFps;
      up=up.filter(([at,i])=>at>ms||(h.accept(i,'p2'),false));
      hc.advance(1/hostFps,()=>{h.step();
        if(h.tick%3===0)down.push([ms+20+rnd()*jitter,{p:{...h.players.p2},ack:h.lastConsumedSeq.p2}]);});}
    down=down.filter(([at,s])=>{if(at>ms)return true;
      unacked=unacked.filter(i=>i.seq>s.ack);
      const p=replayUnacknowledged(s.p,unacked,s.ack,movePlayer,env,{maxReplay:30}).player;
      if(ms>3000){off.push(Math.hypot(p.x-me.x,p.z-me.z));behind.push(unacked.length);}
      Object.assign(me,p);return false;});
  }
  off.sort((a,b)=>a-b);behind.sort((a,b)=>a-b);
  return {p95:off[Math.floor(off.length*.95)],visible:off.filter(d=>d>.02).length/off.length,behind:behind[behind.length>>1]};
}
for(const hostFps of [20,30,45,60,144])for(const clientFps of [30,60,144])
  test(`no corrections with the host at ${hostFps} fps and the joining player at ${clientFps} fps`,()=>{
    const r=match({hostFps,clientFps});assert.ok(r.visible<.01,JSON.stringify(r));assert.ok(r.behind<=12,JSON.stringify(r));
  });
test('uneven packet timing causes next to no corrections',()=>{
  for(const jitter of [5,15,30]){const r=match({jitter});assert.ok(r.visible<.02,jitter+' ms: '+JSON.stringify(r));}
});
test('a lost input is filled in, so only direction changes can be off',()=>{
  const r=match({jitter:5,loss:.02});assert.ok(r.p95<.02,JSON.stringify(r));
});
test('a joining player whose clock runs fast does not build up delay',()=>{
  const r=match({drift:1.005});assert.ok(r.behind<=10,JSON.stringify(r));
});
test('inputs are played once each, in order, and acknowledged only when played',()=>{
  const h=host();for(let s=1;s<=3;s++)h.accept(cmd(s,{forward:1}),'p2');
  assert.equal(h.accept(cmd(2),'p2'),false);
  for(let s=1;s<=3;s++){h.step();assert.equal(h.lastConsumedSeq.p2,s);}
  const x={...h.players.p2};h.step();assert.equal(h.players.p2.z,x.z,'waits for the next input');assert.equal(h.lastConsumedSeq.p2,3);
});
test('a silent joining player still falls and stops, and a long stall is not replayed',()=>{
  const h=host(),p=h.players.p2;h.accept(cmd(1,{forward:1,jump:true}),'p2');h.step();assert.ok(p.y>0);
  for(let i=0;i<150;i++)h.step();assert.equal(p.y,0);assert.ok(Math.hypot(p.vx,p.vz)<.1);
  for(let s=2;s<200;s++)h.accept(cmd(s),'p2');h.step();
  assert.ok(199-h.lastConsumedSeq.p2<=10,'backlog '+(199-h.lastConsumedSeq.p2));
});
test('a jump or reload tap survives a dropped backlog and happens once',()=>{
  const h=host(),p=h.players.p2;p.mag=5;
  h.accept(cmd(1),'p2');h.step();
  h.accept(cmd(2,{jumpPress:1,reloadPress:1}),'p2');for(let s=3;s<60;s++)h.accept(cmd(s,{jumpPress:1,reloadPress:1}),'p2');
  h.step();assert.ok(p.vy>0);assert.ok(p.reloadUntil>0);
  const until=p.reloadUntil;for(let i=0;i<5;i++)h.step();assert.equal(p.reloadUntil,until);assert.equal(p.jumpsLeft,1);
});
test('inputs queued before death never move the next life',()=>{
  const h=host(),p=h.players.p2;for(let s=1;s<=5;s++)h.accept(cmd(s,{forward:1}),'p2');
  h.damage('p2',500,'p1');for(let i=0;i<config.respawnTicks+2;i++)h.step();
  assert.equal(p.alive,true);assert.equal(p.lifeId,1);assert.equal(p.z,24);assert.equal(h.lastConsumedSeq.p2,5);
});
test('the game host buffers the joining player and the client can replay the longer wait',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.match(html,/\{maxReplay:30\}/);
  const hostMatch=fs.readFileSync(path.join(__dirname,'host-match.js'),'utf8');
  assert.match(hostMatch,/DuoHost\(\{mode:this\.mode,bufferInputs:true,/);
  assert.match(hostMatch,/if\(req\.afterSeq>core\.lastConsumedSeq\[id\]&&waited<9\)\{this\.shotQueue\.push\(req\);continue;\}/);
});
