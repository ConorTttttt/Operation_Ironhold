/* Getting about should feel smooth: round corners, over crates, down stairs, and a limit on sprinting.
   Uses the game's own movement and collision on a few plain boxes. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {movePlayer,createPlayer,WIND,windLeft}=require('./duo-core.js'),{create,motorEnv}=require('./map-collision.js');
const {LocalView}=require('./stability.js');
const V=function(x,y,z){this.set(x,y,z);};V.prototype.set=function(x,y,z){this.x=x;this.y=y;this.z=z;return this;};
/** Boxes as the map has them. Rays up and down are all that movement needs. */
function world(...boxes){
  const colliders=boxes.map(([x,z,w,d,h])=>({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:0,maxY:h}));
  const THREE={Vector3:V,Raycaster:function(){
    this.set=(o,d)=>{this.o={...o};this.up=d.y>0;};
    this.intersectObjects=()=>this.up?[]:[0,...colliders.filter(c=>this.o.x>=c.minX&&this.o.x<=c.maxX&&this.o.z>=c.minZ&&this.o.z<=c.maxZ).map(c=>c.maxY)]
      .filter(y=>y<=this.o.y).sort((a,b)=>b-a).map(y=>({point:{y}}));}};
  return motorEnv(create({THREE,colliders,worldSolid:[],groundMesh:[],ceilMesh:[]}),{radius:.36,standHeight:1.72});
}
// Everyone here runs towards +z.
const cmd=o=>({forward:1,strafe:0,yaw:Math.PI,pitch:0,sprint:false,crouch:false,jump:false,...o});
const run=(p,env,n,o={},each=()=>{})=>{for(let i=0;i<n;i++){movePlayer(p,cmd(typeof o==='function'?o(i):o),env);each(p,i);}return p;};

