/* The camera must follow the mouse exactly and move evenly at any frame rate. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost,FixedClock}=require('./duo-core.js'),{LocalView}=require('./stability.js');
const cmd=(seq,o={})=>({seq,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,...o});
const host=()=>{const h=new DuoHost({mode:'pvp',move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0,
  spawns:{p1:{x:0,y:0,z:0},p2:{x:9,y:0,z:0}}});h.startImmediately();return h;};
for(const fps of [30,60,144])test(`a fast 180 degree flick keeps every degree at ${fps} fps`,()=>{
  const h=host(),clock=new FixedClock(),frames=Math.round(.15*fps);let yaw=0,seq=0;
  for(let i=0;i<frames+fps;i++){ // same order as the game: step, copy yaw back, then mouse
    clock.advance(1/fps,()=>{h.accept(cmd(++seq,{yaw}),'p1');h.step();yaw=h.players.p1.yaw;});
    if(i<frames)yaw+=Math.PI/frames;
  }
  assert.ok(Math.abs(yaw-Math.PI)<1e-9,`ended at ${yaw*180/Math.PI} degrees`);
});
for(const fps of [40,60,75,144,240])test(`running looks even at ${fps} fps`,()=>{
  const h=host(),clock=new FixedClock(),view=new LocalView();let seq=0,last=null;const moved=[];
  for(let i=0;i<fps*2;i++){
    clock.advance(1/fps,()=>{h.accept(cmd(++seq,{forward:1}),'p1');h.step();view.tick(h.players.p1);});
    const at=view.sample(clock.alpha);if(at&&last&&i>fps)moved.push(last.z-at.z);last=at;
  }
  const want=4.9/fps;
  assert.ok(moved.every(d=>Math.abs(d-want)<want*.01),`${Math.min(...moved)}..${Math.max(...moved)}, want ${want}`);
});
test('respawns and teleports are not blended',()=>{
  const v=new LocalView();assert.equal(v.sample(.5),null);
  v.tick({x:0,y:0,z:0,lifeId:0});v.tick({x:1,y:0,z:0,lifeId:1});assert.equal(v.sample(0).x,1);
  v.tick({x:9,y:0,z:0,lifeId:1});assert.equal(v.sample(0).x,9);
});
test('a host correction shifts the view without stopping its motion',()=>{
  const v=new LocalView({easeDistance:0});v.tick({x:0,y:0,z:0,lifeId:0});v.tick({x:.1,y:0,z:0,lifeId:0});
  v.correct({x:.3,y:0,z:0,lifeId:0});
  assert.ok(Math.abs(v.sample(0).x-.2)<1e-9);assert.equal(v.sample(1).x,.3);
  v.correct({x:5,y:0,z:0,lifeId:1});assert.equal(v.sample(0).x,5);
});
