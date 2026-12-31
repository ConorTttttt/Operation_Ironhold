/* Where duelists appear, and how long they can't be hurt. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{findSpawnPoints}=require('./spawn-points.js');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0};
const POINTS=[[-26,-26],[26,-26],[-26,26],[26,26],[0,0],[0,24]].map(([x,z],i)=>({x,y:0,z,yaw:i/4}));
const duel=o=>{const h=new DuoHost({mode:'pvp',...flat,spawnPoints:POINTS,protectTicks:120,...o});h.startImmediately();return h;};
const steps=(h,n)=>{for(let i=0;i<n;i++)h.step();};
const seeded=()=>{let n=.137;return ()=>n=(n*997.13+.311)%1;};

test('both start far apart, and each life starts far from the enemy',()=>{
  const random=seeded(),places=new Set();
  for(let i=0;i<40;i++){
    const h=duel({random}),{p1,p2}=h.players;
    assert.ok(Math.hypot(p1.x-p2.x,p1.z-p2.z)>25);
    steps(h,120);h.damage('p2',500,'p1');steps(h,180);
    assert.equal(p2.lifeId,1);assert.ok(Math.hypot(p1.x-p2.x,p1.z-p2.z)>25);
    assert.equal(p2.yaw,h.spawns.p2.yaw);assert.equal(p2.shield.yaw,p2.yaw);places.add(p2.x+','+p2.z);
  }
  assert.ok(places.size>2,'not the same place every time');
});
test('a hidden place beats a further one in plain view, unless it is close',()=>{
  const enemy={x:26,y:0,z:26},hides=p=>new DuoHost({mode:'pvp',...flat,spawnPoints:POINTS,canSee:(a,b)=>!(b.x===p.x&&b.z===p.z)}).chooseSpawn([enemy]);
  assert.deepEqual(hides(POINTS[4]),POINTS[4]);
  assert.notDeepEqual(hides(POINTS[5]),POINTS[5],'26 units away, with 74 on offer');
});
test('co-op, and a yard with nowhere to go, keep the old spawns',()=>{
  for(const o of [{mode:'coop'},{spawnPoints:[]},{spawnPoints:[POINTS[0]]}]){
    const {p1,p2}=duel(o).players;assert.deepEqual([p1.x,p1.z,p2.x,p2.z],[0,24,3,24]);}
  assert.equal(duel({mode:'coop'}).players.p1.shield,undefined);
});
test('protection lasts two seconds of play and covers every new life',()=>{
  const h=new DuoHost({mode:'pvp',...flat,spawnPoints:POINTS,protectTicks:120});
  h.setReady('p1');h.setReady('p2');steps(h,120);assert.equal(h.state,'playing');
  steps(h,119);assert.equal(h.damage('p1',20,'p2'),false);assert.equal(h.players.p1.hp,100);
  h.step();assert.equal(h.damage('p1',500,'p2'),true);assert.equal('shield' in h.players.p1,false);
  steps(h,180);assert.equal(h.damage('p1',20,'p2'),false);steps(h,120);assert.equal(h.damage('p1',20,'p2'),true);
});
test('shooting ends your own protection and not the other player\'s',()=>{
  const seen=[];
  const m=new HostMatch({mode:'pvp',env:{...flat,spawnPoints:POINTS,protectTicks:120},weapons:WEAPONS,worldRayDistance:()=>Infinity,send:type=>seen.push(type)});
  m.reset({matchId:'m',matchRevision:1});m.core.startImmediately();
  Object.assign(m.core.players.p2,{x:m.core.players.p1.x+4,z:m.core.players.p1.z});for(let i=0;i<30;i++)m.tick(cmd());
  const {p1,p2}=m.core.players,to=(a,b)=>{const d=[b.x-a.x,(1.08-1.58),b.z-a.z],l=Math.hypot(...d);return {x:d[0]/l,y:d[1]/l,z:d[2]/l};};
  m.fire({seq:1,aim:to(p1,p2),weapon:'rifle'});m.tick(cmd());
  assert.equal(p1.mag,29);assert.equal(p1.shield,undefined);assert.ok(p2.shield);
  assert.equal(p2.hp,100);assert.ok(!seen.includes('hit-confirmed'),'no hit is reported');
  m.receive({type:'hello'},0);m.receive({type:'shot',matchId:'m',seq:1,weapon:'rifle',aim:to(p2,p1)},0);m.tick(cmd());
  assert.ok(p1.hp<100);assert.equal(p2.shield,undefined);
});
test('places are clear of props, on the ground and never in a sealed pen',()=>{
  // A crate in the middle, and a walled pen around (-20,-20) with open floor inside.
  const boxes=[[-3,3,-3,3],[-25,-15,-26,-25],[-25,-15,-15,-14],[-26,-25,-26,-14],[-15,-14,-26,-14]];
  const blocked=(x,z,_a,_b,r)=>boxes.some(([a,b,c,d])=>Math.hypot(x-Math.max(a,Math.min(b,x)),z-Math.max(c,Math.min(d,z)))<r);
  const list=findSpawnPoints({blocked,groundAt:()=>0,ceilingAt:()=>Infinity,worldRayDistance:()=>Infinity},{radius:.36,standHeight:1.72});
  assert.ok(list.length>=10);
  for(const p of list){assert.equal(blocked(p.x,p.z,0,2,.89),false);assert.ok(!(p.x<-14&&p.x>-26&&p.z<-14&&p.z>-26));}
  for(const a of list)for(const b of list)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=7);
});