for(const overlap of [.05,.2,.3])test(`a corner ${overlap} m in the way is slid round, not run into`,()=>{
  const p=run(createPlayer(1.36-overlap,-3),world([0,0,2,2,3]),90);
  assert.ok(p.z>3,'stopped at '+p.z);assert.ok(Math.abs(p.x-1.36)<.01);
});
test('a wall still stops whoever runs straight at it, and two walls a corner',()=>{
  assert.ok(run(createPlayer(0,-3),world([0,0,2,2,3]),120).z<=-1.36);
  const p=run(createPlayer(-1,-3),world([0,0,6,2,3],[1,-3,1,6,3]),240,{yaw:Math.PI+.7});
  assert.ok(p.z<=-1.36&&p.x<=.14,p.x+' '+p.z);
});
test('jumping at a crate goes over it without stopping, and keeps running',()=>{
  const env=world([0,0,1,1,1]),p=createPlayer(0,-4);let still=0,highest=0;
  run(p,env,80,()=>({sprint:true,jump:p.z>-1.6}),q=>{if(Math.hypot(q.vx,q.vz)<4&&q.z>-3)still++;highest=Math.max(highest,q.y);});
  assert.equal(still,0);assert.ok(p.z>2,'only reached '+p.z);assert.ok(highest<1.5,'climbed, not jumped: '+highest);
});
test('a climb moves evenly and never backwards',()=>{
  for(const h of [.6,1,1.35])for(const sprint of [true,false]){
    const env=world([0,0,3,3,h]),p=createPlayer(0,-4);let last=p.z,climbed=0;
    run(p,env,90,()=>({sprint,jump:p.z>-2.4}),q=>{assert.ok(q.z>=last-1e-9);assert.ok(q.z-last<.2,'lurched '+(q.z-last));last=q.z;climbed+=q.mantleT>0;});
    assert.ok(climbed>5);assert.ok(p.z>-1,`h ${h}: ${p.z}`);
  }
});
test('letting go during a climb stops on top',()=>{
  const env=world([0,0,6,6,1]),p=createPlayer(0,-3.6);
  run(p,env,60,i=>i<6?{jump:true}:{forward:0});assert.equal(p.y,1);assert.equal(Math.hypot(p.vx,p.vz),0);
});
test('a tap of jump does not climb something too tall to clear; holding it does',()=>{
  const env=world([0,0,6,6,1.9]);
  assert.equal(run(createPlayer(0,-3.5),env,90,i=>({jump:i===5})).y,0);
  assert.equal(run(createPlayer(0,-3.5),env,90,i=>({jump:i>=5&&i<60})).y,1.9);
});
test('feet stay on the ground down steps, and a jump or a real drop still leaves it',()=>{
  const env=world(...Array.from({length:6},(_,i)=>[0,i*.4,2,.4,1.2-i*.2])),p=createPlayer(0,0);p.y=1.2;
  run(p,env,40,{},q=>assert.equal(q.grounded,true));assert.equal(p.y,0);
  const q=createPlayer(0,0);q.y=1.2;run(q,world([0,0,1,1,1.2]),12);assert.equal(q.grounded,false);
  const j=createPlayer(0,0);run(j,world(),1,{jump:true});assert.equal(j.grounded,false);
});
test('a jump pressed just before landing happens on landing, and only once',()=>{
  const env=world(),p=createPlayer(0,0);p.grounded=false;p.y=.5;p.vy=-5;p.jumpsLeft=0;
  let jumps=0;run(p,env,120,i=>({jump:i>=1}),q=>{if(q.vy>6.5)jumps++;});assert.equal(jumps,1);
});
test('letting go of sprint slows down over a few steps',()=>{
  const env=world(),p=createPlayer(0,-20);run(p,env,60,{sprint:true});let v=Math.hypot(p.vx,p.vz);assert.ok(v>7.8);
  run(p,env,20,{},q=>{const now=Math.hypot(q.vx,q.vz);assert.ok(v-now<.5);v=now;});assert.ok(Math.abs(v-4.9)<.01);
});
test('sprinting lasts six seconds, then needs a breath, then comes back',()=>{
  const env={...world(),move:p=>p},p=createPlayer(0,0);let n=0; // on the spot
  while(p.wind>0){run(p,env,1,{sprint:true});n++;}
  assert.equal(n,360);run(p,env,1,{sprint:true});assert.equal(p.sprint,false);
  for(n=1;!p.sprint;n++)run(p,env,1,{sprint:true});
  assert.ok(Math.abs(n-75)<=1,n+' steps');       // 1.25 s, and no stutter on the way
  for(n=0;p.sprint;n++)run(p,env,1,{sprint:true});assert.ok(n>=89,n+' steps');
  run(p,env,400);assert.equal(p.wind,WIND.MAX);assert.equal(windLeft(p),1);
});
test('the breath shown never jumps',()=>{
  const env={...world(),move:p=>p},p=createPlayer(0,0);let last=1;
  run(p,env,1500,i=>({sprint:i%700<600}),q=>{const now=windLeft(q);assert.ok(Math.abs(now-last)<.006&&now>=0&&now<=1);last=now;});
});
test('the eyes follow a kerb smoothly, and a slope at once',()=>{
  const v=new LocalView(),at=(y,z)=>({x:0,y,z,lifeId:0,grounded:true});v.tick(at(0,0));v.tick(at(0,.1));let last=0;
  for(let i=2;i<40;i++){v.tick(at(.3,i*.1));const y=v.sample(1).y;assert.ok(y>=last&&y-last<.07,'moved '+(y-last));last=y;}
  assert.ok(last>.29);
  const s=new LocalView();for(let i=0;i<20;i++)s.tick(at(i*.05,i*.1));assert.ok(Math.abs(s.sample(1).y-.95)<1e-9);
});

