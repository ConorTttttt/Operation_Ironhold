'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HUNTED,killed,marker}=require('./hunted.js');
const field=()=>Object.fromEntries(['p1','p2','p3'].map(id=>[id,{alive:true,hp:40,armor:0}]));

test('the first kill scores and makes the hunted, with more health',()=>{
  const players=field();players.p2.alive=false;
  assert.deepEqual(killed({hunted:null,killer:'p1',victim:'p2',players}),{hunted:'p1',scored:'p1'});
  assert.equal(players.p1.hp,HUNTED.health);assert.equal(players.p1.armor,HUNTED.armor);
});
test('whoever kills the hunted becomes the hunted',()=>{
  const players=field();players.p1.alive=false;
  assert.deepEqual(killed({hunted:'p1',killer:'p3',victim:'p1',players}),{hunted:'p3',scored:'p3'});
  assert.equal(players.p3.hp,HUNTED.health);
});
test('the hunted scores for a kill and gets some health back, never above the most',()=>{
  const players=field();
  assert.deepEqual(killed({hunted:'p1',killer:'p1',victim:'p2',players}),{hunted:'p1',scored:'p1'});
  assert.equal(players.p1.hp,40+HUNTED.perKill);
  players.p1.hp=HUNTED.health-5;killed({hunted:'p1',killer:'p1',victim:'p2',players});
  assert.equal(players.p1.hp,HUNTED.health);
});
test('a kill between two hunters changes nothing',()=>{
  const players=field();
  assert.deepEqual(killed({hunted:'p1',killer:'p2',victim:'p3',players}),{hunted:'p1',scored:null});
  assert.equal(players.p2.hp,40);
});
test('nobody is hunted after the hunted kills themselves, or is killed by someone already dead',()=>{
  const players=field();players.p1.alive=players.p2.alive=false;
  assert.deepEqual(killed({hunted:'p1',killer:null,victim:'p1',players}),{hunted:null,scored:null});
  assert.deepEqual(killed({hunted:'p1',killer:'p1',victim:'p1',players}),{hunted:null,scored:null});
  assert.deepEqual(killed({hunted:'p1',killer:'p2',victim:'p1',players}),{hunted:null,scored:'p2'});
  assert.deepEqual(killed({hunted:'p1',killer:null,victim:'p3',players}),{hunted:'p1',scored:null});
});
test('the marker is on the player in view, and at the nearest edge otherwise',()=>{
  const view={width:1600,height:900,fov:Math.PI/2};
  assert.deepEqual(marker({x:0,y:0,z:-10},view),{x:800,y:450,edge:false,angle:0});
  const right=marker({x:30,y:0,z:-1},view);
  assert.ok(right.edge&&right.x===1544&&Math.abs(right.angle)<.01);
  const left=marker({x:-30,y:0,z:5},view);assert.ok(left.edge&&left.x<100);
  const behind=marker({x:0,y:0,z:10},view);assert.ok(behind.edge&&behind.y===844&&Math.abs(behind.x-800)<1e-6);
  for(let a=0;a<6.3;a+=.1){const m=marker({x:20*Math.sin(a),y:2,z:20*Math.cos(a)},view);
    assert.ok(m.x>=55.9&&m.x<=1544.1&&m.y>=55.9&&m.y<=844.1,`inside the screen at ${a}`);}
});
