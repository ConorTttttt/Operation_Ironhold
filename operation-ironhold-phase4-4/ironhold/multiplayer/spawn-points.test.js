/* Where duelists appear, and how long they can't be hurt. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{findSpawnPoints,findEnds,chooser,squadOptions}=require('./spawn-points.js');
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

/* ---- coming back beside a teammate ---- */
// Open floor with one long wall along x=4 from z=-20 to the far end.
const inWall=(x,z,r)=>Math.abs(x-4)<.5+r&&z>-20-r;
const yard={half:30,blocked:(x,z,_a,_b,r)=>inWall(x,z,r),groundAt:()=>0,ceilingAt:()=>Infinity,
  worldRayDistance(o,d,range){if(!d.x)return Infinity;const t=(4-o.x)/d.x;return t>0&&t<range&&o.z+d.z*t>-20?t:Infinity;}};
const BODY={radius:.36,standHeight:1.72},TEAMS={p1:0,p2:0,p3:1,p4:1};
const squad=o=>{const h=new DuoHost({mode:'pvp',ids:['p1','p2','p3','p4'],teams:TEAMS,...flat,spawnPoints:POINTS,protectTicks:120,random:seeded(),onThrow(){},...squadOptions(yard,BODY),...o});
  h.startImmediately();return h;};
const put=(h,id,x,z)=>Object.assign(h.players[id],{x,z,y:0}),gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
/** p1 dies and comes back with everyone else standing where they were put. */
const back=(h,at)=>{delete h.players.p1.shield;h.damage('p1',500,'p3');for(let i=0;i<179;i++)h.step();for(const [id,[x,z]] of Object.entries(at))put(h,id,x,z);h.step();assert.ok(h.players.p1.alive);return h.players.p1;};

