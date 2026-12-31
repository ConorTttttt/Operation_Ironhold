'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('./gamepad.js');
const pad=(id,mapping,buttons,axes)=>({id,mapping,axes,buttons:buttons.map(value=>({value,pressed:value>.5}))});
const down=s=>s.buttons.flatMap((v,i)=>v>.5?[i]:[]);
const only=(n,i)=>Array.from({length:n},(_,k)=>+(k===i));

test('a controller the browser knows is taken as it is',()=>{
  const s=P.read(pad('Xbox','standard',only(17,7),[.1,-1,.5,0]));
  assert.deepEqual(down(s),[7]);assert.deepEqual([s.left,s.right],[[.1,-1],[.5,0]]);
});
test('a controller Linux passes on raw ends up in the same places',()=>{
  const x=(i,axes=[0,0,-1,0,0,-1,0,0])=>P.read(pad('045e-028e-Microsoft X-Box 360 pad','',only(11,i),axes),{});
  assert.deepEqual([0,1,2,3,4,5,6,7,8,9,10].map(i=>down(x(i))[0]),[0,1,2,3,4,5,8,9,16,10,11]);
  const sony=i=>down(P.read(pad('054c-0ce6-Wireless Controller','',only(13,i),[0,0,-1,0,0,-1,0,0]),{}));
  assert.deepEqual([sony(2),sony(3)],[[3],[2]]);                 // triangle on top, square on the left
  const s=x(-1,[.2,.3,1,.4,.5,-1,-1,1]);
  assert.deepEqual(down(s),[6,13,14]);assert.deepEqual([s.left,s.right],[[.2,.3],[.4,.5]]);
});
test('a trigger nobody has touched is not half pulled',()=>{
  const woke={},read=v=>P.read(pad('','',Array(11).fill(0),[0,0,0,0,0,v,0,0]),woke).buttons[7];
  assert.equal(read(0),0);assert.equal(read(-1),0);assert.equal(read(0),.5);assert.equal(read(1),1);
});
test('missing or broken values do no harm',()=>{
  const s=P.read({id:'',mapping:'',buttons:[{pressed:true},1],axes:[NaN]});
  assert.deepEqual(down(s),[0,1]);assert.deepEqual([s.left,s.right],[[0,0],[0,0]]);
});
test('triggers do not chatter and sticks do not drift',()=>{
  assert.ok(P.isDown(.6,false)&&P.isDown(.4,true)&&!P.isDown(.4,false)&&!P.isDown(.3,true));
  assert.deepEqual(P.push([.08,-.08],.12),[0,0]);
  const [x,y]=P.push([.8,.8],.12,1.8);assert.ok(Math.abs(Math.hypot(x,y)-1)<1e-9&&Math.abs(x-y)<1e-9);
  assert.ok(P.push([.5,0],.12,1.8)[0]<.3);
});
test('menus move to the box a player would expect',()=>{
  const box=(left,top,w=100,h=30)=>({left,top,right:left+w,bottom:top+h});
  const grid=[box(0,0),box(120,0),box(0,50),box(120,50),box(0,100,220)];
  assert.equal(P.nearest(grid[0],grid,P.RIGHT),1);assert.equal(P.nearest(grid[1],grid,P.DOWN),3);
  assert.equal(P.nearest(grid[3],grid,P.DOWN),4);assert.equal(P.nearest(grid[4],grid,P.UP),2);
  assert.equal(P.nearest(grid[0],grid,P.LEFT),-1);
  assert.equal(P.direction({buttons:Array(17).fill(0),left:[-.9,.3]}),P.LEFT);
  assert.equal(P.direction({buttons:Array(17).fill(0),left:[.3,.3]}),null);
});
test('buttons are named as printed on the controller',()=>{
  assert.deepEqual([P.label(0,'Xbox'),P.label(7,'054c-0ce6'),P.label(0,'057e-2009 Pro Controller'),P.label(12)],['A','R2','B','D-PAD ↑']);
});
test('the stick is slower on a body and nowhere else',()=>{
  const eye={x:0,y:1.6,z:0},body={x:0,y:0,z:-10,height:1.8},k=(yaw,pitch=0,b=body)=>P.slowdown(eye,yaw,pitch,b);
  assert.equal(k(0),.45);assert.equal(k(.2),1);assert.equal(k(Math.PI),1);assert.equal(k(0,.3),1);
  assert.ok(k(.055)>.45&&k(.055)<1);assert.equal(k(2*Math.PI),.45);
  assert.equal(k(-Math.PI/2,0,{...body,x:10,z:0}),.45);          // turning right is a smaller yaw
});
