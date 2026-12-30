'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Footfalls,closestOnPath}=require('./footfalls.js');
const walk=(f,speed,seconds,fps=60)=>{const out=[];let x=f.at?.x||0;
  for(let i=0;i<seconds*fps;i++){x+=speed/fps;const e=f.update({x,y:0,z:0,grounded:true},1/fps);if(e)out.push(e);}return out;};
test('steps match the pace, at any frame rate',()=>{
  for(const fps of [30,60,144]){
    const steps=walk(new Footfalls(),4.9,10,fps);
    assert.ok(Math.abs(steps.length-22)<=2,`${steps.length} at ${fps}`);
    assert.ok(steps.slice(1).every(s=>s.type==='step'&&s.gait==='walk'));
  }
  assert.equal(walk(new Footfalls(),7.9,3).at(-1).gait,'run');
  assert.equal(walk(new Footfalls(),2.35,6).at(-1).gait,'crouch');
});
test('standing still, small corrections and respawns are silent',()=>{
  const f=new Footfalls();
  assert.deepEqual(walk(f,0,2),[]);
  for(let i=0;i<300;i++)assert.equal(f.update({x:i%2*.004,y:0,z:0,grounded:true},1/60),null);
  assert.equal(f.update({x:20,y:0,z:20,grounded:true},1/60),null);
});
test('a jump is one take-off and one landing',()=>{
  const f=new Footfalls(),seen=[];let y=0,v=6.95;
  f.update({x:0,y,z:0,grounded:true},1/60);
  for(let i=0;i<90;i++){v-=19.5/60;y=Math.max(0,y+v/60);const e=f.update({x:0,y,z:0,grounded:y===0},1/60);if(e)seen.push(e.type);}
  assert.deepEqual(seen,['jump','land']);
});
test('a double jump is heard twice, even when drawn between network updates',()=>{
  for(const fps of [60,144]){
    const path=[0];let y=0,v=6.95;
    for(let i=0;i<150;i++){if(i===25)v=6.05;v-=19.5/60;y=Math.max(0,y+v/60);path.push(y);}
    const f=new Footfalls(),seen=[];
    for(let t=0;t<2.4;t+=1/fps){const k=t*60,i=Math.floor(k),h=path[i]+(path[i+1]-path[i])*(k-i);
      const e=f.update({x:0,y:h,z:0,grounded:h<.02},1/fps);if(e)seen.push(e.type);}
    assert.deepEqual(seen,['jump','jump','land'],`${fps} fps`);
  }
});
test('stepping off a kerb or a shaky grounded flag is not a landing',()=>{
  const f=new Footfalls();f.update({x:0,y:0,z:0,grounded:true},1/60);
  for(let i=0;i<60;i++)assert.equal(f.update({x:0,y:0,z:0,grounded:i%2===0},1/60),null);
});
test('a near miss is measured from the bullet path, not from where it lands',()=>{
  const r=closestOnPath({x:0,y:1,z:0},{x:0,y:1,z:-50},{x:1,y:1,z:-20});
  assert.equal(r.distance,1);assert.equal(r.point.z,-20);
  assert.equal(closestOnPath({x:0,y:1,z:0},{x:0,y:1,z:-10},{x:0,y:1,z:-20}).distance,10);
});
