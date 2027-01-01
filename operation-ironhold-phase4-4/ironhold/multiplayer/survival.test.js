'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('./survival.js'),Arsenal=require('./arsenal.js'),Duo=require('./duo-core.js');
const {HostMatch}=require('./host-match.js');
const {pack,unpack}=require('../network/compact-wire.cjs'),{validateMessage}=require('../network/game-wire.cjs');
const env={move:(p,dx,dz)=>({x:p.x+dx,z:p.z+dz}),ground:()=>0};
const core=(n,o={})=>new Duo.DuoHost({mode:'coop',rules:'survival',ids:['p1','p2','p3','p4'].slice(0,n),...env,onThrow:()=>{},...o});
const store=(v={})=>({getItem:k=>v[k]??null,setItem:(k,x)=>{v[k]=x;}});

test('every wave is at least as hard as the one before, and more players meet more soldiers',()=>{
  for(let n=1;n<40;n++){const a=S.wave(n),b=S.wave(n+1);
    for(const k of ['size','atOnce','shooters','hp','damage','speed'])assert(b[k]>=a[k],k+' '+n);assert(b.error<=a.error);
    assert(a.atOnce<=S.CFG.slots);assert(S.wave(n,2).size>=a.size);}
  assert(S.wave(5).size>S.wave(1).size);assert(S.wave(1,4).size>S.wave(1,1).size);
});
test('soldiers start with simple guns and every gun turns up in the end',()=>{
  const at=n=>new Set(Array.from({length:200},(_,i)=>Arsenal.IDS[S.gunFor(n,()=>i/200)]));
  assert.deepEqual([...at(1)].sort(),['pistol','rifle']);assert.equal(at(8).size,Arsenal.IDS.length);
});
test('a wave comes in one by one, ends when all are down, and the next follows a rest',()=>{
  const w=new S.Waves({random:()=>.5});let alive=0,most=0,entered=0,began=0,cleared=0,tick=0;
  for(;cleared<2&&tick<20000;tick++){
    const o=w.step(tick,alive);
    if(o.begin){assert(alive===0);began=tick;entered=0;}
    if(o.enter!==undefined){w.entered(tick);alive++;entered++;}
    most=Math.max(most,alive);
    if(o.clear){cleared++;assert.equal(entered,S.wave(o.clear).size);assert(w.resting);assert.equal(w.state(0).next,tick+S.CFG.rest);}
    if(alive&&tick%90===0)alive--;
  }
  assert.equal(cleared,2);assert(most<=S.wave(2).atOnce);assert(began>=S.CFG.first+S.CFG.rest);
});
test('a new host carries on with the same wave',()=>{
  const a=new S.Waves({random:()=>.5});let alive=0;
  for(let t=0;t<500;t++)if(a.step(t,alive).enter!==undefined){a.entered(t);alive++;}
  const b=new S.Waves(),s=a.state(alive);b.restore(s,alive,500);
  assert.equal(b.wave,1);assert.equal(b.left,a.left);assert.deepEqual(b.state(alive),s);
  const r=new S.Waves();r.restore({wave:3,next:900,left:0},0,500);assert(r.resting);assert.equal(r.step(900,0).begin,4);
});
test('soldiers come in out of sight and not on top of anyone',()=>{
  const points=[{x:0,z:5},{x:0,z:20},{x:20,z:0},{x:0,z:-25}],p=[{x:0,z:0}];
  assert.deepEqual(S.entrance(points,p,(a,b)=>b.x===20,()=>0),{x:0,z:20});
  assert.deepEqual(S.entrance(points,p,()=>true),{x:0,z:-25});
});
test('the best wave is kept for each map, alone and together',()=>{
  const s=store();assert.equal(S.readBest(s,'yard',1),null);
  assert(S.saveBest(s,'yard',1,{wave:3,kills:20}));assert(!S.saveBest(s,'yard',1,{wave:3,kills:20}));assert(!S.saveBest(s,'yard',1,{wave:2,kills:90}));
  assert(S.saveBest(s,'yard',1,{wave:3,kills:21}));assert(S.saveBest(s,'yard',2,{wave:1,kills:1}));
  assert.deepEqual(S.readBest(s,'yard',1),{wave:3,kills:21});assert.equal(S.readBest(s,'night',1),null);
  assert.equal(S.readBest(store({'ironhold.survival.v1':'nonsense'}),'yard',1),null);assert(S.saveBest(store({'ironhold.survival.v1':'nonsense'}),'yard',1,{wave:1,kills:0}));
});
test('one player can play alone, in Survival only, and starts with little ammunition',()=>{
  assert.throws(()=>new Duo.DuoHost({mode:'coop',ids:['p1'],...env}));assert.throws(()=>new Duo.DuoHost({mode:'pvp',rules:'survival',...env}));
  const c=core(1);c.startImmediately();
  assert.equal(c.players.p1.reserve,S.CFG.spare*30);assert.equal(c.players.p1.inventory[3].reserve,S.CFG.spare*5);
  c.step();assert.equal(c.state,'playing');c.damage('p1',400);c.step();assert.equal(c.reason,'squad-eliminated');
});
test('the fallen come back after the wave, but not before',()=>{
  const c=core(2);c.startImmediately();c.damage('p2',400);c.drops=[];for(let i=0;i<400;i++)c.step();
  assert(!c.players.p2.alive);assert.equal(c.state,'playing');
  c.players.p1.armor=0;c.players.p1.medkits=0;c.waveCleared();c.step();
  assert(c.players.p2.alive);assert.equal(c.players.p2.lifeId,1);assert.equal(c.players.p2.deaths,1);assert.equal(c.players.p2.reserve,S.CFG.spare*30);
  assert.equal(c.players.p1.armor,50);assert.equal(c.players.p1.medkits,1);
});
test('dropping out is no way back into a life already lost',()=>{
  const c=core(3);c.startImmediately();
  c.damage('p2',400);c.setAway('p2');c.setAway('p2',false);c.step();assert(!c.players.p2.alive);
  c.setAway('p3');c.step();assert(!c.players.p3.alive);c.setAway('p3',false);c.step();assert(c.players.p3.alive);
  c.waveCleared();c.step();assert(c.players.p2.alive);
});
test('a soldier leaves his gun, and each body gives one magazine',()=>{
  const c=core(1);c.startImmediately();c.step();
  c.dropBody({x:0,y:0,z:24,yaw:0},4,{mag:9,reserve:20});const [d]=c.drops;
  assert.equal(d.gun,4);assert.equal(d.until-c.tick,S.CFG.drop);assert(d.ammo);
  c.step();assert.equal(c.players.p1.reserve,(S.CFG.spare+S.CFG.mags)*30);assert(!c.drops[0].ammo);
  for(let i=0;i<9;i++)c.dropBody({x:9+i,y:0,z:0,yaw:0},2,{mag:1,reserve:1});
  assert.equal(c.drops.length,8);assert(!c.drops.some(x=>x.id===d.id)); // the empty one went first
});
test('a match alone and a match of three: kills are credited, and the host plays on',()=>{
  const weapons=Duo.GUNS.map(g=>({...g,rpm:600,range:100,damage:30,headMult:2,pellets:1,spreadBase:0,spreadMax:0,spreadShot:0,spreadRecover:1,moveSpread:0,airSpread:0,crouchMult:1,adsSpread:1,adsTime:.2,falloffStart:90,falloffRange:10,falloffMin:1}));
  for(const n of [1,2,3]){
    const ids=['p1','p2','p3'].slice(0,n),sent=[],by=[];
    const m=new HostMatch({mode:'coop',rules:'survival',ids,env,weapons,worldRayDistance:()=>100,send:(t,p,to)=>sent.push([t,p,to]),hooks:{
      actors:()=>[{id:'ai-0',kind:'ai',team:'ai',alive:true,lifeId:0,eye:{x:0,y:1.6,z:14},hitboxes:[{part:'chest',center:{x:0,y:1.5,z:14},half:{x:1,y:1,z:.2},rotation:{x:0,y:0,z:0,w:1}}]}],
      hitActor:(id,pellet,aim,shooter)=>{by.push(shooter);return {killed:true};}}});
    m.reset({matchId:'m',matchRevision:1});m.core.startImmediately();
    for(const id of m.clients)m.receive({type:'hello'},1,id);
    assert(Number.isFinite(m.rtt));assert.equal(m.link.waiting,false);
    m.fire({seq:1,weapon:'rifle',aim:{x:0,y:0,z:-1}});for(let i=0;i<20;i++)m.tick({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false});
    assert.deepEqual(by,['p1']);assert.equal(m.core.score.p1,1);assert.equal(m.core.players.p1.kills,1);
    // Everyone else goes quiet: nobody left to hear ends a duel, but not this.
    if(n===2){for(let t=0;t<40000;t+=100)assert.equal(m.service(t,100),'');assert(m.core.away.has('p2'));assert.equal(m.core.state,'playing');}
  }
});
test('the state of a match crosses the network unchanged, and bad ones are refused',()=>{
  const c=core(2);c.startImmediately();c.step();c.dropBody({x:1,y:0,z:1,yaw:0},3,{mag:2,reserve:5});
  const {remote,...world}=c.snapshot(),survival={wave:4,next:0,left:7,guns:[0,1,2,3,4,5,6,7,8,0],fire:[{by:3,tick:5,x:1.25,y:1.5,z:-7.04}]};
  const ai=Array.from({length:10},(_,i)=>({x:i,y:0,z:-i,yaw:1,hp:70,dead:i>3}));
  const msg=s=>({type:'snapshot',role:'host',room:'r',mode:'coop',snapshot:{...world,ackSeq:1,matchRevision:1,matchId:'m',time:1,kills:3,over:false,win:false,ai,survival:s}});
  const good=msg(survival),packed=pack(good);assert(packed.b,'not packed');
  assert.deepEqual(unpack(packed),JSON.parse(JSON.stringify(good)));assert(validateMessage(good,'host'));
  for(const bad of [{...survival,guns:[1]},{...survival,wave:-1},{...survival,fire:[{by:12,tick:1,x:0,y:0,z:0}]},7])assert(!validateMessage(msg(bad),'host'));
});
test('the fullest snapshot for four players still fits one packet',()=>{
  const {snapshotFits,compressedSize}=require('../network/moq/snapshot-budget.cjs'),{seal}=require('../network/moq/contract.cjs'),N=require('./net-snapshot.js');
  let n=7;const r=(a=1)=>{n=(n*16807)%2147483647;return (n/2147483647-.5)*2*a;};
  const c=core(4);c.startImmediately();c.tick=90000;
  for(const id of c.ids)Object.assign(c.players[id],{x:r(28),y:Math.abs(r(3)),z:r(28),vx:r(7),vy:r(3),vz:r(7),yaw:r(3),pitch:r(1),hp:50+r(40),armor:20+r(20),grounded:false,kills:40,reloadUntil:90050,switchUntil:90020,guns:[4,5,6,8],kit:[0,0,0,0]});
  for(let i=0;i<8;i++)c.dropBody({x:r(25),y:0,z:r(25),yaw:0},i,{mag:5,reserve:20});
  const ai=Array.from({length:10},()=>({x:r(28),y:Math.abs(r(3)),z:r(28),yaw:r(3),hp:75+r(70),dead:false}));
  const shots=Array.from({length:6},(_,i)=>{const a=r(3);return {tick:89990+i,seq:400+i,by:'p'+(2+i%3),weapon:'rifle',from:{x:r(28),y:1.6,z:r(28)},aim:{x:Math.sin(a),y:0,z:Math.cos(a)},spread:.01,hits:[Math.abs(r(30))]};});
  const fire=Array.from({length:S.CFG.maxShots},(_,i)=>({by:i,tick:89995+i,x:Math.round(r(2800))/100,y:1.25,z:Math.round(r(2800))/100}));
  const {remote,...world}=c.snapshot();
  const snapshot=N.compact({...world,ackSeq:90000,matchRevision:1767253222,matchId:'0b8f9f0e-8a5e-4b1e-9f1e-1f2e3d4c5b6a',time:1400,kills:160,over:false,win:false,ai,shots,survival:{wave:12,next:0,left:30,guns:[0,1,2,3,4,5,6,7,8,0],fire}},{exactPlayer:'p2'});
  const packet={...seal({type:'snapshot',role:'host',room:'match-0011aabb',mode:'coop',snapshot},'host','match-0011aabb','coop'),session_id:'0'.repeat(24)};
  assert(snapshotFits(packet),compressedSize(packet)+' bytes');
});
