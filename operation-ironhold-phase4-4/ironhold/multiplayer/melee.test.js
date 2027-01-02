'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Melee=require('./melee.js'),{KNIFE}=Melee,{HostMatch}=require('./host-match.js'),{RULES}=require('./duo-core.js'),{bodyBoxes}=require('./hit-authority.js');
const {pack,unpack}=require('../network/compact-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const WEAPONS=[...new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))(),...require('./arsenal.js').NEW_GUNS];
const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0};
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
/** A match where p1, at the origin, looks along -z at p2, who stands `gap` metres away and looks at them. */
function match({gap=1.5,wall=Infinity,hooks,...o}={}){
  const sent=[],m=new HostMatch({mode:'pvp',env:flat,weapons:WEAPONS,worldRayDistance:()=>wall,send:(type,p,to)=>sent.push({type,...p,to}),hooks,...o});
  m.reset({matchId:'m',matchRevision:1});m.core.startImmediately();
  const {p1,p2}=m.core.players;Object.assign(p1,{x:0,y:0,z:0,yaw:0});Object.assign(p2,{x:0,y:0,z:-gap,yaw:Math.PI});
  delete p1.shield;delete p2.shield;
  let press=0;const turn={p1:0};
  const run=(n,extra={})=>{while(n-->0)m.tick(cmd({yaw:turn.p1,knifePress:press,...extra}));};
  run(1);
  return {m,core:m.core,p1,p2,sent,turn,run,stab(){press++;run(KNIFE.wind+KNIFE.recover+2);}};
}
const hits=sent=>sent.filter(s=>s.type==='hit-confirmed').map(({part,gun,killed,target})=>({part,gun,killed,target}));

