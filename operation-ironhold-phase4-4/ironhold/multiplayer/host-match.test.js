/* The host's match on its own: no page, no worker, no drawing. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{TickView}=require('./worker-host.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0};
function playing({hooks,mode='pvp'}={}){
  const sent=[],m=new HostMatch({mode,env:flat,weapons:WEAPONS,worldRayDistance:()=>Infinity,hooks,
    send:(type,p)=>sent.push({type,...p})});
  m.reset({matchId:'m1',matchRevision:4});
  m.receive({type:'hello'},0);m.receive({type:'ready',matchId:'m1',revision:1},0);m.setReady();
  for(let i=0;i<125;i++)m.tick(cmd());
  assert.equal(m.core.state,'playing');return {m,sent};
}
const at=(from,to)=>{const d=[to.x-from.x,to.y-from.y,to.z-from.z],l=Math.hypot(...d);return {x:d[0]/l,y:d[1]/l,z:d[2]/l};};
const eye=p=>({x:p.x,y:p.y+1.72*.92,z:p.z}),chest=p=>({x:p.x,y:p.y+1.72*.63,z:p.z});

test('both players ready up, then get snapshots sixty times a second',()=>{
  const {m,sent}=playing();
  assert.deepEqual(sent[0],{type:'ack',matchId:'m1',matchRevision:4});
  const before=sent.length;for(let i=0;i<60;i++)m.tick(cmd());
  const snaps=sent.slice(before).filter(s=>s.type==='snapshot');
  assert.equal(snaps.length,60);assert.equal(snaps[0].snapshot.matchId,'m1');assert.deepEqual(snaps[0].snapshot.ai,[]);
});
test('a host shot hits, is reported, and is counted for the page',()=>{
  const seen=[],{m,sent}=playing({hooks:{hit:e=>seen.push(e.part),hurt:()=>seen.push('hurt')}});
  const {p1,p2}=m.core.players;
  m.fire({seq:7,aim:at(eye(p1),chest(p2)),weapon:'rifle'});m.tick(cmd());
  assert.deepEqual(seen,['body']);assert.ok(p2.hp<100);assert.equal(p1.mag,29);assert.equal(m.localShotSeq,7);
  assert.equal(sent.find(s=>s.type==='hit-confirmed').target,'p2');
  m.receive({type:'shot',matchId:'m1',seq:1,weapon:'rifle',aim:at(eye(p2),chest(p1))},0);m.tick(cmd());
  assert.equal(seen.at(-1),'hurt');
});
test('a host shot counts where the screen showed the target, not where it has got to',()=>{
  for(const [seen,expected] of [[true,true],[false,false]]){
    let hits=0;const {m}=playing({hooks:{hit:()=>hits++}}),{p1,p2}=m.core.players;
    let seq=0;const run=()=>m.receive({type:'input',matchId:'m1',input:cmd({seq:++seq,forward:1,sprint:true})},0);
    for(let i=0;i<30;i++){run();m.tick(cmd());}
    const shown={tick:m.core.tick,...chest(p2)};
    for(let i=0;i<8;i++){run();m.tick(cmd());}
    assert.ok(Math.abs(p2.z-shown.z)>.4,'target moved clear of where it was drawn');
    m.fire({seq:1,aim:at(eye(p1),shown),weapon:'rifle',view:seen?shown.tick+1:undefined});
    run();m.tick(cmd());assert.equal(hits>0,expected);
  }
});
test('a shot from the joining player is judged at the tick they say they saw',()=>{
  const run=({age,claim,rtt=40})=>{let hurt=0;const {m}=playing({hooks:{hurt:()=>hurt++}}),{p1,p2}=m.core.players;m.rtt=rtt;const seen=[];
    for(let i=0;i<60;i++){m.tick(cmd({forward:1,sprint:true}));seen[m.core.tick]=chest(p1);}
    p2.z=p1.z;p2.x=p1.x+20;const at0=m.core.tick+1-age; // side on, so timing decides the hit
    m.receive({type:'shot',matchId:'m1',seq:1,weapon:'rifle',aim:at(eye(p2),seen[at0]),...(claim?{view:at0}:{})},0);
    m.tick(cmd({forward:1,sprint:true}));return hurt;};
  assert.equal(run({age:4,claim:false}),0,'the average alone looks too far back');
  assert.equal(run({age:4,claim:true}),1);assert.equal(run({age:13,claim:true}),1,'also just after ping rose');
  assert.equal(run({age:18,claim:true,rtt:200}),0,'never more than 250 ms');
  assert.equal(run({age:11,claim:true,rtt:0}),1,'within the trusted range');
});
test('a false claim about what was seen is held near the host\'s own estimate',()=>{
  const {shownDelayMs,rewindTick}=require('./hit-authority.js'),T=1000/60;
  assert.equal(shownDelayMs(1000,undefined,115),115);assert.equal(shownDelayMs(1000,NaN,115),115);assert.equal(shownDelayMs(1000,-5,115),115);
  assert.ok(Math.abs(shownDelayMs(1000,994.5,115)-5.5*T)<1e-6);
  assert.equal(shownDelayMs(1000,0,115),235);assert.equal(shownDelayMs(1000,5000,115),0);assert.equal(shownDelayMs(1000,5000,200),80);
  for(const view of [0,1,900,999,1000,1e9])for(const est of [0,115,600]){
    const t=rewindTick(1000,0,Math.min(500,shownDelayMs(1000,view,est)),{tickRate:60,maxRewindTicks:15});assert.ok(t>=985&&t<=1000);}
});
test('a repeated shot from the joining player fires once',()=>{
  let hurt=0;const {m}=playing({hooks:{hurt:()=>hurt++}}),{p1,p2}=m.core.players;
  const shot={seq:1,after:1,weapon:'rifle',aim:at(eye(p2),chest(p1))};
  m.receive({type:'shot',matchId:'m1',...shot},0);
  for(let s=1;s<=20;s++){m.receive({type:'input',matchId:'m1',input:cmd({seq:s}),shots:[shot]},0);m.tick(cmd());}
  assert.equal(hurt,1);assert.equal(p2.mag,29);
});
test('a silent player freezes the match, and staying away ends it once',()=>{
  let ends=0;const {m,sent}=playing({hooks:{finished:()=>ends++}});
  assert.equal(m.service(500,20),'');assert.equal(m.link.waiting,false);
  assert.equal(m.service(1000,20),'');assert.equal(m.link.waiting,true);
  const pings=()=>sent.filter(s=>s.type==='ping').length,before=pings();
  for(let t=1020;t<3000;t+=20)m.service(t,20);assert.ok(pings()-before>=7,'keeps asking');
  m.receive({type:'pong',nonce:-1},3000);m.receive({type:'ping',nonce:1},3000);
  assert.equal(m.service(3020,20),'resumed');assert.equal(m.link.waiting,false);
  let lost=0;for(let t=3040;t<30000;t+=20)if(m.service(t,20)==='lost')lost++;
  assert.equal(lost,1);m.tick(cmd());m.tick(cmd());
  assert.equal(ends,1);assert.equal(m.core.reason,'peer-disconnected');
});
test('co-op enemies step before hits are judged, and only they can be shot',()=>{
  const order=[];const enemy={id:'ai-3',kind:'ai',team:'ai',alive:true,lifeId:0,eye:{x:0,y:1.6,z:10},
    hitboxes:[{part:'head',center:{x:0,y:1.58,z:10},half:{x:.5,y:.5,z:.5}}]};
  const {m}=playing({mode:'coop',hooks:{stepWorld:()=>order.push('step'),actors:()=>{order.push('actors');return [enemy];},
    hitActor:(id,pellet)=>{order.push(id+pellet.part);return true;},world:()=>({kills:2,ai:[{hp:5}]})}});
  order.length=0;m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'rifle'});m.tick(cmd());
  assert.deepEqual(order,['step','actors','ai-3head']);assert.equal(m.snapshot().kills,2);
});
test('the page draws even motion from the worker however late frames run',()=>{
  const v=new TickView(),p=(x,lifeId=0)=>({x,y:0,z:0,yaw:0,alive:true,crouch:false,lifeId});
  const DT=1000/60,OFF=5000;let out=[];
  for(let i=0;i<60;i++)v.push(i*DT,OFF+i*DT+(i%7?.2:2.5),i,p(i)),out.push(v.sample(OFF+i*DT+3).player.x);
  const steps=out.slice(5).map((x,i,a)=>i?x-a[i-1]:1);
  assert.ok(steps.every(s=>Math.abs(s-1)<.02),steps.join());
  v.push(60*DT,OFF+60*DT,60,p(0,1));
  const s=v.sample(OFF+60*DT+DT*.7);assert.ok(s.player.x===59||s.player.x===0,'no slide across a respawn');
});
test('a page that predicts the host player has every command played once and answered',()=>{
  const m=new HostMatch({mode:'pvp',env:flat,weapons:WEAPONS,worldRayDistance:()=>Infinity,send(){},bufferHost:true});
  m.reset({matchId:'m',matchRevision:1});m.core.startImmediately();
  const alone=new DuoHost({mode:'pvp',...flat});alone.startImmediately();let seq=0;
  // Commands arrive in bursts of three, as from a page drawing at 20 frames a second.
  for(let f=0;f<40;f++){for(let i=0;i<3;i++){const c=cmd({seq:++seq,forward:1,yaw:f*.1});m.hostInput(c);alone.accept(c,'p1');alone.step();}
    for(let i=0;i<3;i++)m.tick();}
  for(let i=0;i<8&&m.core.lastConsumedSeq.p1<seq;i++)m.tick();
  assert.equal(m.core.lastConsumedSeq.p1,seq);
  assert.ok(Math.hypot(m.core.players.p1.x-alone.players.p1.x,m.core.players.p1.z-alone.players.p1.z)<1e-9);
});
test('the shooter is told which hit killed, whoever fired it',()=>{
  const seen=[],{m,sent}=playing({hooks:{hit:e=>seen.push(e)}}),{p1,p2}=m.core.players;
  m.fire({seq:1,aim:at(eye(p1),chest(p2)),weapon:'rifle'});m.tick(cmd());
  p1.hp=p2.hp=1;p1.armor=p2.armor=0;
  m.receive({type:'shot',matchId:'m1',seq:1,weapon:'rifle',aim:at(eye(p2),chest(p1))},0);m.tick(cmd());
  assert.deepEqual(seen,[{part:'body',seq:1,killed:false,target:'p2'}]);
  assert.deepEqual(sent.filter(s=>s.type==='hit-confirmed').map(s=>[s.shooter,s.killed]),[['p1',false],['p2',true]]);
});
test('the rifle fires 760 rounds a minute at any frame rate, for both players',()=>{
  // The page's own trigger lines, run at each frame rate.
  const step=html.match(/player\.fireCooldown = (player\.fireCooldown>0 .*?);/)[1],add=html.match(/player\.fireCooldown \+= (60\/w\.rpm);/)[1];
  const cool=new Function('player','dt','return '+step),gap=new Function('w','return '+add)(WEAPONS[0]);
  for(const fps of [30,45,60,75,90,120,144,165,240])for(const id of ['p1','p2']){
    const {m}=playing(),player={fireCooldown:0},start=m.core.tick,p=m.core.players[id];let seq=0;
    const aim={x:0,y:1,z:0};
    for(let f=0;f<fps*2;f++){
      while(m.core.tick-start<Math.floor(f*60/fps))m.tick(cmd());
      player.fireCooldown=cool(player,1/fps);if(player.fireCooldown>0||seq>=25)continue;
      player.fireCooldown+=gap;seq++;
      if(id==='p1')m.fire({seq,aim,weapon:'rifle'});else m.receive({type:'shot',matchId:'m1',seq,weapon:'rifle',aim},0);
      if(seq===25)assert.ok(Math.abs(f/fps-24*60/760)<=1/fps+1e-9,`${fps} fps took ${f/fps} s`);
    }
    for(let i=0;i<10;i++)m.tick(cmd());
    assert.equal(seq,25);assert.equal(p.mag,5,`${fps} fps ${id}: every shot counted`);
  }
});
test('holding early shots never lets a gun beat its fire rate',()=>{
  const {m}=playing(),{p1}=m.core.players;
  for(let i=0;i<60;i++){m.fire({seq:i+1,aim:{x:0,y:1,z:0},weapon:'rifle'});m.tick(cmd());}
  assert.ok(30-p1.mag<=13,`${30-p1.mag} shots in a second`);
});
test('a full close shotgun hit kills a healthy, armoured player; a rifle still needs five',()=>{
  for(const [weapon,index,metres,shots] of [['shotgun',1,4,1],['rifle',0,4,5]]){
    const {m}=playing(),{p1,p2}=m.core.players;m.core.endProtection('p2');
    for(let i=0;i<70;i++)m.tick(cmd({weapon:index,ads:true}));
    let n=0;while(p2.alive&&n<9){n++;Object.assign(p2,{x:p1.x,z:p1.z-metres,vx:0,vz:0});
      m.tick(cmd({weapon:index,ads:true}));m.fire({seq:n,aim:at(eye(p1),chest(p2)),weapon});
      for(let i=0;i<40;i++)m.tick(cmd({weapon:index,ads:true}));}
    assert.equal(n,shots,weapon);
  }
});
test('a crouched head is as tall a target as a standing one, from any side',()=>{
  const {rayBox}=require('./hit-authority.js'),{playerActor}=require('./host-match.js');
  for(const crouch of [false,true])for(const [ox,oz] of [[0,9],[9,0],[0,-9],[-9,0]]){
    const boxes=playerActor('x',{x:0,y:0,z:0,crouch,alive:true,lifeId:0}).hitboxes,tall={head:0,body:0,legs:0};let gaps=0;
    const top=crouch?1.12:1.76;
    for(let y=.005;y<top;y+=.01){let best=null;for(const b of boxes){const d=rayBox({x:ox,y,z:oz},{x:-ox/9,y:0,z:-oz/9},b,50);
      if(Number.isFinite(d)&&(!best||d<best.d))best={d,part:b.part};}
      if(best)tall[best.part]++;else gaps++;}
    assert.ok(tall.head>=33&&tall.head<=35,`head ${tall.head} cm`);assert.ok(tall.body>=40&&tall.legs>=30&&gaps<=1,JSON.stringify({tall,gaps}));
  }
});
