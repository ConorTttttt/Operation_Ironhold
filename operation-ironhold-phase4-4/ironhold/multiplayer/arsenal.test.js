'use strict';
/* Choosing guns: the list itself, what the host allows, and that a chosen gun follows
   its own rules through damage, ammunition, respawns and the messages between players. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('./arsenal.js'),{DuoHost,GUNS,gunOf}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const {encode,parse}=require('../network/game-wire.cjs'),{pack}=require('../network/compact-wire.cjs');
const ROOT=path.join(__dirname,'..'),html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const ALL=[...WEAPONS,...A.NEW_GUNS],n=id=>A.IDS.indexOf(id);
const env={move:(p,dx,dz)=>({x:p.x+dx,z:p.z+dz}),ground:()=>0};
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const eye=p=>({x:p.x,y:p.y+1.72*.92,z:p.z}),aim=(a,b)=>{const d={x:b.x-a.x,y:b.y+1.2-a.y,z:b.z-a.z},l=Math.hypot(d.x,d.y,d.z);return {x:d.x/l,y:d.y/l,z:d.z/l};};
function match(rules='duel',guns={p1:[n('wr62'),n('ds12'),n('h50'),n('sa8')],p2:[0,1,n('q9'),3]}){
  const sent=[],m=new HostMatch({mode:'pvp',rules,env,weapons:ALL,worldRayDistance:(o,d,r)=>r,send:(type,d)=>sent.push({type,...d})});
  m.reset({matchId:'m1',matchRevision:1});
  m.receive({type:'hello',guns:guns.p2},0);m.setReady(guns.p1);m.receive({type:'ready',matchId:'m1',revision:1,guns:guns.p2},0);
  while(m.core.state!=='playing')m.tick(cmd());
  return {m,sent,...m.core.players};
}

test('every new gun is complete, and its files are there',()=>{
  const names=new Set();
  for(const [i,g] of ALL.entries()){
    assert.equal(A.IDS[i],g.id);assert.ok(!names.has(g.name));names.add(g.name);assert.ok(g.blurb);
    assert.equal(GUNS[i].magSize,g.magSize);assert.equal(GUNS[i].reserve,g.reserve);
    assert.ok(Math.abs(GUNS[i].reloadTicks/60-g.reloadTime)<.03);assert.ok(Math.abs(GUNS[i].drawTicks/60-g.drawTime-A.STOW)<.03);
    assert.ok(fs.existsSync(path.join(ROOT,'assets/weapons/pictures',g.id+'.png')));
    for(const k of Object.keys(WEAPONS[A.slotOf(i)]))if(!['build','pumpTime','boltTime','lowerMult'].includes(k))assert.ok(k in g,g.id+' has no '+k);
  }
  for(const g of A.NEW_GUNS){
    for(const part of ['fp','world'])assert.ok(fs.existsSync(path.join(ROOT,`assets/weapons/${g.model.file}_${part}.glb`)));
    for(const s of ['1','2','3','far_1','far_2'])assert.ok(fs.existsSync(path.join(ROOT,`audio/${g.sound}_${s}.flac`)));
  }
});
test('a pick is one gun of each kind',()=>{
  assert.ok(A.validPick([0,1,2,3]));assert.ok(A.validPick([4,5,7,8]));
  for(const bad of [null,'0123',[0,1,2],[0,1,2,3,3],[1,0,2,3],[0,1,2,99],[0,1,2,-1],[0,1,2.5,3],[0,1,'2',3]])assert.ok(!A.validPick(bad),JSON.stringify(bad));
});
test('the host gives each player the guns they chose, and keeps them through death',()=>{
  const {m,p1,p2}=match();
  assert.equal(p1.mag,20);assert.deepEqual(p1.inventory.map(s=>s.mag),[20,12,7,10]);assert.deepEqual(p2.inventory.map(s=>s.mag),[30,8,17,5]);
  assert.equal(gunOf(p1,2).id,'h50');
  p1.inventory[2].mag=1;m.core.damage('p1',500,'p2');for(let i=0;i<200;i++)m.tick(cmd());
  assert.ok(p1.alive);assert.deepEqual(p1.guns,[4,5,6,8]);assert.deepEqual(p1.inventory.map(s=>s.mag),[20,12,7,10]);
});
test('guns cannot be changed during a life, or chosen badly',()=>{
  const {m,p1}=match();assert.ok(m.core.setGuns('p1',[0,1,2,3]));assert.equal(p1.guns[0],4,'not in this life');
  const c=new DuoHost({mode:'pvp',...env});
  assert.equal(c.setGuns('p2',[5,1,2,3]),false);assert.equal(c.setGuns('p9',[0,1,2,3]),false);
  assert.ok(c.setGuns('p2',[4,1,2,3]));assert.ok(c.setGuns('p2',[0,1,2,3]));assert.equal('guns' in c.players.p2,false,'nothing extra is sent for the standard guns');
});
test('a sidearm is out far quicker than a rifle, and a sniper takes the longest',()=>{
  const secs=Object.fromEntries(GUNS.map(g=>[g.id,g.drawTicks/60])),by=slot=>ALL.filter((_,i)=>A.slotOf(i)===slot).map(g=>secs[g.id]);
  assert.ok(Math.max(...by(2))<Math.min(...by(0),...by(1),...by(3)),JSON.stringify(secs));
  assert.ok(Math.min(...by(3))>Math.max(...by(0),...by(1),...by(2)),JSON.stringify(secs));
  assert.ok(secs.sniper>secs.pistol*4);
});
test('changing your mind while a slow gun comes up brings the quick one at once',()=>{
  const {m,p1}=match('duel',{p1:[0,1,2,3],p2:[0,1,2,3]});m.tick(cmd());
  for(let i=0;i<20;i++)m.tick(cmd({weapon:3}));assert.ok(p1.switchUntil>m.core.tick+40);
  m.tick(cmd({weapon:2}));assert.equal(p1.weapon,2);assert.ok(p1.switchUntil<=m.core.tick+18);
});
test('a chosen gun shoots, reloads and hurts by its own numbers',()=>{
  const {m,p1,p2}=match();let seq=0;
  m.core.endProtection('p1');m.core.endProtection('p2');Object.assign(p1,{x:0,z:5});Object.assign(p2,{x:0,z:0});m.tick(cmd());
  m.fire({seq:++seq,aim:aim(eye(p1),p2),weapon:'rifle'});for(let i=0;i<12;i++)m.tick(cmd());
  assert.equal(p2.hp,100,'a gun they did not bring does nothing');
  m.fire({seq:++seq,aim:aim(eye(p1),p2),weapon:'wr62'});m.tick(cmd());
  assert.equal(p1.mag,19);assert.ok(Math.abs(100-p2.hp-43/2)<1e-6,'43 damage, half of it to the armour');
  const from=m.core.tick;m.tick(cmd({reload:true}));while(p1.mag<20)m.tick(cmd());
  assert.ok(Math.abs((m.core.tick-from)/60-2.35)<.06);
  for(let i=0;i<60;i++)m.tick(cmd({weapon:2}));
  m.fire({seq:++seq,aim:aim(eye(p1),p2),weapon:'h50'});m.tick(cmd({weapon:2}));assert.equal(p1.mag,6);
  m.receive({type:'shot',matchId:'m1',seq:1,weapon:'rifle',aim:aim(eye(p2),p1)},0);m.tick(cmd({weapon:2}));assert.equal(p2.mag,29);
});
/** Fires `id` at a player `z` metres away who stands still, until they die. */
const fight=(id,z)=>{const {m,p1,p2}=match('duel',{p1:[n(id),1,2,3],p2:[0,1,2,3]});let seq=0,shots=0,mag=p1.mag;
  m.core.endProtection('p1');m.core.endProtection('p2');Object.assign(p1,{x:0,z});Object.assign(p2,{x:0,z:0});m.tick(cmd({ads:true}));
  const from=m.core.tick;
  for(let i=0;i<300&&p2.alive;i++){m.fire({seq:++seq,aim:aim(eye(p1),p2),weapon:id});m.tick(cmd({ads:true}));if(p1.mag<mag){shots++;mag=p1.mag;}}
  return {shots,secs:(m.core.tick-from)/60};};
