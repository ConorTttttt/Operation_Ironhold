/* Shooting through cover: how far a bullet gets, and what it still does on the other side. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const M=require('./materials.js'),{NEW_GUNS}=require('./arsenal.js'),{HitHistory,ShotAuthority,bodyBoxes}=require('./hit-authority.js');
const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const PIERCE=Object.fromEntries(NEW_GUNS.map(g=>[g.id,g.pierce]));
for(const m of page.matchAll(/\{ id:'(\w+)', name:'[^]*?pierce:([\d.]+)/g))PIERCE[m[1]]=Number(m[2]);
/** The share of the damage that gets through one thing, 0 if the bullet stays in it. */
const through=(gun,matter,thick)=>{const p=M.travel([{matter,in:5,out:5+thick}],PIERCE[gun]);return p.by?0:p.passed[0].left;};
const ALL=Object.keys(PIERCE);

test('every gun says how hard it goes through things',()=>{
  assert.equal(ALL.length,12);for(const id of ALL)assert.ok(PIERCE[id]>0&&PIERCE[id]<=5,id);
});
test('thin cover hides, but no longer protects completely',()=>{
  for(const id of ALL){assert.ok(through(id,'glass',.03)>.85,id);assert.ok(through(id,'wood',.1)>.5,id);assert.ok(through(id,'wood',1.25)<1,id);}
  for(const id of ['rifle','pistol','sniper'])assert.ok(through(id,'wood',1.25)>.25,id+' through a crate');
});
test('bigger guns go through more, and harder things stop more',()=>{
  const order=['shotgun','uzi','pistol','h50','rifle','wr62','ar10','sa8','sniper'];
  for(const [matter,thick] of [['wood',1.25],['thin-metal',.72],['thin-metal',2.65],['brick',.36]])
    for(let i=1;i<order.length;i++)assert.ok(through(order[i],matter,thick)>=through(order[i-1],matter,thick),matter+' '+order[i]);
  for(const id of ALL){const v=['glass','wood','thin-metal','thick-metal','concrete'].map(m=>through(id,m,.15));for(let i=1;i<v.length;i++)assert.ok(v[i]<=v[i-1],id);}
});
test('containers stop small guns, and walls stop all but a sniper',()=>{
  for(const id of ['shotgun','ds12','pistol','q9','mp5','uzi'])assert.equal(through(id,'thin-metal',2.65),0,id);
  for(const id of ['rifle','wr62','ar10','sniper'])assert.ok(through(id,'thin-metal',2.65)>.2,id);
  for(const id of ALL)assert.equal(through(id,'brick',.36)>0,id==='sniper',id);
  for(const id of ALL)for(const [m,t] of [['concrete',.55],['brick',.6],['sand',.5],['earth',0],['solid',0]])assert.equal(through(id,m,t),0,id+' '+m);
});
test('one thing after another takes more each time, until the bullet stays',()=>{
  const crate=at=>({matter:'wood',in:at,out:at+1.25}),path=M.travel([crate(2),crate(6),crate(10)],PIERCE.rifle);
  assert.equal(path.passed.length,2);assert.equal(path.stop,10);
  assert.equal(M.leftAt(path.passed,1),1);assert.ok(M.leftAt(path.passed,4)>M.leftAt(path.passed,8));
  assert.equal(M.travel([crate(2)]).stop,2,'no force at all: as before');
  assert.equal(M.travel([{matter:'wood',in:2,out:Infinity}],5).stop,2,'no far side');
});
test('names of materials in the maps',()=>{
  for(const [name,kind] of [['container','thin-metal'],['crate','wood'],['barrel','thin-metal'],['wall','brick'],['floor','earth'],['far_ground','earth'],['plaster','plaster'],['sack','sand'],['','solid'],['Steel','thin-metal']])
    assert.equal(M.named(name),kind,name);
  assert.equal(M.of({material:{name:'steel',userData:{matter:'thick-metal'}}}),'thick-metal');
  assert.equal(M.of({material:{name:'steel',userData:{matter:'thick-metal'}},userData:{matter:'glass'}}),'glass');
});
test('the host takes the lost force off the damage, and says what the bullet went through',()=>{
  const fire=(things,pierce=2)=>{
    const history=new HitHistory(),eye={x:0,y:1.3,z:0},at=(id,z,team)=>({id,kind:'player',team,alive:true,eye:{x:0,y:1.6,z},hitboxes:bodyBoxes({x:0,y:0,z,yaw:Math.PI})});
    history.record(1,[{...at('a',0,'one'),eye},at('b',-10,'two')]);
    const s=new ShotAuthority({history,mode:'pvp',bulletThrough:()=>things,
      weapons:[{id:'g',rpm:600,range:100,damage:40,headMult:2,pellets:1,magSize:30,spreadRadians:0,pierce}]});
    s.admit('p','a','g');return s.receive('p',{seq:0,aim:{x:0,y:0,z:-1}},{nowTick:1}).pellets[0];
  };
  const open=fire([]),crate={matter:'wood',in:3,out:4.25,object:'crate'},behind={matter:'glass',in:20,out:20.1};
  assert.equal(open.status,'hit');assert.equal(open.left,1);
  const hit=fire([crate,behind]);
  assert.equal(hit.status,'hit');assert.ok(Math.abs(hit.damage-open.damage*.65)<1e-6);
  assert.deepEqual(hit.passed.map(p=>p.object),['crate'],'only what it met before the soldier');
  const wall=fire([crate,{matter:'concrete',in:6,out:6.5}]);
  assert.equal(wall.status,'blocked');assert.equal(wall.distance,6);assert.equal(wall.damage,0);assert.equal(wall.passed.length,1);
  assert.equal(fire([crate],0).distance,3);
});

