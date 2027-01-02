'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('./breakables.js'),Items=require('./items.js'),{HostMatch}=require('./host-match.js');
const {pack,unpack}=require('../network/compact-wire.cjs'),{validateMessage}=require('../network/game-wire.cjs');
const WEAPONS=new Function('return '+fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const box=(kind,x,y,z,w,h,d)=>({kind,minX:x-w/2,maxX:x+w/2,minY:y,maxY:y+h,minZ:z-d/2,maxZ:z+d/2});
const pane=(x,z)=>box('glass',x,0,z,2,3,.03),drum=(x,z)=>box('fuel',x,0,z,.72,.95,.72);
const json=x=>JSON.parse(JSON.stringify(x));

test('a bullet breaks every pane and lamp it passes, and nothing behind where it stopped',()=>{
  const b=new B.Breaker({things:[pane(0,-3),pane(0,-9),box('lamp',5,1,-3,.3,.3,.3),pane(0,4)]});
  b.shot({x:0,y:1.5,z:0},{x:0,y:0,z:-1},6,{by:'p1'});assert.deepEqual([...b.broken],[0]);
  const d=Math.hypot(5,.35,3);b.shot({x:0,y:1.5,z:0},{x:5/d,y:-.35/d,z:-3/d},90,{by:'ai'});assert.deepEqual([...b.broken],[0,2],'a soldier can shoot out a lamp');
});
test('a barrel is round, takes two rounds of a rifle and goes up a moment later',()=>{
  const broke=[],b=new B.Breaker({things:[drum(0,-5)],onBreak:e=>broke.push(e)}),at=(x,dx=0)=>b.shot({x,y:.5,z:0},{x:dx,y:0,z:-1},5,{damage:28,by:'p2',tick:10});
  at(.37);b.shot({x:.34,y:.5,z:0},{x:0,y:0,z:-1},4.7,{damage:28,by:'p2'});assert.equal(b.hurt.size,0,'past its edge, or short of it');
  at(0);b.step(20);assert.equal(broke.length,0);at(0);b.step(11);assert.equal(broke.length,0);b.step(12);
  assert.equal(broke[0].by,'p2');assert.equal(broke[0].at.y,.475);b.step(13);assert.equal(broke.length,1);
  b.clear();b.shot({x:0,y:.5,z:0},{x:0,y:0,z:-1},5,{damage:500,by:'ai'});b.step(99);assert.equal(broke.length,1,'never by a soldier');
});
test('a blast breaks what is near and sets off the next barrel, unless something is between',()=>{
  const b=new B.Breaker({things:[drum(0,0),drum(2,0),drum(12,0),pane(3,0),pane(20,0)]});
  b.blast({x:0,y:.4,z:0},{by:'p1',tick:5,clear:()=>false});assert.deepEqual([...b.broken],[3]);assert.deepEqual([...b.fuses.keys()],[0]);
  b.blast({x:0,y:.4,z:0},{by:'p1',tick:5});assert.deepEqual([...b.fuses.keys()],[0,1]);assert.equal(b.fuses.get(1).at,5+B.FUEL.chain);
});
test('a grenade and a player going through a window break it; standing by it does not',()=>{
  const b=new B.Breaker({things:[pane(0,0),pane(9,0)]});
  b.step(1,{items:[{id:1,x:0,y:1,z:-.3}]});b.step(2,{items:[{id:1,x:0,y:1,z:.1}]});assert.deepEqual([...b.broken],[0]);
  b.step(3,{bodies:[{id:'p1',x:9,y:0,z:.5,height:1.7}]});assert.equal(b.broken.size,1);
  b.step(4,{bodies:[{id:'p1',x:9,y:0,z:.1,height:1.7}]});assert.equal(b.broken.size,2);
});
test('the list of broken things is short, exact and refused when it is not one',()=>{
  for(const list of [[],[0],[7,8],[255],[3,77,130]])assert.deepEqual([...B.fromMask(B.toMask(list))].sort((a,b)=>a-b),list);
  assert.equal(B.toMask([9]),'0002');
  for(const bad of ['','0','00','zz','0100','01'.repeat(33),5,null])assert.equal(B.validMask(bad),false,String(bad));
});

/* ---- in a match ---- */
/** A flat place with a row of barrels at z -5, seen by rays like the map's own. */
function match(things,o={}){
  const gone=new Set(),sent=[];
  const ray=(from,d,range)=>{let near=Infinity;things.forEach((t,n)=>{if(t.kind==='fuel'&&!gone.has(n))near=Math.min(near,B.enters(t,from,d));});return near<=range?near:Infinity;};
  const m=new HostMatch({mode:'pvp',env:{half:60,move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0,spawnPoints:[{x:0,y:0,z:8,yaw:0},{x:0,y:0,z:-7,yaw:0}]},
    weapons:WEAPONS,worldRayDistance:ray,send:(type,p,to)=>sent.push({type,...p,to}),breakables:{things,setGone:(n,yes)=>yes?gone.add(n):gone.delete(n)},...o});
  m.reset({matchId:'m',matchRevision:1});m.receive({type:'hello'},0,'p2');m.core.startImmediately();
  Object.assign(m.core.players.p1,{x:0,y:0,z:0});Object.assign(m.core.players.p2,{x:0,y:0,z:-6.2});for(const p of Object.values(m.core.players))delete p.shield;
  const tick=n=>{for(let i=0;i<n;i++)m.tick({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:true});};
  const fire=(at,by='p1',seq)=>{const from={x:m.core.players[by].x,y:m.core.players[by].y+1.72*.92,z:m.core.players[by].z},d={x:at.x-from.x,y:at.y-from.y,z:at.z-from.z},l=Math.hypot(d.x,d.y,d.z);
    m.shotQueue.push({id:by,seq,aim:{x:d.x/l,y:d.y/l,z:d.z/l},weapon:'rifle',receivedTick:m.core.tick,afterSeq:-1,lifeId:m.core.players[by].lifeId});};
  tick(1);return {m,gone,sent,tick,fire};
}
test('a barrel shot in a match hurts whoever is behind it, goes for good, and everyone is told the same',()=>{
  const g=match([pane(0,-2),drum(0,-5)]),{m}=g;
  for(let i=1;i<=3;i++){g.fire({x:0,y:.5,z:-4.9},'p1',i);g.tick(8);}
  assert.ok(g.gone.has(1));const p=m.core.players.p2;assert.ok(!p.alive||p.hp+p.armor<80,'hp '+p.hp);
  const s=m.snapshot('p2');assert.equal(s.broken,'03');assert.equal(s.items.filter(i=>i.off).length,1,'its blast is drawn like a grenade');
  const word=g.sent.find(x=>x.type==='hit-confirmed'&&x.part==='blast');assert.equal(word.gun,'barrel');assert.equal(word.shooter,'p1');
  const msg={type:'snapshot',role:'host',room:'r1',mode:'pvp',snapshot:{...json(s),matchId:'m'}};
  assert.ok(validateMessage(msg,'host'));const packed=pack(msg);assert.equal(typeof packed.b,'string');assert.deepStrictEqual(unpack(json(packed)),msg);
  // A new host carries on with the same things broken, and a new match starts whole.
  const next=match([pane(0,-2),drum(0,-5)]);next.m.reset({matchId:'m',matchRevision:1,resume:{snapshot:json(s),was:'p2'}});
  assert.ok(next.gone.has(1));assert.equal(next.m.snapshot('p2').broken,'03');
  m.reset({matchId:'n',matchRevision:2});assert.equal(g.gone.size,0);assert.equal(m.snapshot('p2').broken,undefined);
});
test('a row of barrels goes up one after the other, and the grenade in the air stays',()=>{
  const g=match(Array.from({length:16},(_,i)=>drum(i*.8-6,-20))),{m}=g;
  const live=m.items.throwFrom({x:30,y:0,z:30,yaw:0,pitch:0,vx:0,vy:0,vz:0,height:1.7},0,'p1',m.core.tick);
  m.broken.light(0,'p1',m.core.tick+1);g.tick(2);assert.equal(m.broken.broken.size,1);
  g.tick(140);assert.equal(m.broken.broken.size,16);assert.ok(m.items.items.length<=Items.MAX_ITEMS);assert.ok(m.items.items.includes(live));
});
test('taking barrels out of the map and putting them back leaves it as it was',()=>{
  const im=()=>({instanceMatrix:{array:new Float32Array(48).fill(1)}}),red=im(),grey=im(),a={minY:0,maxY:1},top={minY:1,maxY:2};
  const gone=B.remover([[{box:a,mesh:red,at:0},{box:top,mesh:grey,at:2}],[{box:{minY:0,maxY:1},mesh:red,at:1},{box:top,mesh:grey,at:2}]]);
  gone(0,true);gone(0,true);assert.ok(a.maxY<-900);assert.ok(top.maxY<-900);gone(1,true);assert.equal(top.maxY,2-1000,'once, though two held it up');
  gone(0,false);assert.equal(a.maxY,1);assert.ok(top.maxY<0);gone(1,false);assert.equal(top.minY,1);assert.deepEqual([...red.instanceMatrix.array],Array(48).fill(1));
});