test('a team starts together, and the other team somewhere else',()=>{
  for(const teams of [TEAMS,{p1:0,p2:1,p3:0,p4:1}]){const {players:p}=squad({teams}),ids=Object.keys(teams);
    for(const a of ids)for(const b of ids)if(a<b)assert.ok(teams[a]===teams[b]?gap(p[a],p[b])<20.5:gap(p[a],p[b])>=15,a+b);}
});
test('a new life starts a short walk from a teammate, on their side of a wall and out of every enemy\'s sight',()=>{
  const places=new Set();let total=0;
  for(const rules of ['duel','hold'])for(let i=0;i<20;i++){
    const h=squad({rules,random:Math.random});if(h.play)h.play.at=[-25,-25];
    const p=back(h,{p2:[-8,10],p3:[20,10],p4:[20,-5]});
    assert.ok(gap(p,h.players.p2)<=32&&gap(p,h.players.p2)>=2);total+=gap(p,h.players.p2);assert.ok(p.x<4,'not through the wall');places.add(p.x+','+p.z);
    for(const id of ['p3','p4'])assert.equal(h.canSee(h.players[id],p),false);
    assert.equal(p.yaw,h.spawns.p1.yaw);assert.ok(p.shield);
  }
  assert.ok(places.size>10,'not the same place every time');assert.ok(total/40<16,'near them as a rule');
});
test('with a choice it is the teammate who is furthest from trouble',()=>{
  const ids=['p1','p2','p3','p4','p5','p6'],h=squad({ids,teams:{p1:0,p2:0,p3:1,p4:1,p5:0,p6:1}});
  const p=back(h,{p2:[-8,10],p5:[20,10],p3:[-6,16],p4:[-20,0],p6:[-20,10]});assert.ok(gap(p,h.players.p5)<=20);assert.ok(gap(p,h.players.p3)>=15);
});
test('with nobody left, or only a teammate under fire, it is the usual kind of place',()=>{
  const h=squad();h.damage('p2',0,'p3');delete h.players.p2.shield;h.damage('p2',500,'p3');h.players.p2.respawnAt=0;
  const on=p=>POINTS.some(q=>q.x===p.x&&q.z===p.z);assert.ok(on(back(h,{p3:[20,10],p4:[20,-5]})));
  const k=squad(),p=back(k,{p2:[-8,10],p3:[-9,11],p4:[-8,8]});assert.ok(gap(p,k.players.p3)>=15);assert.ok(!k.canSee(k.players.p3,p)&&!k.canSee(k.players.p4,p));
});
test('nobody comes back on the point, beside the loose case or at the enemy base',()=>{
  const zones=[[0,-25],[-20,20],[20,20]].map(([x,z])=>({x,y:0,z}));
  for(let i=0;i<30;i++){
    const h=squad({rules:'hold',random:Math.random,zones});h.play.at=[-10,10];assert.ok(gap(back(h,{p2:[-10,10],p3:[20,10],p4:[20,0]}),{x:-10,z:10})>=8);
    const c=squad({rules:'case',random:Math.random,zones});Object.assign(c.play,{base:[[20,20],[-20,20]],at:[-10,0,0]});
    const p=back(c,{p2:[-12,8],p3:[20,10],p4:[20,0]});assert.ok(gap(p,{x:-20,z:20})>=14);assert.ok(gap(p,{x:-10,z:0})>=12||gap(p,c.players.p2)>20);
  }
});
test('everyone for themselves gets a good place too, and Plant the charge never asks for one',()=>{
  const seen=[],choose=o=>{seen.push(o);return {x:1,y:0,z:2,yaw:0};};
  const f=new DuoHost({mode:'pvp',ids:['p1','p2','p3'],...flat,spawnPoints:POINTS,canSee:()=>false,choose});f.startImmediately();assert.equal(seen.length,0);f.damage('p1',500,'p2');steps(f,180);
  assert.equal(f.players.p1.x,1);assert.equal(seen[0].mates.length,0);assert.equal(seen[0].foes.length,2);assert.equal(seen[0].places,POINTS);
  const d=squad({rules:'charge',choose:(...a)=>{seen.push(a);return null;}}),n=seen.length;
  delete d.players.p1.shield;d.damage('p1',500,'p3');steps(d,400);assert.equal(d.players.p1.alive,false);d.matchTicks=1;steps(d,400);assert.equal(seen.length,n);
});
test('the place of a death is avoided by that side for ten seconds, and nobody else',()=>{
  const asked=[],h=squad({ids:['p1','p2','p3','p4'],choose:o=>{asked.push(o);return null;}});asked.length=0;
  delete h.players.p2.shield;put(h,'p2',-20,0);h.damage('p2',500,'p3');back(h,{p3:[20,10],p4:[20,0]});
  const mine=asked.at(-1).graves;assert.ok(mine.some(g=>g.x===-20&&g.z===0&&g.k>.6&&g.k<.8));
  asked.length=0;delete h.players.p3.shield;h.damage('p3',500,'p1');steps(h,180);assert.ok(asked.length);assert.ok(asked.at(-1).graves.every(g=>g.x!==-20));
  steps(h,600);assert.ok(h.graves.length<4);
  const find=chooser(yard,BODY),at={x:-15,y:0,z:0},near=graves=>{let n=0;for(let i=0;i<40;i++)n+=gap(find({mates:[at],max:12,graves}),{x:-15,z:7})<6;return n;};
  assert.ok(near([{x:-15,z:7,k:1}])<near([]));
});
test('a place an enemy could look onto a moment later loses to one behind a wall',()=>{
  // The enemy is just behind the end of the wall: a few steps, and they see most of the other side, but not close to the wall.
  const find=chooser(yard,BODY),foe={x:12,y:0,z:-16},{canSee}=squadOptions(yard,BODY),safe={x:0,y:0,z:15},risky={x:-20,y:0,z:-14};
  for(const p of [safe,risky])assert.equal(canSee(foe,p),false);
  for(let i=0;i<20;i++){const p=find({foes:[foe],places:[risky,safe],seen:p=>canSee(foe,p)});assert.deepEqual([p.x,p.z],[safe.x,safe.z]);}
});
test('two teams start at opposite ends of the map, and either team can get either end',()=>{
  const list=findSpawnPoints(yard,BODY),ends=findEnds(yard,BODY,list),seen=new Set();assert.ok(gap(...ends)>40);assert.equal(squadOptions(yard,BODY).canSee(...ends),false);
  for(let i=0;i<20;i++){const {players:p}=squad({ends,random:Math.random});
    for(const [id,o] of [['p1','p3'],['p3','p1']])assert.ok(ends.some(e=>e.x===p[id].x&&e.z===p[id].z&&!(e.x===p[o].x&&e.z===p[o].z)));
    assert.ok(gap(p.p1,p.p2)<=12&&gap(p.p3,p.p4)<=12);seen.add(p.p1.x);}
  assert.equal(seen.size,2);
  const mid={x:-20,y:0,z:20},fair=findEnds(yard,BODY,list,mid);assert.ok(Math.abs(gap(fair[0],mid)-gap(fair[1],mid))<25);
});
test('a squad comes back beside each other too, away from the computer\'s soldiers',()=>{
  const soldier={x:20,y:0,z:10},soldiers=[soldier],h=new DuoHost({mode:'coop',rules:'survival',ids:['p1','p2'],...flat,onThrow(){},...squadOptions(yard,BODY),threats:()=>soldiers});
  h.startImmediately();put(h,'p2',-15,-10);h.damage('p1',500,'ai');h.waveCleared();h.step();
  const {p1,p2}=h.players;assert.ok(p1.alive);assert.ok(gap(p1,p2)<=12);assert.equal(h.canSee(soldier,p1),false);
  h.damage('p1',500,'ai');Object.assign(soldier,{x:-15,z:-8});soldiers.push({x:20,y:0,z:0});h.waveCleared();h.step();assert.ok(h.players.p1.alive);assert.ok(h.players.p1.z===24,'the start, when there is no safe place');
});
test('the floor below someone upstairs counts, and a sealed pen does not',()=>{
  assert.ok(chooser(yard,BODY)({mates:[{x:-10,y:4,z:0,yaw:0}]}));
  const pen=(x,z,r)=>Math.max(Math.abs(x-10),Math.abs(z))>3-r&&Math.max(Math.abs(x-10),Math.abs(z))<4+r;
  assert.equal(chooser({...yard,blocked:(x,z,_a,_b,r)=>pen(x,z,r)},BODY)({mates:[{x:10,y:0,z:0,yaw:0}]}),null);
});
