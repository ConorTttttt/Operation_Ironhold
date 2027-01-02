'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Items=require('./items.js'),{DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const flat={move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
const cmd=(x={})=>({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,heal:false,jumpPress:0,reloadPress:0,throwPress:0,...x});
/* A wall across the yard at z=5, as thick as you like, for everything that asks. */
const wallAt5=(o,d,range)=>{if(!d.z)return null;const t=(5-o.z)/d.z;return t>0&&t<=range?{distance:t,normal:{x:0,y:0,z:-Math.sign(d.z)}}:null;};
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const weapons=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
function playing({mode='pvp',wall=false,...o}={}){
  const sent=[],hurt=[],hit=[];
  const m=new HostMatch({mode,env:flat,weapons,worldRayDistance:(a,d,r)=>wall?wallAt5(a,d,r)?.distance??Infinity:Infinity,
    surfaceAt:wall?wallAt5:()=>null,send:(type,p,to)=>sent.push({type,to,...p}),hooks:{hurt:e=>hurt.push(e),hit:e=>hit.push(e),...o.hooks},...o});
  m.reset({matchId:'m1',matchRevision:1});m.connected=true;m.core.startImmediately();for(const id of m.ids)m.core.endProtection(id);
  const run=(n,c={})=>{for(let i=0;i<n;i++)m.tick(cmd(c));};
  return {m,core:m.core,sent,hurt,hit,run,me:m.core.players.p1,foe:m.core.players.p2};
}
/* A frag that goes off on the next tick. */
const plant=(g,x,z,by='p1',y=.06)=>g.m.items.items.push({id:50,kind:0,by,off:false,at:g.core.tick+1,born:0,rest:true,x,y,z,vx:0,vy:0,vz:0});
const put=(p,x,z)=>Object.assign(p,{x,z,y:0,hp:100,armor:50});

