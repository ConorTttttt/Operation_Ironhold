'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('./gun-skins.js'),A=require('./arsenal.js'),{DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const {poseOf}=require('./stability.js'),{pack,unpack}=require('../network/compact-wire.cjs'),{encode,parse}=require('../network/game-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const ALL=[...new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))(),...A.NEW_GUNS];
const env={move:(p,dx,dz)=>({x:p.x+dx,z:p.z+dz}),ground:()=>0},SKINS=[5,0,7,10];
const core=(rules='duel')=>new DuoHost({mode:'pvp',rules,...env});
test('every skin has a name of its own and colours the shader can use',()=>{
  assert.equal(new Set(S.SKINS.map(s=>s.id)).size,S.SKINS.length);assert.equal(S.SKINS[0].pattern,undefined);
  for(const s of S.SKINS.slice(1)){assert.ok(S.PATTERNS.includes(s.pattern),s.id);assert.equal(s.colors.length,4);
    assert.ok(s.colors.every(c=>/^#[0-9a-f]{6}$/.test(c))&&s.metal>=0&&s.metal<=1&&s.rough>0&&s.size>0,s.id);}
});
test('no skin can be mistaken for the red and blue that mark the sides',()=>{
  for(const s of S.SKINS.slice(1))for(const c of s.colors){
    const [r,g,b]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
    assert.ok(!(r>90&&g<r*.35&&b<r*.35),s.id+' '+c+' is red');assert.ok(!(b>90&&r<b*.45&&g<b*.75),s.id+' '+c+' is blue');}
});
test('skins are kept through a match, and only looks change',()=>{
  const c=core(),plain=JSON.stringify(c.players.p1);
  assert.ok(c.setSkins('p1',SKINS));assert.deepEqual(c.players.p1.skins,SKINS);
  const {skins,...rest}=c.players.p1;assert.equal(JSON.stringify(rest),plain);
  assert.ok(c.setGuns('p1',[4,5,6,8],[0,0,0,0]));assert.deepEqual(c.players.p1.skins,SKINS);
  for(const bad of [[0,0,0],[0,0,0,99],[0,0,0,-1],[0,0,0,1.5],'0000',null])assert.equal(c.setSkins('p1',bad),false);
  c.startImmediately();assert.equal(c.setSkins('p1',[1,1,1,1]),false,'not during a match');
  for(let i=0;i<200;i++)c.step();c.endProtection('p1');assert.ok(c.damage('p1',500,'p2'));for(let i=0;i<400;i++)c.step();
  assert.ok(c.players.p1.alive&&c.players.p1.lifeId>0);assert.deepEqual(c.players.p1.skins,SKINS);
});
test('gun game has skins too, and nothing extra is sent without them',()=>{
  const c=core('gungame');assert.ok(c.setSkins('p2',SKINS));assert.ok(c.setSkins('p2',[0,0,0,0]));assert.equal('skins' in c.players.p2,false);
});
test('others see the skin of the gun in hand',()=>{
  assert.equal(poseOf({weapon:2,skins:SKINS},0).skin,7);assert.equal(poseOf({weapon:1},0).skin,0);assert.equal(S.skinInHand({weapon:3,skins:SKINS}),10);
});
test('skins reach the host and come back in short snapshots',()=>{
  const sent=[],head={room:'r',mode:'pvp'};
  const m=new HostMatch({mode:'pvp',env,weapons:ALL,worldRayDistance:(o,d,r)=>r,send:(type,p)=>sent.push({type,...p})});
  m.reset({matchId:'m1',matchRevision:1});m.setReady([0,1,2,3],[0,0,0,0],0,SKINS);
  const ready=parse(encode({...head,type:'ready',role:'client',matchId:'m1',revision:1,guns:[0,1,2,3],kit:[0,0,0,0],skins:[1,2,3,4]},'client',{compact:true}),'client','r','pvp');
  m.receive(ready,0);
  const snapshot=m.snapshot('p2');assert.deepEqual(snapshot.players.p1.skins,SKINS);assert.deepEqual(snapshot.players.p2.skins,[1,2,3,4]);
  const msg={...head,type:'snapshot',role:'host',snapshot},short=pack(msg);
  assert.ok(short.b,'sent in the short form');assert.deepEqual(unpack(short),JSON.parse(JSON.stringify(msg)));
  for(const skins of [[0,0,0],[0,0,0,99],{}])assert.throws(()=>encode({...head,type:'ready',role:'client',matchId:'m1',revision:1,skins},'client'));
});
test('every gun has painted parts, and barrels and sights stay bare',()=>{
  const dir=path.join(__dirname,'../assets/weapons');
  for(const f of fs.readdirSync(dir).filter(f=>/_(fp|world)\.glb$/.test(f)&&!/hands/.test(f))){
    const d=fs.readFileSync(path.join(dir,f)),j=JSON.parse(d.subarray(20,20+d.readUInt32LE(12)));
    const parts=j.nodes.filter(n=>n.mesh!==undefined).map(n=>[n.name,S.partOf(n.name)]);
    assert.ok(parts.some(([,p])=>p===1),f);assert.ok(parts.every(([n,p])=>!/Barrel|Scope|Optic/.test(n)||p===0),f);
    assert.ok(j.materials.some(S.isGunMaterial),f);
  }
});

test('the pose tells a throw and a medical kit from a reload, and carries health for the flinch',()=>{
  const {throwing,healing,reloading,hp}=poseOf({weapon:0,throwAt:9,hp:60},5);
  assert.deepEqual({throwing,healing,reloading,hp},{throwing:true,healing:false,reloading:true,hp:60});
  assert.equal(poseOf({weapon:0,healT:3},5).healing,true);
  const reload=poseOf({weapon:0,reloadUntil:9},5);assert.equal(reload.reloading,true);assert.equal(reload.throwing||reload.healing,false);
});
