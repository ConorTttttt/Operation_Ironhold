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
