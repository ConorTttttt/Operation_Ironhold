'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {DuoHost,RULES,WEAPON_LOADOUT,ladderGun}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const {pack,unpack}=require('../network/compact-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0},R=RULES.gungame;
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const game=(rules='gungame')=>{const c=new DuoHost({mode:'pvp',rules,...flat});c.startImmediately();return c;};
const run=(c,n)=>{while(n-->0)c.step();};
/** One kill, then wait for the other player to come back. */
const kill=(c,by)=>{const to=by==='p1'?'p2':'p1';while(c.players[to].alive)c.damage(to,125,by);c.step();if(c.state==='playing')run(c,R.respawnTicks);};

test('two kills bring the next gun, and the ninth, with the knife, wins',()=>{
  const c=game(),guns=[];
  for(let i=0;i<9;i++){assert.equal(!!c.players.p1.blade,i===8);assert.equal(c.state,'playing');guns.push(c.players.p1.weapon);kill(c,'p1');}
  assert.deepEqual(guns,[0,0,1,1,2,2,3,3,3]);assert.equal(c.state,'finished');assert.equal(c.reason,'score-limit');
  assert.deepEqual(c.score,{p1:9,p2:0});assert.equal(ladderGun(99),3);
});
test('a new gun is full, cancels a reload and takes time to draw',()=>{
  const c=game(),p=c.players.p1;kill(c,'p1');
  p.mag=3;c.accept(cmd({seq:1,reload:true}),'p1');c.step();assert.ok(p.reloadUntil);
  while(c.players.p2.alive)c.damage('p2',125,'p1');
  assert.equal(p.weapon,1);assert.equal(p.mag,8);assert.equal(p.reloadUntil,0);assert.equal(p.switchUntil,c.tick+WEAPON_LOADOUT[1].drawTicks);
});
test('nobody can pick a gun, and dying keeps your gun and progress',()=>{
  const c=game();kill(c,'p1');kill(c,'p1');
  c.accept(cmd({seq:1,weapon:3}),'p1');c.step();assert.equal(c.players.p1.weapon,1);
  while(c.players.p1.alive)c.damage('p1',125,'p2');
  run(c,R.respawnTicks-1);assert.equal(c.players.p1.alive,false);run(c,2);
  const p=c.players.p1;assert.equal(p.alive,true);assert.equal(p.weapon,1);assert.equal(p.mag,8);assert.equal(p.kills,2);assert.equal(p.hp,100);
});
test('spare ammo never runs out',()=>{
  const c=game(),p=c.players.p1;let seq=0;
  for(let i=0;i<12;i++){p.mag=0;c.accept(cmd({seq:++seq,reload:true}),'p1');run(c,WEAPON_LOADOUT[0].reloadTicks+2);assert.equal(p.mag,30);}
  assert.equal(p.reserve,210);
});
test('level on time: the next kill wins, or it is a draw after a minute',()=>{
  const c=game();kill(c,'p1');kill(c,'p2');
  c.matchTicks=1;c.step();assert.equal(c.state,'playing');assert.equal(c.overtime,true);assert.equal(c.matchTicks,R.overtimeTicks);assert.equal(c.snapshot().overtime,true);
  while(c.players.p1.alive)c.damage('p1',125,'p2');c.step();
  assert.equal(c.state,'finished');assert.equal(c.reason,'next-kill');
  const d=game();d.matchTicks=1;d.step();run(d,R.overtimeTicks);assert.equal(d.state,'finished');assert.equal(d.reason,'timeout');assert.deepEqual(d.score,{p1:0,p2:0});
  const e=game();kill(e,'p1');e.matchTicks=1;e.step();assert.equal(e.reason,'timeout','ahead on time wins at once');
});
test('duels keep their own rules',()=>{
  const c=game('duel');kill(c,'p1');kill(c,'p1');assert.equal(c.players.p1.weapon,0);assert.equal(c.snapshot().overtime,undefined);
  c.accept(cmd({seq:1,weapon:3}),'p1');c.step();assert.equal(c.players.p1.weapon,3);
  c.matchTicks=1;c.step();assert.equal(c.reason,'timeout');
  assert.throws(()=>new DuoHost({mode:'coop',rules:'gungame',...flat}));assert.throws(()=>new DuoHost({mode:'pvp',rules:'nope',...flat}));
});
test('through the real shot rules, a kill hands over a full gun that then fires',()=>{
  const sent=[],m=new HostMatch({mode:'pvp',rules:'gungame',env:flat,weapons:WEAPONS,worldRayDistance:()=>Infinity,send:(type,p)=>sent.push({type,...p})});
  m.reset({matchId:'m1',matchRevision:1});m.core.startImmediately();m.tick(cmd());
  const {p1,p2}=m.core.players;let seq=0;
  const shoot=weapon=>{const f={x:p1.x,y:p1.y+1.72*.92,z:p1.z},t={x:p2.x,y:p2.y+1.72*.63,z:p2.z},l=Math.hypot(t.x-f.x,t.y-f.y,t.z-f.z);
    m.fire({seq:++seq,aim:{x:(t.x-f.x)/l,y:(t.y-f.y)/l,z:(t.z-f.z)/l},weapon});m.tick(cmd());};
  for(let k=1;k<=2;k++){p2.hp=1;p2.armor=0;shoot('rifle');assert.equal(p2.alive,false);if(k<2)for(let i=0;i<R.respawnTicks+2;i++)m.tick(cmd());}
  assert.equal(p1.weapon,1);assert.equal(p1.mag,8,'not the rounds left in the old gun');
  shoot('rifle');assert.equal(p1.mag,8,'a late shot from the old gun is ignored');
  for(let i=0;i<R.respawnTicks+2;i++)m.tick(cmd());
  shoot('shotgun');assert.equal(p1.mag,7);assert.ok(p2.hp<100||!p2.alive);
});
test('overtime survives the packed network format',()=>{
  const m=new HostMatch({mode:'pvp',rules:'gungame',env:flat,weapons:WEAPONS,worldRayDistance:()=>Infinity,send(){}});
  m.reset({matchId:'m1',matchRevision:1});m.core.startImmediately();m.core.matchTicks=1;m.tick(cmd());
  const msg={type:'snapshot',role:'host',mode:'pvp',room:'r',snapshot:m.snapshot()},out=pack(msg);
  assert.equal(msg.snapshot.overtime,true);assert.ok(out.b,'packed');assert.deepEqual(unpack(out),JSON.parse(JSON.stringify(msg)));
});
