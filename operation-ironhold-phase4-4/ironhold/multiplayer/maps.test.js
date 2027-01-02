/* Every player in a room must end up on the same map, and every map must be complete. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Maps=require('./maps.js');
const game=path.join(__dirname,'..'),html=fs.readFileSync(path.join(game,'index.html'),'utf8');
globalThis.IronholdMaps=Maps;globalThis.window=globalThis;
for(const {id} of Maps.LIST)if(id!=='yard')require(path.join(game,'assets/maps',id+'.js'));

test('the room name carries the map to everyone, and only known maps count',()=>{
  for(const {id} of Maps.LIST){
    const room=Maps.roomFor(id,'match-1f2e3d4c');
    assert.match(room,/^[A-Za-z0-9_-]{1,32}$/);
    for(const role of ['host','client'])assert.equal(Maps.mapId(`?localmp=${role}&room=${room}&map=yard`),id);
    assert.equal(Maps.mapId('?map='+id),id);
  }
  assert.equal(Maps.roomFor('moon','match-1'),'match-1');
  for(const q of ['','?map=moon','?localmp=host&room=moon-1','?localmp=host'])assert.equal(Maps.mapId(q),'yard');
});
test('each map has a file the page loads before the light, and everything a match needs',()=>{
  for(const {id,name,note} of Maps.LIST){
    assert.match(id,/^[a-z]{2,10}$/);assert.ok(name&&note);
    const map=Maps.get(id);
    if(id!=='yard'){
      const at=html.indexOf(`<script src="assets/maps/${id}.js"></script>`);
      assert.ok(at>html.indexOf('multiplayer/maps.js')&&at<html.indexOf('assets/light/baked-light.js'),id);
    }
    assert.equal(map.routes.length,10,'one round for each soldier');
    for(const [x,z] of map.routes.flat())assert.ok(Math.abs(x)<=map.half-2&&Math.abs(z)<=map.half-2);
    assert.ok(map.upper.every(i=>i<10));
  }
});
test('everything that works out paths or movement knows how large the map is',()=>{
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8'),calls=html.match(/IronholdMapCollision\.(create|describe|motorEnv)\(\{[^}]*\}/g);
  assert.ok(calls.length>=5);for(const c of calls)assert.match(c,/half:HALF/,c);
});
test('a map that names its charge sites gets those, and the others work theirs out',()=>{
  const SP=require('./spawn-points.js'),body={radius:.36,standHeight:1.72};
  /* an open floor with one box on it, standing in for a map */
  const room=sites=>({half:30,sites,blocked:(x,z)=>Math.abs(x)>29||Math.abs(z)>29||x>10&&x<16&&z>-20&&z<-14,groundAt:()=>0,ceilingAt:()=>Infinity,worldRayDistance:(a,d,n)=>n});
  const at=sites=>SP.duelOptions(room(sites),body,'charge',8).zones.map(z=>[z.x,z.z]);
  assert.deepEqual(at([[-24,2],[0,-16]]),[[-24,2],[0,-16]]);
  assert.ok(at(null).length>=2);
  assert.deepEqual(at([[-24,2],[13,-17]]),at(null),'one inside a box is no use');
  for(const {id} of Maps.LIST){
    const {chargeSites:s,half}=Maps.get(id);if(id==='yard')assert.equal(s?.length,2);
    if(s)for(const [x,z] of s)assert.ok(Math.abs(x)<half-2&&Math.abs(z)<half-2&&x*2%1===0&&z*2%1===0,id);
    const h=Maps.get(id).holdZones;if(h)for(const [x,z] of h)assert.ok(h.length>=4&&Math.abs(x)<half-2&&Math.abs(z)<half-2&&x*2%1===0&&z*2%1===0,id);
    if(id!=='yard')assert.ok(!s||s!==Maps.get('yard').chargeSites,'not the yard\'s by accident');
  }
});
test('a map can choose its own places for Hold the point',()=>{
  const SP=require('./spawn-points.js'),body={radius:.36,standHeight:1.72};
  const room=zones=>({half:30,zones,blocked:(x,z)=>Math.abs(x)>29||Math.abs(z)>29||x>10&&x<16&&z>-20&&z<-14,groundAt:()=>0,ceilingAt:()=>Infinity,worldRayDistance:(a,d,n)=>n});
  const at=zones=>SP.duelOptions(room(zones),body,'hold',4).zones.map(z=>[z.x,z.z]),mine=[[2,1],[-20,-20],[20,20],[-20,20]];
  assert.deepEqual(at(mine).map(String).sort(),mine.map(String).sort());
  assert.equal(at([...mine,[13,-17]]).length,4,'one inside a box is left out');
  assert.deepEqual(at(mine.slice(1)),at(null),'three are too few to choose from');
});