test('the MP5, Uzi and AR-10 kill in the shots and the time they should, near and far',()=>{
  const near=Object.fromEntries(['mp5','uzi','ar10'].map(id=>[id,fight(id,6)])),far=Object.fromEntries(['mp5','uzi','ar10'].map(id=>[id,fight(id,38)]));
  assert.deepEqual([near.mp5.shots,near.uzi.shots,near.ar10.shots],[5,6,3],JSON.stringify(near));
  assert.ok(near.uzi.secs<=near.mp5.secs&&near.mp5.secs<near.ar10.secs,JSON.stringify(near));
  assert.ok(far.ar10.shots===3&&far.mp5.shots>=10&&far.uzi.shots>far.mp5.shots,JSON.stringify(far));
});
test('the battle rifles need fewer hits than the M4, and pull ahead of it with distance',()=>{
  const at=z=>Object.fromEntries(['rifle','wr62','ar10'].map(id=>[id,fight(id,z)])),near=at(10),far=at(45);
  assert.deepEqual([near.rifle.shots,near.wr62.shots,near.ar10.shots],[5,4,3]);assert.ok(Math.abs(near.wr62.secs-near.rifle.secs)<.05,JSON.stringify(near));
  assert.deepEqual([far.wr62.shots,far.ar10.shots],[4,3]);assert.ok(far.wr62.secs<far.rifle.secs*.9&&far.ar10.secs<far.rifle.secs,JSON.stringify(far));
});
test('gun game keeps its own guns whatever anyone chose',()=>{
  const {p1,p2}=match('gungame');
  for(const p of [p1,p2]){assert.equal(p.guns,undefined);assert.equal(p.mag,30);}
  assert.equal(gunOf(p1).id,'rifle');
});
test('the network carries the choice, and refuses a made-up one',()=>{
  const head={room:'r',mode:'pvp'},{m,sent}=match();
  for(const type of ['hello','ready']){
    const msg=guns=>({...head,type,role:'client',matchId:'m1',revision:1,guns});
    assert.deepEqual(parse(encode(msg([4,5,7,8]),'client',{compact:true}),'client','r','pvp').guns,[4,5,7,8]);
    assert.throws(()=>encode(msg([4,5,7,7]),'client'));assert.throws(()=>encode(msg({}),'client'));
  }
  m.receive({type:'shot',matchId:'m1',seq:1,weapon:'rifle',aim:{x:0,y:0,z:-1}},0);m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'wr62'});for(let i=0;i<4;i++)m.tick(cmd());
  const snapshot=sent.filter(s=>s.type==='snapshot').at(-1).snapshot,msg={...head,type:'snapshot',role:'host',snapshot};
  assert.deepEqual(snapshot.players.p1.guns,[4,5,6,8]);assert.equal(snapshot.shots[0].weapon,'wr62');
  assert.ok(pack(msg).b,'still sent in the short form');
  assert.deepEqual(parse(encode(msg,'host',{compact:true}),'host','r','pvp').snapshot,JSON.parse(JSON.stringify(snapshot)));
});