/* ---- one bullet, several people ---- */
const FLESH=Object.fromEntries(NEW_GUNS.map(g=>[g.id,g.flesh||0]));
for(const m of page.matchAll(/\{ id:'(\w+)', name:'[^]*?headMult/g))FLESH[m[1]]=Number(/flesh:([\d.]+)/.exec(m[0])?.[1]||0);
const line=(gun,things,people,mode='pvp')=>{
  const history=new HitHistory(),eye={x:0,y:1.3,z:0},at=(id,z,team)=>({id,kind:/^ai/.test(id)?'ai':'player',team,alive:true,eye:{x:0,y:1.6,z},hitboxes:bodyBoxes({x:0,y:0,z,yaw:Math.PI})});
  history.record(1,[{...at('a',0,'one'),eye},...people.map(([id,z,team])=>at(id,-z,team))]);
  const s=new ShotAuthority({history,mode,bulletThrough:()=>things,
    weapons:[{id:'g',rpm:600,range:100,damage:100,headMult:2,pellets:1,magSize:30,spreadRadians:0,pierce:PIERCE[gun],flesh:FLESH[gun]}]});
  s.admit('p','a','g');return s.receive('p',{seq:0,aim:{x:0,y:0,z:-1}},{nowTick:1}).pellets[0];
};
test('snipers go through a person almost at full power, rifles much less, the rest not at all',()=>{
  const two=[['b',8,'two'],['c',11,'two']];
  for(const id of ALL){
    const p=line(id,[],two),behind=p.beyond[0];assert.equal(p.targetId,'b',id);assert.equal(p.damage,100,id);
    if(['sniper','sa8'].includes(id))assert.ok(behind.targetId==='c'&&behind.damage>=80,id);
    else if(['rifle','wr62','ar10'].includes(id))assert.ok(behind.targetId==='c'&&behind.damage>=25&&behind.damage<=50,id);
    else{assert.equal(p.beyond.length,0,id);assert.equal(p.reach,p.distance,id);}
  }
});
test('cover and teammates between two people count too',()=>{
  const two=[['b',8,'two'],['c',14,'two']];
  const crate=line('sniper',[{matter:'wood',in:10,out:11}],two);assert.ok(crate.beyond[0].damage<90&&crate.beyond[0].damage>60);assert.equal(crate.passed.length,1);
  assert.equal(crate.wall,false);assert.equal(crate.beyond[0].wall,true,'only the second was behind it');
  assert.equal(line('sniper',[{matter:'glass',in:3,out:3.1}],two).wall,false,'a window hides nobody');
  const wall=line('sniper',[{matter:'concrete',in:10,out:11}],two);assert.equal(wall.beyond.length,0);assert.equal(wall.reach,10);assert.equal(wall.damage,100);
  const mate=line('sniper',[],[['b',8,'two'],['d',10,'one'],['c',14,'two']]);assert.equal(mate.targetId,'b');assert.equal(mate.beyond.length,0,'a teammate stops it, unharmed');
  assert.equal(line('sniper',[],[['d',6,'one'],['c',14,'two']]).status,'friendly-blocked');
  assert.deepEqual(line('sniper',[],[['ai-1',8,'squad'],['ai-2',9,'squad'],['ai-3',12,'squad']],'coop').beyond.map(b=>b.targetId),['ai-2','ai-3']);
});
test('the others are told about everyone a bullet struck',()=>{
  const {describe}=require('./remote-shots.js'),v={x:0,y:0,z:-1},tell=pellets=>describe({tick:1,seq:1,weapon:'sniper',from:v,aim:v,spread:0,pellets}).hits;
  assert.deepEqual(tell([{status:'hit',distance:8,beyond:[{distance:11}]}]),[8,11]);
  assert.deepEqual(tell([{status:'hit',distance:8,beyond:[]},{status:'miss',distance:60}]),[8,0]);
});
