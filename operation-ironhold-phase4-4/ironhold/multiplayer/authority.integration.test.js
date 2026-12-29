/* Phase 3.5 cross-module contract tests: shared motor -> host state -> 3D
   rewind -> validated damage. These are headless, not live WebGL/LAN tests. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost,FixedClock}=require('./duo-core.js');
const {HitHistory,ShotAuthority}=require('./hit-authority.js');
const input=(seq,overrides={})=>({seq,forward:0,strafe:0,yaw:0,pitch:0,
  sprint:false,crouch:false,jump:false,reload:false,...overrides});
const coords={p1:{x:0,y:0,z:10},p2:{x:0,y:0,z:0}};
const env={move:(p,dx,dz)=>({x:p.x+dx,z:p.z+dz}),ground:()=>0,
 ceiling:()=>Infinity,spawns:coords};
const weapons=[{id:'rifle',rpm:760,range:140,damage:31,headMult:2,
 pellets:1,magSize:30,spreadRadians:0,falloffStart:45,falloffRange:60,falloffMin:.55}];
const buildActor=(id,p,team)=>({id,kind:'player',team,alive:p.alive,lifeId:p.lifeId,
 eye:{x:p.x,y:p.y+1.6,z:p.z},hitboxes:p.alive?[{
  part:'body',center:{x:p.x,y:p.y+1.3,z:p.z},half:{x:.35,y:.55,z:.35}}]:[]});
function setup(mode='pvp',cover=[]){
 const host=new DuoHost({mode,...env});host.startImmediately();
 const hist=new HitHistory({maxHistoryTicks:16});
 const shot=new ShotAuthority({history:hist,mode,tickRate:60,maxRewindTicks:9,
   weapons,staticCover:cover});
 shot.admit('peer1','p1','rifle');shot.admit('peer2','p2','rifle');
 const capture=()=>hist.record(host.tick,[buildActor('p1',host.players.p1,'team1'),
    buildActor('p2',host.players.p2,mode==='pvp'?'team2':'team1')]);
 return {host,shot,hist,capture};
}
test('two authorized human peers use the identical resolver in both directions',()=>{
 const {host,shot,capture}=setup();host.step();capture();
 const first=shot.receive('peer1',{seq:1,aim:{x:0,y:0,z:-1}},{nowTick:host.tick});
 const second=shot.receive('peer2',{seq:1,aim:{x:0,y:0,z:1}},{nowTick:host.tick});
 assert.equal(first.pellets[0].targetId,'p2');assert.equal(second.pellets[0].targetId,'p1');
 assert.ok(host.damage(first.pellets[0].targetId,first.pellets[0].damage,first.playerId));
 assert.ok(host.damage(second.pellets[0].targetId,second.pellets[0].damage,second.playerId));
 assert.equal(host.players.p1.hp,84.5);assert.equal(host.players.p2.hp,84.5);
});
test('co-op friendly human is never damaged, regardless of which peer fires',()=>{
 const {host,shot,capture}=setup('coop');host.step();capture();
 for(const [peer,aim] of [['peer1',{x:0,y:0,z:-1}],['peer2',{x:0,y:0,z:1}]]){
  const result=shot.receive(peer,{seq:0,aim},{nowTick:host.tick});
  assert.equal(result.pellets[0].status,'friendly-blocked');
  assert.equal(result.pellets[0].damage,0);
 }
 assert.equal(host.players.p1.hp,100);assert.equal(host.players.p2.hp,100);
});
test('host-side wall prevents both parties shooting through cover',()=>{
 const cover=[{center:{x:0,y:1,z:5},half:{x:2,y:2,z:.5}}];
 const {host,shot,capture}=setup('pvp',cover);host.step();capture();
 for(const [peer,aim] of [['peer1',{x:0,y:0,z:-1}],['peer2',{x:0,y:0,z:1}]]){
  const r=shot.receive(peer,{seq:0,aim},{nowTick:host.tick});
  assert.equal(r.pellets[0].status,'blocked');
 }
 assert.equal(host.score.p1,0);assert.equal(host.score.p2,0);
});
test('shooter cannot claim arbitrary health, positions, damage or score',()=>{
 const {host,shot,capture}=setup();host.step();capture();
 assert.equal(host.accept(input(1,{damage:999}),'p2'),false);
 const r=shot.receive('peer2',{seq:0,aim:{x:0,y:0,z:1},claimedDamage:10000},
  {nowTick:host.tick});assert.equal(r.status,'invalid-input');
 assert.equal(host.players.p1.hp,100);
});
test('server snapshots and positions match across 30/60/120 Hz render input streams',()=>{
 const outputs=[];
 for(const fps of [30,60,120]){
  const clock=new FixedClock();const h=new DuoHost({mode:'pvp',...env});h.startImmediately();
  let seq=0;
  for(let i=0;i<fps*2;i++)clock.advance(1/fps,()=>{
   h.accept(input(seq,{forward:1,strafe:.5,yaw:seq/40}),'p1');
   h.accept(input(seq,{forward:-1,strafe:-.25,yaw:-seq/50}),'p2');
   seq++;h.step();
  });
  outputs.push(h.snapshot());
 }
 assert.deepEqual(outputs[0],outputs[1]);assert.deepEqual(outputs[1],outputs[2]);
});
test('rewind cannot damage a different life after PvP respawn',()=>{
 const {host,shot,hist,capture}=setup();host.step();capture();
 const old=host.players.p2.lifeId;
 host.damage('p2',300,'p1');for(let i=0;i<180;i++)host.step();capture();
 assert.equal(host.players.p2.lifeId,old+1);
 // The current actor is alive but old history is gone; the resolver fails closed.
 const r=shot.receive('peer1',{seq:1,aim:{x:0,y:0,z:-1}},
  {nowTick:host.tick,smoothedRttMs:300});
 assert.equal(r.status,'no-history');
});