test('a life starts with one grenade and one medical kit, three grenades in co-op, none in gun game',()=>{
  const g=playing();assert.deepEqual([g.me.grenades,g.me.medkits],[1,1]);
  const c=playing({mode:'coop'});assert.deepEqual([c.me.grenades,c.me.medkits],[3,1]);
  const gg=playing({rules:'gungame'});gg.run(1,{throwPress:1});assert.deepEqual([gg.me.grenades,gg.me.medkits,gg.me.throwAt],[0,0,0]);
  Object.assign(g.me,{grenades:0,medkits:0,gear:1});g.core.damage('p1',500);g.run(200);
  assert.equal(g.me.alive,true);assert.deepEqual([g.me.grenades,g.me.medkits,g.me.gear],[1,1,1]);
});
test('a grenade is chosen before a life, and only one that exists',()=>{
  const h=new DuoHost({mode:'pvp',...flat});
  assert.equal(h.setGear('p2',1),true);for(const bad of [2,-1,'1',null,undefined,1.5])assert.equal(h.setGear('p2',bad),false);
  assert.equal(h.players.p2.gear,1);h.startImmediately();assert.ok(h.setGear('p2',0));assert.equal(h.players.p2.gear,1,'the next life has it');
});
test('one press throws one grenade, puts the gun down for it and ends spawn protection',()=>{
  const g=playing();g.core.protectTicks=90;g.core.protect('p1');put(g.me,0,20);put(g.foe,20,20);
  g.run(1,{throwPress:1});assert.equal(g.me.grenades,0);assert.ok(g.me.throwAt);assert.equal(g.me.shield,undefined);assert.equal(g.m.items.items.length,0);
  g.m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'rifle'});g.run(Items.THROW.wind,{throwPress:1});
  assert.equal(g.m.items.items.length,1);assert.equal(g.me.mag,30);
  g.run(60,{throwPress:2});assert.equal(g.m.items.items.length,1,'only one was carried');
  assert.ok(g.m.items.items[0].z<8,'it flies the way the thrower looks');
});
test('dying with a grenade in the hand drops nothing',()=>{
  const g=playing();g.run(1,{throwPress:1});g.core.damage('p1',500);g.run(30);assert.equal(g.m.items.items.length,0);
});
test('every throw lands in the yard, bounces off walls and comes to rest',()=>{
  for(const [yaw,pitch] of [[0,0],[1,.6],[2,1.2],[3,-1.2],[4,.3],[5,0]]){
    const f=new Items.Field({ray:wallAt5}),p={x:0,y:0,z:7,height:1.72,yaw,pitch,vx:0,vy:0,vz:0},i=f.throwFrom(p,1,'p1',0);
    for(let t=1;t<Items.CLOUD.fuse&&!i.off;t++){f.step(t);assert.ok(Math.abs(i.x)<=29.5&&Math.abs(i.z)<=29.5&&i.y>=.06&&i.z>5,JSON.stringify([yaw,pitch,t,i]));}
    f.step(Items.CLOUD.fuse);assert.equal(i.off,true);assert.ok(i.y<.1,'smoke starts on the ground');
  }
  // Pressed against a wall, it still can't start on the far side.
  const f=new Items.Field({ray:wallAt5}),i=f.throwFrom({x:0,y:0,z:5.3,height:1.72,yaw:0,pitch:0,vx:0,vy:0,vz:0},0,'p1',0);assert.ok(i.z>5);
});
test('a frag kills up close, hurts less further out and stops at its reach',()=>{
  const at=d=>{const g=playing();put(g.me,25,25);put(g.foe,d,0);plant(g,0,0);g.run(2);return g.foe.alive?150-g.foe.hp-g.foe.armor:Infinity;};
  assert.equal(at(1),Infinity);const list=[2.5,4,5.5,6.9].map(at);
  assert.ok(list.every((v,i)=>v>0&&(!i||v<list[i-1])),String(list));assert.equal(at(7.5),0);
});
test('cover stops a frag',()=>{
  const g=playing({wall:true});put(g.foe,0,4);put(g.me,25,25);plant(g,0,6);g.run(2);assert.equal(g.foe.hp,100);
  const half=Items.blastDamage({x:0,y:0,z:0},{x:3,y:0,z:0},1.72,(a,b)=>b.y>1),all=Items.blastDamage({x:0,y:0,z:0},{x:3,y:0,z:0},1.72,()=>true);
  assert.ok(half>all*.3&&half<all*.6,'half a body behind a crate takes about half');
});
test('your own frag hurts you but never your side, and killing yourself scores for nobody',()=>{
  const g=playing({ids:['p1','p2','p3','p4'],teams:{p1:0,p2:1,p3:0,p4:1}}),{p3,p4}=g.core.players;
  for(const p of [g.me,g.foe,p3,p4])put(p,.5,0);plant(g,0,0);g.run(1);
  assert.deepEqual([g.me.alive,p3.alive,g.foe.alive,p4.alive],[false,true,false,false]);assert.deepEqual(g.core.score,{p1:2,p2:0,p3:0,p4:0});
  assert.equal(g.hurt.length,1);assert.equal(g.hurt[0].part,'blast');assert.equal(g.hit.length,2);
  const c=playing({mode:'coop'});put(c.me,.5,0);put(c.foe,.5,0);plant(c,0,0,'p2');c.run(1);assert.equal(c.foe.alive,false);assert.equal(c.me.hp,100);
});
test('the joining player is told of a blast, and everyone sees the same list',()=>{
  const g=playing();put(g.me,25,25);put(g.foe,.5,0);plant(g,0,0);g.run(1);
  const told=g.sent.find(m=>m.type==='hit-confirmed');assert.deepEqual([told.part,told.target,told.killed,told.shooter,Items.isBlast(told.seq)],['blast','p2',true,'p1',true]);
  assert.deepEqual(g.m.snapshot('p2').items,[{id:50,kind:0,off:true,at:g.core.tick,x:0,y:.06,z:0}]);
  g.run(Items.BLAST.shown);assert.equal(g.m.snapshot('p2').items,undefined);
});
test('a frag hurts the squad through the page, which says whom it hit',()=>{
  const g=playing({mode:'coop',hooks:{hit:()=>{},blast:i=>[{target:'ai-3',killed:true}]}});plant(g,0,0,'p2');g.run(1);
  assert.equal(g.sent.find(m=>m.type==='hit-confirmed').target,'ai-3');
});
test('a medical kit takes three seconds, heals 60, and is kept if you stop',()=>{
  const g=playing(),hit=()=>{g.core.hurtAt.p1=g.core.tick;};g.me.hp=30;g.me.armor=0;hit(); // so nothing comes back by itself
  g.run(Items.HEAL.ticks-1,{heal:true});assert.equal(g.me.hp,30);g.run(1);assert.deepEqual([g.me.healT,g.me.medkits],[0,1]);
  hit();g.run(Items.HEAL.ticks,{heal:true});assert.deepEqual([g.me.hp,g.me.armor,g.me.medkits,g.me.healT],[90,0,0,0]);
  hit();g.run(Items.HEAL.ticks,{heal:true});assert.equal(g.me.hp,90,'there is only one');
  const full=playing();full.run(200,{heal:true});assert.equal(full.me.medkits,1,'nothing to heal');
});
test('nobody can shoot, sprint or reload while healing',()=>{
  const g=playing();g.me.hp=50;g.me.mag=g.me.inventory[0].mag=g.m.shots.peers.get('local-p1').mag=10;const heal={heal:true,forward:1,sprint:true,reload:true};
  g.run(30,heal);g.m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'rifle'});g.run(30,heal);
  assert.equal(g.me.mag,10);assert.equal(g.me.reloadUntil,0);assert.equal(g.me.sprint,false);assert.ok(Math.hypot(g.me.vx,g.me.vz)<3);
});
test('a page that only predicts never throws or heals by itself',()=>{
  const h=new DuoHost({mode:'pvp',...flat});h.startImmediately();h.players.p1.hp=20;
  for(let i=1;i<400;i++){h.accept({...cmd({heal:true}),seq:i},'p1');h.step();}
  assert.deepEqual([h.players.p1.hp,h.players.p1.medkits,h.players.p1.healT],[20,1,Items.HEAL.ticks-1]);
});
test('smoke hides what is behind it from both sides, but not what is beside it',()=>{
  const list=Items.clouds([{id:1,kind:1,off:true,at:0,x:0,y:.06,z:0}],300),a={x:-10,y:1.6,z:0},b={x:10,y:1.6,z:0};
  assert.equal(Items.hidden(a,b,list),true);assert.equal(Items.hidden(b,a,list),true);
  assert.ok(Math.abs(Items.smokeBetween(a,b,list)-Items.smokeBetween(b,a,list))<1e-9);
  assert.equal(Items.hidden({...a,z:5},{...b,z:5},list),false);assert.equal(Items.hidden(a,{...a,x:-5},list),false);
  assert.equal(Items.hidden(a,{x:0,y:1.6,z:0},list),true,'and what is in the middle');
  assert.equal(Items.hidden({x:0,y:1.6,z:0},{x:.8,y:1.6,z:0},list),false,'inside it, only the very near is seen');
  // Added up in small steps, it comes to the same.
  let sum=0;const c=list[0],n=20000;for(let i=0;i<n;i++){const x=-10+20*(i+.5)/n,r2=((x-c.x)**2+(1.6-c.y)**2+c.z**2)/c.radius**2;if(r2<1)sum+=c.density*(1-r2)*20/n;}
  assert.ok(Math.abs(sum-Items.smokeBetween(a,b,list))<1e-3);
});
test('smoke opens, stays and is gone after its time; the oldest goes first',()=>{
  const r=t=>Items.cloudAt(t);assert.ok(r(5).radius<r(40).radius);assert.equal(r(300).density,Items.CLOUD.density);assert.ok(r(Items.CLOUD.burn-20).density<1);assert.equal(r(Items.CLOUD.burn).density,0);
  const f=new Items.Field({ray:()=>null});for(let i=0;i<8;i++)f.items.push({id:i,kind:1,off:true,at:i,x:0,y:0,z:0});f.step(20);
  assert.deepEqual(f.items.map(i=>i.id),[2,3,4,5,6,7]);f.step(2+Items.CLOUD.burn);assert.equal(f.items.length,5);
});
test('a thrown grenade is drawn evenly whatever the gaps between messages',()=>{
  const v=new Items.View(6),x=[];
  for(let ms=0,t=0;ms<1000;ms+=8){if(ms*.06>=t+3){t=Math.floor(ms*.06);if(t%12)v.push(t,[{id:1,kind:0,off:false,at:900,x:t*.2,y:1,z:0}],ms);}
    const s=v.at(ms);if(ms>300&&s.list[0])x.push(s.list[0].x);}
  const steps=x.slice(1).map((n,i)=>n-x[i]);assert.ok(Math.min(...steps)>=0);assert.ok(Math.max(...steps)<.3,String(Math.max(...steps)));
});
test('health comes back by itself after a while without a hit, and armour does not',()=>{
  const g=playing(),wait=Items.REGEN.wait.pvp;put(g.me,0,20);put(g.foe,20,20);
  g.core.damage('p1',100);assert.deepEqual([g.me.hp,g.me.armor],[50,0]);
  g.run(wait-1);assert.equal(g.me.hp,50);g.run(60);assert.ok(Math.abs(g.me.hp-62)<.5,String(g.me.hp));
  const hp=g.me.hp;g.core.damage('p1',10);g.run(wait-1);assert.ok(Math.abs(g.me.hp-(hp-10))<1e-9,'another hit starts the wait again');
  g.run(600);assert.deepEqual([g.me.hp,g.me.armor],[100,0]);assert.equal(g.foe.hp,100);
});
test('the wait is longer against soldiers, and a dead player stays dead',()=>{
  const g=playing({mode:'coop'});put(g.me,0,20);put(g.foe,20,20);g.core.damage('p1',100);
  g.run(Items.REGEN.wait.coop-1);assert.equal(g.me.hp,50);g.run(5);assert.ok(g.me.hp>50);
  g.core.damage('p2',400);g.run(900);assert.deepEqual([g.foe.hp,g.foe.alive],[0,false]);
});
test('the extra health of a mode does not come back by itself, and a lower limit holds',()=>{
  assert.equal(Items.regrow(150,1e4,'pvp',200),150);assert.equal(Items.regrow(99.9,1e4,'pvp',200),100);assert.equal(Items.regrow(60,1e4,'pvp',60),60);
});
test('a new host starts the wait again, and a page that only predicts leaves health alone',()=>{
  const g=playing();put(g.me,0,20);g.core.damage('p1',100);g.run(200);
  const next=playing();next.core.restore(g.core.snapshot());next.run(Items.REGEN.wait.pvp-5);assert.equal(next.me.hp,50);next.run(30);assert.ok(next.me.hp>50);
  const copy=new DuoHost({mode:'pvp',...flat});copy.startImmediately();copy.damage('p1',100);const hp=copy.players.p1.hp;for(let i=0;i<900;i++)copy.step();assert.equal(copy.players.p1.hp,hp);
});
test('a frag that kills after its thrower has died says so, and one that takes both does not',()=>{
  const told=g=>g.sent.filter(m=>m.type==='hit-confirmed').map(m=>[m.target,m.killed,!!m.late]);
  const g=playing();put(g.me,25,25);put(g.foe,.5,0);g.me.alive=false;plant(g,0,0);g.run(1);assert.deepEqual(told(g),[['p2',true,true]]);assert.equal(g.hit[0].late,true);
  const both=playing();put(both.me,.5,0);put(both.foe,-.5,0);plant(both,0,0);both.run(1);assert.equal(both.foe.alive,false);assert.ok(both.hit.every(h=>!h.late));
});