test('two stabs kill from the front, one from behind',()=>{
  const a=match();a.stab();assert.ok(a.p2.alive);assert.ok(a.p2.hp<100);a.stab();assert.equal(a.p2.alive,false);assert.equal(a.p1.kills,1);
  assert.deepEqual(hits(a.sent),[{part:'chest',gun:'knife',killed:false,target:'p2'},{part:'chest',gun:'knife',killed:true,target:'p2'}]);
  const b=match();b.p2.yaw=0;b.stab();assert.equal(b.p2.alive,false);assert.equal(hits(b.sent)[0].part,'back');
});
test('a stab needs someone close, in front, and nothing in between',()=>{
  const far=match({gap:KNIFE.reach+.2});far.stab();assert.equal(far.p2.hp,100);
  const aside=match();aside.turn.p1=1.4;aside.stab();assert.equal(aside.p2.hp,100);
  const walled=match({wall:.5});walled.stab();assert.equal(walled.p2.hp,100);assert.equal(hits(walled.sent).length,0);
  assert.equal(Melee.strike({x:0,y:0,z:0,yaw:0,height:1.72},[{id:'p2',x:0,y:1.6,z:-1,yaw:0,height:1.72}],()=>true),null);
});
test('of two in front, the one nearer the middle is hit',()=>{
  const at=(id,x,z)=>({id,x,y:0,z,yaw:0,height:1.72});
  assert.equal(Melee.strike({x:0,y:0,z:0,yaw:0,height:1.72},[at('a',.9,-1.1),at('b',.05,-1.3)],()=>true).target,'b');
});
test('one press is one stab, and a press while the hands are busy waits only a moment',()=>{
  const a=match();a.p2.hp=1000;a.stab();const left=a.p2.hp;a.run(120);assert.equal(a.p2.hp,left);
  const b=match();b.p2.hp=1000;b.p1.switchUntil=b.core.tick+6;b.stab();assert.ok(b.p2.hp<1000);
  const c=match();c.p2.hp=1000;c.p1.switchUntil=c.core.tick+KNIFE.hold+8;c.stab();c.run(60);assert.equal(c.p2.hp,1000);
});
test('it breaks off a reload, works with an empty gun and keeps the gun from firing',()=>{
  const a=match();a.p1.mag=0;a.m.shots.peers.get('local-p1').mag=0;a.run(2,{reload:true});assert.ok(a.p1.reloadUntil);
  a.run(1,{knifePress:1});assert.equal(a.p1.reloadUntil,0);assert.ok(a.p1.knifeAt);assert.ok(a.p1.switchUntil>a.core.tick);
  a.run(KNIFE.wind);assert.ok(a.p2.hp<100);assert.equal(a.p1.mag,0);
});
test('a player who dies in the middle of it stabs nobody',()=>{
  const a=match();a.run(1,{knifePress:1});a.core.damage('p1',400,'p2');a.run(KNIFE.wind+2);assert.equal(a.p2.hp,100);
});
test('a player just back is safe from it, and team-mates always are',()=>{
  const a=match();a.p2.shield={until:a.core.tick+600,yaw:a.p2.yaw};a.stab();assert.equal(a.p2.hp,100);assert.equal(hits(a.sent).length,0);
  const t=match({ids:['p1','p2','p3','p4'],teams:{p1:0,p2:0,p3:1,p4:1}});Object.assign(t.core.players.p3,{x:9,z:9});Object.assign(t.core.players.p4,{x:-9,z:9});t.stab();
  assert.equal(t.p2.hp,100);
});
test('a joining player hits where the other stood on their own screen',()=>{
  const a=match();a.m.peers.p2.rtt=60;
  // p1 was within reach of p2 until a moment ago, then stepped back.
  a.run(12);Object.assign(a.p1,{z:-1.5+1.9});a.run(4);a.p1.z=-1.5+2.5;a.run(2);
  a.p2.yaw=Math.PI;a.m.stab('p2',a.p2);assert.ok(a.p1.hp<100,'seen within reach');
  const b=match({gap:2.5});b.run(20);b.p2.yaw=Math.PI;b.m.stab('p2',b.p2);assert.equal(b.p1.hp,100);
});
test('in co-op it hurts soldiers through the same hook as a shot, and credits the kill',()=>{
  const calls=[],told=[],soldier={id:'ai-0',kind:'ai',team:'axis',alive:true,lifeId:0,y:0,yaw:Math.PI,height:1.72,eye:{x:0,y:1.6,z:-1.4},hitboxes:bodyBoxes({x:0,y:0,z:-1.4})};
  const a=match({mode:'coop',hooks:{actors:()=>[soldier],hitActor:(id,hit,aim,by,gun)=>{calls.push([id,hit.damage,hit.back,by,gun]);return {killed:true};},hit:h=>told.push(h)}});
  a.p2.x=20;a.stab();assert.deepEqual(calls,[['ai-0',KNIFE.front,false,'p1','knife']]);assert.equal(told[0].gun,'knife');assert.equal(told[0].killed,true);
});
test('gun game: after the last gun only the knife works, and its kill wins',()=>{
  const a=match({rules:'gungame'}),{core,p1,p2}=a,last=RULES.gungame.winKills-1;
  p1.kills=last-1;core.score.p1=last-1;p2.hp=1;core.damage('p2',50,'p1');
  assert.equal(p1.kills,last);assert.equal(p1.blade,true);assert.equal(core.state,'playing');
  a.run(RULES.gungame.respawnTicks+2);Object.assign(p2,{x:0,y:0,z:-1.5,yaw:0});delete p2.shield;a.run(2);
  const mag=p1.mag;a.m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:WEAPONS[p1.guns[p1.weapon]].id});a.run(2);assert.equal(p1.mag,mag);assert.equal(p2.hp,100,'the gun does nothing');
  core.damage('p1',400,'p2');a.run(RULES.gungame.respawnTicks+2);assert.equal(p1.blade,true,'dying keeps it');
  Object.assign(p1,{x:0,y:0,z:0});Object.assign(p2,{x:0,y:0,z:-1.5,yaw:0});delete p1.shield;delete p2.shield;a.run(2);a.stab();
  assert.equal(core.state,'finished');assert.equal(core.reason,'score-limit');assert.equal(core.score.p1,last+1);
});
test('the packed network format carries it',()=>{
  const a=match({rules:'gungame'});a.p2.blade=true;a.run(1,{knifePress:1});
  const msg={type:'snapshot',role:'host',mode:'pvp',room:'r',snapshot:a.m.snapshot()},out=pack(msg);
  assert.ok(msg.snapshot.players.p1.knifeAt);assert.ok(out.b);assert.deepEqual(unpack(out),JSON.parse(JSON.stringify(msg)));
});
