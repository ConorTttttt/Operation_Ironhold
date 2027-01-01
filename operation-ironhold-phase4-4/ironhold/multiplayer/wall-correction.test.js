/* A joining player running along walls must not be yanked about by the host's
   corrections. Uses the game's own collision code, motor, wire rounding and
   replay on a small yard of crates, over a clean 40 ms round trip. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {DuoHost,movePlayer}=require('./duo-core.js'),{replayUnacknowledged}=require('./stability.js');
const {compact}=require('./net-snapshot.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function source(name){const from=html.indexOf('function '+name+'(');let i=html.indexOf('{',from),depth=0;
  for(;;i++){if(html[i]==='{')depth++;else if(html[i]==='}'&&!--depth)return html.slice(from,i+1);}}
const crates=[];for(let x=-6;x<=6;x+=3)for(let z=-6;z<=6;z+=3)
  crates.push({minX:x-.45,maxX:x+.45,minZ:z-.7,maxZ:z+.7,minY:0,maxY:3});
const moveSlide=new Function('colliders','clamp',['blocked','depenetrate','moveSlide'].map(source).join('\n')+'\nreturn moveSlide;')
  (crates,(v,a,b)=>Math.max(a,Math.min(b,v)));
const env={move:(p,dx,dz,height)=>{const v={...p};moveSlide(v,dx,dz,.36,height);return v;},ground:()=>0};
function biggestCorrection(options){
  let seed=5,worst=0;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let run=0;run<40;run++){
    const spawns={p1:{x:20,y:0,z:20},p2:{x:-4.5+3*Math.floor(rnd()*4),y:0,z:-4.5+3*Math.floor(rnd()*4)}};
    const [host,client]=[0,1].map(()=>{const h=new DuoHost({mode:'pvp',...env,spawns});h.startImmediately();return h;});
    const me=client.players.p2,up=[],down=[];let unacked=[],yaw=0,strafe=0;
    for(let t=1;t<=480;t++){
      if(t%60===1){yaw=rnd()*6;strafe=Math.floor(rnd()*3)-1;}
      const c={seq:t,forward:1,strafe,yaw:yaw+t*.004,pitch:0,sprint:false,crouch:false,jump:false,reload:false};
      client.accept(c,'p2');client.step();unacked.push(c);up.push([t+1,c]);
      while(up.length&&up[0][0]<=t)host.accept(up.shift()[1],'p2');
      host.step();
      if(t%3===0)down.push([t+1,JSON.parse(JSON.stringify({p:compact(host.snapshot(),options).players.p2,ack:host.lastConsumedSeq.p2}))]);
      while(down.length&&down[0][0]<=t){const {p,ack}=down.shift()[1];
        unacked=unacked.filter(i=>i.seq>ack);
        const next=replayUnacknowledged(p,unacked,ack,movePlayer,env,{maxReplay:12}).player;
        worst=Math.max(worst,Math.hypot(next.x-me.x,next.z-me.z));Object.assign(me,next);}
    }
  }
  return worst;
}
test('host corrections stay invisible while running along walls',()=>{
  const worst=biggestCorrection({exactPlayer:'p2'});assert.ok(worst<.01,worst+' units');
});
test('a rounded position no longer lands inside a wall and makes the view jump',()=>{
  // Bodies slide along walls with a hair of clearance, more than rounding can use up.
  const worst=biggestCorrection();assert.ok(worst<.05,worst+' units');
});
test('only the joining player\'s motion is exact, and the host sends it that way',()=>{
  const h=new DuoHost({mode:'pvp',...env}),s=h.snapshot();
  s.players.p1.x=s.players.p2.x=1.23456789;s.players.p2.hp=66.66666;
  const out=compact(s,{exactPlayer:'p2'});
  assert.equal(out.players.p2.x,1.23456789);assert.equal(out.players.p1.x,1.235);assert.equal(out.players.p2.hp,66.667);
  s.players.p2.mantleT=.2;assert.equal(compact(s,{exactPlayer:'p2'}).players.p2.x,1.235);
  assert.match(fs.readFileSync(path.join(__dirname,'host-match.js'),'utf8'),/NetSnapshot\.compact\(\{\.\.\.world,[\s\S]{0,900}\},\{exactPlayer:to\}\);/);
});
