/* Hunted: who is hunted, who scores, and that bots, a new host and the network can play it. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{fill}=require('./bot-player.js'),logic=require('./mode-hunted.js');
const wire=require('../network/compact-wire.cjs');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const IDS=['p1','p2','p3','p4'],env={ground:()=>0,move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz})};
const spawnPoints=[[-20,-20],[20,-20],[-20,20],[20,20],[0,24],[0,-24]].map(([x,z])=>({x,y:0,z,yaw:0}));
function start(){
  const core=new DuoHost({mode:'pvp',rules:'hunted',ids:IDS,...env,spawnPoints,onThrow(){}});core.startImmediately();
  const kill=(victim,by)=>{for(const id of IDS){if(!core.players[id].alive)core.respawn(id);core.endProtection(id);}
    for(let i=0;i<9&&core.players[victim].alive;i++)core.damage(victim,500,by);assert.equal(core.players[victim].alive,false);};
  const points=()=>IDS.map(id=>core.sideScore(id));
  return {core,kill,points};
}

test('the first kill makes the hunted, and killing the hunted takes their place',()=>{
  const {core,kill,points}=start();assert.equal(core.play.hunted,null);
  core.players.p1.hp=30;kill('p2','p1');
  assert.equal(core.play.hunted,'p1');assert.deepEqual([core.players.p1.hp,core.players.p1.armor],[200,100]);
  kill('p1','p3');
  assert.equal(core.play.hunted,'p3');assert.deepEqual(points(),[1,0,1,0]);
  core.respawn('p1');assert.equal(core.players.p1.hp,100);assert.equal(core.players.p1.most,undefined);
});
test('a hunter who kills a hunter scores nothing; the hunted scores and heals, never above full',()=>{
  const {core,kill,points}=start();kill('p2','p1');
  kill('p3','p4');assert.equal(core.play.hunted,'p1');assert.deepEqual(points(),[1,0,0,0]);
  core.players.p1.hp=60;kill('p3','p1');assert.equal(core.players.p1.hp,110);
  core.players.p1.hp=190;kill('p3','p1');assert.equal(core.players.p1.hp,200);
  assert.deepEqual(points(),[3,0,0,0]);
});
test('nobody is hunted after the hunted blows themselves up, leaves, or dies to someone already dead',()=>{
  for(const end of [g=>g.kill('p1','p1'),g=>g.kill('p1','ai'),g=>g.core.setAway('p1'),
    g=>{g.core.players.p2.alive=false;g.core.players.p1.shield=undefined;while(g.core.players.p1.alive)g.core.damage('p1',500,'p2');}]){
    const g=start();g.kill('p2','p1');end(g);assert.equal(g.core.play.hunted,null);
    g.kill('p4','p3');assert.equal(g.core.play.hunted,'p3');
  }
});
test('fifteen points win, not fifteen kills',()=>{
  const {core,kill}=start();kill('p2','p1');
  for(let i=0;i<17;i++)kill('p3','p4');core.step();assert.equal(core.state,'playing');
  for(let i=0;i<14;i++)kill('p2','p1');core.step();
  assert.equal(core.state,'finished');assert.deepEqual(core.leaders(),['p1']);
});
test('everyone else sees a marker on the hunted, who is told they are it',()=>{
  const {core,kill}=start();kill('p2','p1');
  const see=me=>logic.hud(core.play,{me,name:id=>id});
  assert.equal(see('p1').marks,undefined);assert.match(see('p1').line,/YOU ARE THE HUNTED/);
  for(const me of ['p2','p3','p4'])assert.equal(see(me).marks[0].player,'p1');
  assert.equal(logic.news({hunted:null},core.play,{me:'p1',name:id=>id})[0].text,'YOU ARE THE HUNTED');
  assert.deepEqual(logic.news({hunted:'p1'},core.play,{me:'p2',name:id=>id}),[]);
});
/** A match of bots, with one place played by nobody. */
function bots(resume){
  const world={blocked:()=>false,groundAt:()=>0,ceilingAt:()=>Infinity,worldRayDistance:()=>Infinity};let now=0,last=null;
  const channel=fill(null,{room:'r',mode:'pvp',rules:'hunted',world,body:{radius:.36,standHeight:1.72},weapons:WEAPONS,skill:'hard',ids:IDS.slice(1)});
  const m=new HostMatch({mode:'pvp',rules:'hunted',env:{...env,spawnPoints},weapons:WEAPONS,worldRayDistance:()=>Infinity,ids:IDS,bots:IDS.slice(1),
    send:(type,d,to)=>{if(type==='snapshot')last=d.snapshot;channel.postMessage({type,role:'host',...d},to);}});
  channel.onmessage=({data,from,bot})=>m.receive(data,now,from,bot);
  m.reset({matchId:'m',matchRevision:1,resume});m.setReady();
  const run=(n,until=()=>false)=>{for(let i=0;i<n&&!until();i++){now+=1000/60;m.service(now,1000/60);m.tick({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false});}};
  return {m,core:m.core,run,last:()=>last};
}
test('bots play it to the end, and go for the hunted',()=>{
  const g=bots(),seen=new Set();let of=0,others=0;
  const was=g.core.logic.killed;
  g.core.logic={...g.core.logic,killed(core,v,k){const h=core.play.hunted;if(h&&k&&k!==h)v===h?of++:others++;was(core,v,k);seen.add(core.play.hunted);}};
  g.run(40000,()=>g.core.state==='finished');
  assert.equal(g.core.state,'finished');assert.equal(Math.max(...Object.values(g.core.play.points)),15);
  assert.ok(seen.size>=2,'the hunted changes');assert.ok(of>others,`${of} kills of the hunted, ${others} of other hunters`);
});
test('a snapshot crosses the network whole, and a new host carries on from it',()=>{
  const g=bots();g.run(20000,()=>g.core.play?.hunted&&g.last()?.play?.hunted);
  const msg={type:'snapshot',room:'r',mode:'pvp',role:'host',snapshot:JSON.parse(JSON.stringify(g.last()))},packed=wire.pack(msg);
  assert.ok(packed.b,'packed');assert.deepEqual(wire.unpack(packed),msg);assert.ok(packed.b.length<1000,`${packed.b.length}`);
  const next=bots({snapshot:msg.snapshot,was:'p2'});
  // The old host was hunted and has gone, or someone else was and still is.
  const {hunted}=msg.snapshot.play;assert.equal(next.core.play.hunted,hunted==='p2'?null:hunted);
  assert.deepEqual(next.core.play.points,msg.snapshot.play.points);
});
