'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost,FixedClock,validateInput,DT,movePlayer,createPlayer,config}=require('./duo-core.js');
const cmd=(seq,extra={})=>({seq,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,...extra});
const env={move:(p,dx,dz)=>({x:p.x+dx,z:p.z+dz}),ground:()=>0,ceiling:()=>Infinity};
const host=(mode='pvp',opts={})=>{const h=new DuoHost({mode,...env,...opts});h.startImmediately();return h;};
test('rejects client-authoritative position, score, health and invalid input',()=>{
 assert.equal(validateInput(cmd(1)),true);
 for(const k of ['x','hp','damage','score','targetId','weaponSlot','timestamp'])
   assert.equal(validateInput(cmd(1,{[k]:9})),false,k);
 for(const c of [cmd(-1),cmd(0,{forward:2}),cmd(0,{yaw:NaN}),cmd(0,{pitch:4})])
   assert.equal(validateInput(c),false);
});
test('unique input sequence numbers per player, replay discarded',()=>{
 const h=host();assert.equal(h.accept(cmd(1),'p1'),true);assert.equal(h.accept(cmd(1),'p2'),true);
 assert.equal(h.accept(cmd(1),'p1'),false);assert.equal(h.accept(cmd(0),'p2'),false);
 assert.equal(h.accept(cmd(2,{hp:1}),'p2'),false);assert.equal(h.accept(cmd(2),'p2'),true);
});
test('two player IDs use identical physics for identical command streams',()=>{
 const h=host('pvp',{spawns:{p1:{x:0,z:0},p2:{x:0,z:0}}});
 for(let i=0;i<80;i++){
  const c=cmd(i,{forward:i<40?1:-1,strafe:.25,yaw:i/20,sprint:i<20,crouch:i>60});
  h.accept(c,'p1');h.accept(c,'p2');h.step();
 }
 for(const k of ['x','y','z','vx','vy','vz','yaw','pitch','height','grounded','jumpsLeft'])
  assert.equal(h.players.p1[k],h.players.p2[k],k);
});
test('collider applies equally to both players, rejects nonfinite map responses',()=>{
 const h=host('pvp',{move:()=>({x:5,z:5})});h.accept(cmd(1,{forward:1}),'p1');
 h.accept(cmd(1,{forward:1}),'p2');h.step();
 assert.equal(h.players.p1.x,5);assert.equal(h.players.p2.z,5);
 const x=host('pvp',{move:()=>({x:NaN,z:4})});assert.throws(()=>x.step(),/invalid map/);
});
test('sprint faster than walking, crouch slower',()=>{
 const distances=[];
 for(const extra of [{},{sprint:true},{crouch:true}]){
  const h=host('pvp',{spawns:{p1:{x:0,z:0},p2:{x:0,z:0}}});
  for(let i=0;i<120;i++){h.accept(cmd(i,{forward:1,...extra}),'p1');h.step();}
  distances.push(-h.players.p1.z);
 }
 assert.ok(distances[1]>distances[0]);assert.ok(distances[0]>distances[2]);
});
test('jump and double jump, no infinite airborne jumps',()=>{
 const h=host();let seq=1;
 h.accept(cmd(seq++,{jump:true}));h.step();assert.ok(h.remote.y>0);
 h.accept(cmd(seq++,{jump:false}));h.step();
 h.accept(cmd(seq++,{jump:true}));h.step();assert.equal(h.remote.jumpsLeft,0);
 const vy=h.remote.vy;h.accept(cmd(seq++,{jump:false}));h.step();
 h.accept(cmd(seq++,{jump:true}));h.step();assert.ok(h.remote.vy<vy);
});
test('mantling requires host callback and bounded ledge height',()=>{
 let ledge=false;const h=host('pvp',{mantle:p=>ledge?{x:p.x,y:p.y+1,z:p.z-1}:null});
 h.accept(cmd(1,{jump:true}));h.step();
 h.accept(cmd(2,{jump:false}));h.step();ledge=true;
 h.remote.vy=0;
 h.accept(cmd(3,{jump:true}));h.step();
 assert.ok(h.remote.mantleT>0);
 for(let i=0;i<40;i++)h.step();assert.equal(h.remote.mantleT,0);
});
test('crouch cannot stand through low ceiling',()=>{
 let height=Infinity;
 const h=host('pvp',{ceiling:()=>height});
 h.accept(cmd(1,{crouch:true}));h.step();assert.equal(h.remote.crouch,true);
 height=1.4;h.accept(cmd(2));h.step();assert.equal(h.remote.crouch,true);
 height=Infinity;h.accept(cmd(3));h.step();assert.equal(h.remote.crouch,false);
});
test('input timeout removes movement command and decays velocity',()=>{
 const h=host();h.accept(cmd(1,{forward:1}));
 for(let i=0;i<20;i++)h.step();const speed=Math.abs(h.remote.vz);
 for(let i=0;i<30;i++)h.step();assert.ok(Math.abs(h.remote.vz)<speed);
});
test('PVP scoring and respawns are per player; life IDs increment',()=>{
 const h=host();assert.equal(h.damage('p1',200,'p2'),true);
 assert.equal(h.players.p1.hp,0);assert.equal(h.score.p2,1);
 assert.equal(h.damage('p1',200,'p2'),false);
 for(let i=0;i<180;i++)h.step();
 assert.equal(h.players.p1.alive,true);assert.equal(h.players.p1.lifeId,1);
 assert.equal(h.players.p1.hp,100);assert.equal(h.players.p1.deaths,1);
});
test('co-op friendly fire rejected both directions, AI damage allowed',()=>{
 const h=host('coop');
 assert.equal(h.damage('p1',200,'p2'),false);
 assert.equal(h.damage('p2',200,'p1'),false);
 assert.equal(h.damage('p1',60,'ai'),true);assert.ok(h.players.p1.hp<100);
});
test('rifle reload is host timed and magazine state is per player',()=>{
 const h=host();h.players.p1.mag=3;h.players.p2.mag=1;
 h.accept(cmd(1,{reload:true}),'p1');h.step();
 assert.equal(h.players.p1.mag,3);
 for(let i=0;i<132;i++)h.step();
 assert.equal(h.players.p1.mag,30);assert.equal(h.players.p2.mag,1);
 assert.equal(h.players.p1.reserve,183);
});
test('match lifecycle: lobby, both ready, countdown, playing, finish',()=>{
 const h=new DuoHost({mode:'pvp',...env});
 assert.equal(h.state,'lobby');h.setReady('p1');h.step();assert.equal(h.state,'lobby');
 h.setReady('p2');assert.equal(h.state,'countdown');
 for(let i=0;i<120;i++)h.step();assert.equal(h.state,'playing');
 h.finish('disconnected');assert.equal(h.state,'finished');assert.equal(h.finish('again'),false);
});
test('match timer and score limit are host controlled',()=>{
 const h=host();h.matchTicks=2;h.step();assert.equal(h.matchTicks,1);
 h.step();assert.equal(h.state,'finished');
 const h2=host();h2.score.p1=9;h2.damage('p2',300,'p1');h2.step();assert.equal(h2.state,'finished');
});
test('clock performs equal number of ticks at 30, 60 and 120 FPS',()=>{
 const counts=[];
 for(const fps of [30,60,120]){let n=0;const c=new FixedClock();
  for(let i=0;i<fps*3;i++)c.advance(1/fps,()=>n++);
  counts.push(n);
 }
 assert.deepEqual(counts,[180,180,180]);
});
test('clock bounds catch-up after tab suspension',()=>{
 const c=new FixedClock();let n=0;c.advance(10,()=>n++);
 assert.equal(n,5);assert.ok(c.dropped>9.8);
});
test('deterministic sequence of inputs and resulting state snapshots',()=>{
 const simulate=()=>{const h=host();for(let i=0;i<180;i++){
  h.accept(cmd(i,{yaw:Math.sin(i/30),forward:i<100?1:0,jump:i===15||i===38}),'p1');h.step();
 }return JSON.stringify(h.snapshot());};
 assert.equal(simulate(),simulate());
});
test('nonfinite ceiling/ground and malformed command cannot poison host',()=>{
 const h=host('coop',{ceiling:()=>NaN});assert.throws(()=>h.step(),/ceiling/);
 const h2=host();assert.equal(h2.accept(cmd(1,{forward:1})),true);
 assert.equal(h2.accept(cmd(2,{forward:Infinity})),false);
 h2.step();assert.ok(h2.remote.z<24);
});
test('co-op squad eliminated ends as failure, not PvP score limit',()=>{
 const h=host('coop');h.damage('p1',400,'ai');h.damage('p2',400,'ai');
 h.step();assert.equal(h.state,'finished');assert.equal(h.reason,'squad-eliminated');
});

