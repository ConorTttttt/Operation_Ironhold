'use strict';
/* Attachments: what fits what, that the host and every page work out the same numbers,
   and that the choice reaches everyone. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('./arsenal.js'),{DuoHost,GUNS,gunOf}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{AccuracyTracker}=require('./weapon-accuracy.js');
const {encode,parse}=require('../network/game-wire.cjs'),{pack}=require('../network/compact-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const ALL=[...WEAPONS,...A.NEW_GUNS],n=id=>A.IDS.indexOf(id);
const code=(...ids)=>ids.reduce((s,id)=>s+(1<<A.ATTACHMENTS.findIndex(a=>a.id===id)),0);
const env={move:(p,dx,dz)=>({x:p.x+dx,z:p.z+dz}),ground:()=>0};
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const KIT=[code('suppressor','mag'),code('reddot'),0,code('mag')];
function match({kit=KIT,guns=[0,1,2,3],rules='duel',other}={}){
  const sent=[],m=new HostMatch({mode:'pvp',rules,env,weapons:ALL,worldRayDistance:(o,d,r)=>r,send:(type,d)=>sent.push({type,...d})});
  m.reset({matchId:'m1',matchRevision:1});m.receive({type:'hello',guns:[0,1,2,3]},0);m.setReady(guns,kit);
  m.receive({type:'ready',matchId:'m1',revision:1,guns:[0,1,2,3],kit:other},0);
  while(m.core.state!=='playing')m.tick(cmd());
  return {m,sent,...m.core.players};
}

test('each gun takes its own attachments, one to a spot and no more than the limit',()=>{
  for(let g=0;g<ALL.length;g++){
    const list=A.attachmentsFor(g);assert.ok(list.length,A.IDS[g]);assert.ok(A.validFit(g,0));
    for(const a of list){assert.ok(A.validFit(g,a.bit));assert.ok(a.up);}
    for(const a of list)for(const b of list)if(a!==b)assert.equal(A.validFit(g,a.bit|b.bit),a.spot!==b.spot,`${A.IDS[g]} ${a.id} ${b.id}`);
  }
  assert.equal(A.LIMIT,2);assert.ok(!A.validFit(0,code('suppressor','mag','laser')));
  assert.ok(!A.validFit(n('q9'),code('suppressor')),'already built in');assert.ok(!A.validFit(n('sniper'),code('scope3')));
  for(const bad of [-1,128,1.5,'1',null,undefined])assert.ok(!A.validFit(0,bad));
  assert.ok(A.validKit(KIT));assert.ok(A.validKit(KIT,[4,1,2,8]));assert.ok(!A.validKit([0,0,0]));assert.ok(!A.validKit([0,0,0,code('scope3')]));
});
test('the host and the page get the same numbers',()=>{
  for(let g=0;g<ALL.length;g++)for(let c=0;c<128;c++)if(A.validFit(g,c)){
    const page={...ALL[g],...A.changes(g,c,ALL[g])},p={weapon:A.slotOf(g),guns:[0,1,2,3],kit:[0,0,0,0]};p.guns[p.weapon]=g;p.kit[p.weapon]=c;
    const host=gunOf(p);
    assert.equal(host.magSize,page.magSize);assert.equal(host.reserve,page.reserve);
    assert.ok(Math.abs(host.reloadTicks/60-page.reloadTime)<.04,`${A.IDS[g]} ${c}`);assert.ok(Math.abs(host.drawTicks/60-page.drawTime-.22)<.04,`${A.IDS[g]} ${c}`);
  }
  assert.equal(ALL[0].magSize,30,'the gun itself is not changed');assert.equal(GUNS[0].magSize,30);
});
test('every attachment does what it says',()=>{
  const w=(g,...ids)=>({...ALL[n(g)],...A.changes(n(g),code(...ids),ALL[n(g)])}),m4=ALL[0];
  assert.equal(w('rifle','mag').magSize,40);assert.ok(w('rifle','mag').reloadTime>m4.reloadTime);
  assert.ok(w('rifle','scope3').adsFov<m4.adsFov);assert.ok(w('rifle','scope3').scope);assert.ok(w('rifle','scope3').adsTime>m4.adsTime);
  assert.ok(w('rifle','suppressor').suppressed);assert.ok(w('rifle','suppressor').falloffStart<m4.falloffStart);
  assert.equal(w('sniper','suppressor').damage,150);assert.ok(w('sniper','suppressor').adsTime>ALL[3].adsTime);
  assert.ok(w('rifle','brake').camPitch<m4.camPitch);assert.ok(w('rifle','foregrip').spreadShot<m4.spreadShot);assert.ok(w('rifle','foregrip').drawTime>m4.drawTime);
});
test('the laser helps from the hip and leaves aimed shots as they were',()=>{
  const p={lifeId:1,alive:true,reloadUntil:0,switchUntil:0,vx:0,vy:0,vz:0,grounded:true,weapon:0};
  const spread=(kit,ads)=>{const t=new AccuracyTracker(ALL),q={...p,...(kit&&{kit:[kit,0,0,0]})};for(let i=0;i<60;i++)t.step(q,ads,i);return t.spread(q);};
  assert.ok(Math.abs(spread(code('laser'),false)/spread(0,false)-.8)<1e-9);assert.ok(Math.abs(spread(code('laser'),true)-spread(0,true))<1e-9);
});
test('a match uses what was fitted: rounds, range and reloading, through death',()=>{
  const {m,p1,p2}=match();
  assert.equal(p1.mag,40);assert.deepEqual(p1.inventory.map(s=>s.mag),[40,8,15,7]);assert.equal(p2.mag,30);assert.equal('kit' in p2,false);assert.equal('guns' in p1,false);
  const shot=m.shots.peers.get('local-p1');assert.equal(shot.mag,40);assert.equal(shot.def.falloffStart,25*.75);assert.equal(m.shots.peers.get('local-p2').def.falloffStart,25);
  p1.mag=shot.mag=5;const from=m.core.tick;m.tick(cmd({reload:true}));while(p1.mag<40)m.tick(cmd());
  assert.ok(Math.abs((m.core.tick-from)/60-2.15*1.2)<.06);assert.equal(shot.mag,40);
  m.core.endProtection('p1');m.core.damage('p1',500,'p2');for(let i=0;i<200;i++)m.tick(cmd());
  assert.ok(p1.alive);assert.deepEqual(p1.kit,KIT);assert.equal(p1.mag,40);
  for(let i=0;i<70;i++)m.tick(cmd({weapon:1}));assert.equal(shot.weaponId,'shotgun');assert.equal(shot.def.falloffStart,7);
});
test('a suppressor counts even when nothing else about the gun changed',()=>{
  const {m}=match({kit:[code('suppressor'),0,0,0]});assert.equal(m.shots.peers.get('local-p1').def.falloffStart,25*.75);
});
test('nothing can be fitted in gun game, once the match has begun, or where it does not go',()=>{
  const gg=match({rules:'gungame'});assert.equal(gg.p1.kit,undefined);assert.equal(gg.p1.mag,30);
  const {m,p1}=match();assert.equal(m.core.setGuns('p1',[0,1,2,3],[0,0,0,0]),false);assert.deepEqual(p1.kit,KIT);
  const c=new DuoHost({mode:'pvp',...env});assert.equal(c.setGuns('p2',[0,1,2,3],[0,0,0,1]),false);
  assert.ok(c.setGuns('p2',[0,1,2,3],KIT));assert.ok(c.setGuns('p2',[0,1,2,3],[0,0,0,0]));assert.equal('kit' in c.players.p2,false,'nothing extra is sent when nothing is fitted');
});
test('the network carries what was fitted, and refuses what does not fit',()=>{
  const head={room:'r',mode:'pvp'},{m,sent}=match({guns:[4,1,2,3],kit:[code('laser','mag'),0,0,0],other:KIT});
  for(const type of ['hello','ready']){
    const msg=(guns,kit)=>({...head,type,role:'client',matchId:'m1',revision:1,guns,kit});
    assert.deepEqual(parse(encode(msg([0,1,2,3],KIT),'client',{compact:true}),'client','r','pvp').kit,KIT);
    for(const kit of [[0,0,0,1],[0,0,0],{},'0000',[7,0,0,0]])assert.throws(()=>encode(msg([0,1,2,3],kit),'client'),JSON.stringify(kit));
  }
  for(let i=0;i<4;i++)m.tick(cmd());
  const snapshot=sent.filter(s=>s.type==='snapshot').at(-1).snapshot,msg={...head,type:'snapshot',role:'host',snapshot};
  assert.deepEqual(snapshot.players.p2.kit,KIT);assert.ok(pack(msg).b,'still sent in the short form');
  assert.deepEqual(parse(encode(msg,'host',{compact:true}),'host','r','pvp').snapshot,JSON.parse(JSON.stringify(snapshot)));
});
test('the page can show every attachment on every gun that takes it',()=>{
  const fs=require('node:fs'),path=require('node:path'),page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const table=name=>new Function('return '+page.match(new RegExp('const '+name+' = (\\{[^;]*\\});'))[1])();
  const mounts=table('MOUNTS'),own=table('OWN_PARTS');
  const place={reddot:m=>m.sight||m.small,scope3:m=>m.scope,suppressor:m=>m.muzzle,brake:m=>m.muzzle,foregrip:m=>m.under,laser:m=>m.under,mag:m=>m.mag};
  A.IDS.forEach((id,n)=>{assert.equal(own[id].length,2);for(const a of A.attachmentsFor(n))assert.ok(place[a.id](mounts[id]),`${a.id} on ${id}`);});
  // weapon-accuracy.js needs the list of guns when it loads
  assert.ok(page.indexOf('multiplayer/arsenal.js')<page.indexOf('multiplayer/weapon-accuracy.js'));
});
test('only a suppressor or a gun built quiet keeps its owner off the minimap',()=>{
  const quiet=A.IDS.filter((id,n)=>A.silenced(n));assert.deepEqual(quiet.sort(),['q9','sa8']);
  A.IDS.forEach((id,n)=>{for(const a of A.attachmentsFor(n))assert.equal(A.silenced(n,a.bit),a.id==='suppressor'||quiet.includes(id),`${a.id} on ${id}`);});
});