test('every gun throws out a case the page knows, and every sound the page asks for is there', () => {
  const page = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const known = [...page.match(/const CASINGS = \{([\s\S]*?)\n\};/)[1].matchAll(/^ {2}(\w+)\s*:/gm)].map(m => m[1]);
  const standard = [...page.matchAll(/casing:'(\w+)', build:/g)].map(m => m[1]);
  assert.equal(standard.length, 4);
  for (const kind of [...standard, ...A.NEW_GUNS.map(g => g.casing)]) assert.ok(known.includes(kind), kind);

  const sounds = page.match(/const SOUNDS = \{([\s\S]*?)\n {2}\};/)[1].replace(/\/\/.*$/gm, '');
  for (const [, name, n] of sounds.matchAll(/(\w+):(\d+)/g))
    for (const file of +n ? Array.from({length:+n}, (_, i) => `${name}_${i+1}`) : [name])
      assert.ok(fs.existsSync(path.join(__dirname, `../audio/${file}.flac`)), file);

  /* every gun has its own reload, in order, with a recording for each step */
  const reloads = new Function(page.match(/const RELOADS = [\s\S]*?\n\}\)\(\);/)[0] + 'return RELOADS;')();
  for (const sound of ['rifle', 'shotgun', 'pistol', 'sniper', ...A.NEW_GUNS.map(g => g.sound)]){
    const r = reloads[sound];
    assert.ok(r, sound);
    r.cues.forEach(([t, step], i) => {
      assert.ok(t < r.clip && (!i || t > r.cues[i-1][0]), sound+' '+step);
      assert.match(sounds, new RegExp(`\\b${step==='reach' || step==='pouch' ? step : r.kit+'_'+step}:`));
    });
  }
});