/* ---- sliding ---- */
const flat=()=>({...world(),half:200});
test('crouching at a sprint slides: faster at first, slower by the end, then up again',()=>{
  const env=flat(),p=createPlayer(0,0);run(p,env,40,{sprint:true});const from=p.z,wind=p.wind;let top=0,n=0;
  run(p,env,2,{sprint:true,crouch:true});assert.ok(p.slide>0&&p.crouch&&p.height===1.08);assert.ok(p.wind<=wind-285);
  while(p.slide>0){run(p,env,1,{sprint:true},q=>{top=Math.max(top,Math.hypot(q.vx,q.vz));});n++;}
  assert.ok(top>9.5&&Math.hypot(p.vx,p.vz)<5.6,'top '+top);assert.ok(n>=39&&n<=42,n+' steps');
  const far=p.z-from;assert.ok(far>4.5&&far<(n+2)*7.9/60,'slid '+far); // never further than sprinting would be
  run(p,env,20,{sprint:true});assert.equal(p.crouch,false);assert.ok(Math.hypot(p.vx,p.vz)>7.8);
});
test('no slide from a walk, while aiming, or by holding crouch',()=>{
  const env=flat();
  for(const o of [{},{sprint:true,ads:true}]){const p=createPlayer(0,0);run(p,env,40,o);run(p,env,10,{...o,crouch:true},q=>assert.equal(q.slide,0));}
  const p=createPlayer(0,0);run(p,env,40,{sprint:true});run(p,env,200,{sprint:true,crouch:true});assert.equal(p.slide,0);assert.ok(p.crouch);assert.ok(Math.hypot(p.vx,p.vz)<2.4);
});
test('crouch pressed in the air slides on landing, and a jump ends a slide with its speed',()=>{
  const env=flat(),p=createPlayer(0,0);run(p,env,40,{sprint:true});run(p,env,10,{sprint:true,jump:true});
  let slid=0;run(p,env,50,{sprint:true,crouch:true},q=>{if(!q.grounded)assert.ok(q.slide<=0);slid+=q.slide>0;});assert.ok(slid>10);
  const q=createPlayer(0,0);run(q,env,40,{sprint:true});run(q,env,6,{sprint:true,crouch:true});run(q,env,1,{sprint:true,jump:true});
  assert.equal(q.slide,0);assert.equal(q.crouch,false);assert.ok(q.vy>6&&Math.hypot(q.vx,q.vz)>8.5);
});
test('a slide can be steered a little, pulled up short, and stops at a wall',()=>{
  const slide=(o,env=flat())=>{const p=createPlayer(0,0);run(p,env,40,{sprint:true});run(p,env,2,{sprint:true,crouch:true});const a=p.z;let n=0;while(p.slide>0){run(p,env,1,o);n++;}return {far:p.z-a,side:Math.abs(p.x),n};};
  const on=slide({}),turned=slide({strafe:1}),back=slide({forward:-1});
  assert.ok(turned.side>1&&turned.side<4,'side '+turned.side);assert.ok(back.far<on.far*.6);
  assert.ok(slide({},{...world([0,9,6,1,3]),half:200}).n<30);
});
test('nobody stands up where there is no room, and nobody slides or climbs in a low place',()=>{
  const c=[{minX:-3,maxX:3,minZ:5,maxZ:9,minY:1.2,maxY:3}],p=createPlayer(0,0); // a gap to slide under
  const env={...flat(),move:(q,dx,dz)=>({x:q.x+dx,y:q.y,z:q.z+dz}),fits:(q,h)=>!(q.z>4.7&&q.z<9.3&&h>1.2)};
  run(p,env,40,{sprint:true});run(p,env,3,{sprint:true,crouch:true});
  run(p,env,200,{},q=>{if(q.z>4.7&&q.z<9.3)assert.ok(q.crouch,'stood up at '+q.z);});assert.ok(p.z>9.3&&!p.crouch);assert.ok(c);
  const q=createPlayer(0,0),low={...flat(),low:x=>x.z>4};run(q,low,40,{sprint:true});run(q,low,40,{sprint:true,crouch:true},x=>{if(x.z>4.2)assert.equal(x.slide,0);});
});

/* ---- over walls ---- */
test('jumping at a wall and holding on goes over it, up to twice a man\'s reach',()=>{
  for(const h of [1,2,3]){
    const env=world();const c=world([0,0,6,.3,h]);
    const p=createPlayer(0,-3);let top=0;run(p,c,150,()=>({jump:p.z>-1.2&&p.z<1}),q=>{top=Math.max(top,q.y);});
    assert.ok(p.z>1,`${h} m: stopped at ${p.z}`);assert.equal(p.y,0);assert.ok(top>=h-.05,'top '+top);assert.ok(env);
  }
  const p=createPlayer(0,-3);run(p,world([0,0,6,.3,4.4]),150,()=>({jump:p.z>-1.2}));assert.ok(p.z<0);
});
test('a tap only jumps, and a post, a thick block or no room behind is not climbed over',()=>{
  const tap=createPlayer(0,-.6);run(tap,world([0,0,6,.3,2.6]),90,i=>({jump:i===2}));assert.ok(tap.z<0);
  const post=createPlayer(0,-.6);run(post,world([0,0,.12,.12,2]),60,{jump:true},q=>assert.equal(q.mantleT,0));
  const shut=createPlayer(0,-.6);run(shut,world([0,0,6,.3,2],[0,1.3,6,1.9,6]),90,{jump:true});assert.ok(shut.z<0,'ended at '+shut.z);
});