test('last-consumed ACK only advances on authoritative simulation steps',()=>{
 const h=new DuoHost({mode:'pvp',...env});h.startImmediately();
 assert.equal(h.accept(cmd(1,{forward:1}),'p2'),true);
 assert.equal(h.lastConsumedSeq.p2,-1);
 h.step();assert.equal(h.lastConsumedSeq.p2,1);
 h.accept(cmd(2),'p2');h.accept(cmd(3),'p2');
 assert.equal(h.lastConsumedSeq.p2,1);
 h.step();assert.equal(h.lastConsumedSeq.p2,3);
});
test('short jump press survives superseding Latest input and does not duplicate',()=>{
 const h=new DuoHost({mode:'pvp',...env});h.startImmediately();
 h.accept(cmd(1,{jump:true,jumpPress:1,reloadPress:0}),'p2');
 h.accept(cmd(2,{jump:false,jumpPress:1,reloadPress:0}),'p2');
 h.step();assert.equal(h.players.p2.grounded,false);assert.ok(h.players.p2.vy>0);
 h.accept(cmd(3,{jump:false,jumpPress:1,reloadPress:0}),'p2');
 h.step();assert.equal(h.players.p2.jumpsLeft,1);
});
test('short reload press survives superseding Latest input and deduplicates',()=>{
 const h=new DuoHost({mode:'pvp',...env});h.startImmediately();
 h.players.p2.mag=10;h.players.p2.inventory[0].mag=10;
 h.accept(cmd(1,{reload:true,reloadPress:1,jumpPress:0}),'p2');
 h.accept(cmd(2,{reload:false,reloadPress:1,jumpPress:0}),'p2');
 h.step();assert.ok(h.players.p2.reloadUntil>h.tick);
 const until=h.players.p2.reloadUntil;
 h.accept(cmd(3,{reload:false,reloadPress:1,jumpPress:0}),'p2');
 h.step();assert.equal(h.players.p2.reloadUntil,until);
});
test('aiming slows movement by 40% and stops a sprint, without a jolt',()=>{
 const run=(p,o,n)=>{let drop=0;for(let i=0;i<n;i++){const v=Math.hypot(p.vx,p.vz);movePlayer(p,cmd(i,{forward:1,...o}),env);
  drop=Math.max(drop,v-Math.hypot(p.vx,p.vz));}return {v:Math.hypot(p.vx,p.vz),drop};};
 for(const [o,full] of [[{},4.9],[{crouch:true},2.35]]){const p=createPlayer(0,0);
  assert.ok(Math.abs(run(p,o,30).v-full)<1e-6);assert.ok(Math.abs(run(p,{...o,ads:true},30).v-full*.6)<1e-6);}
 const p=createPlayer(0,0);assert.ok(Math.abs(run(p,{sprint:true},30).v-7.9)<1e-6);
 const r=run(p,{sprint:true,ads:true},30);assert.ok(Math.abs(r.v-2.94)<1e-6);assert.equal(p.sprint,false);assert.ok(r.drop<.5);
 assert.ok(Math.abs(run(p,{sprint:true},30).v-7.9)<1e-6);
});
