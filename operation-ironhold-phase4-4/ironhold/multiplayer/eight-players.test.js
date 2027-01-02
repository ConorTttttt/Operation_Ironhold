/* Five to eight players: what each is sent, how the page puts it together again, and Plant the charge in teams of four. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{Whole,brief}=require('./net-snapshot.js'),Modes=require('./modes.js'),Arsenal=require('./arsenal.js');
const {pack,unpack}=require('../network/compact-wire.cjs'),{seal,unseal}=require('../network/moq/contract.cjs'),{fitSnapshot,snapshotFits,compressedSize}=require('../network/moq/snapshot-budget.cjs');
const WEAPONS=new Function('return '+fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const IDS=Array.from({length:8},(_,i)=>'p'+(i+1)),teams=Object.fromEntries(IDS.map((id,i)=>[id,i<4?0:1])),ID='0f8fad5b-d9cb-469f-a165-70867728950e';
const flat={half:60,move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0},json=x=>JSON.parse(JSON.stringify(x));
const zones=[[0,0],[-20,-20],[20,20],[20,-20],[-20,20]].map(([x,z])=>({x,y:0,z})),spawnPoints=[];
for(let x=-24;x<=24;x+=12)for(let z=-24;z<=24;z+=12)spawnPoints.push({x:x+1,y:0,z:z+1,yaw:0});
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const wire=snapshot=>json({type:'snapshot',role:'host',room:'yard-match-1234abcd',mode:'pvp',snapshot}),wrap=m=>({...seal(m,'host',m.room,'pvp'),session_id:'0123456789abcdef01234567'});
function playing(o={}){
  const m=new HostMatch({mode:'pvp',rules:'charge',ids:IDS,teams,env:{...flat,zones,spawnPoints},weapons:WEAPONS,worldRayDistance:()=>Infinity,send(){},...o});
  m.reset({matchId:ID,matchRevision:1});for(const id of m.clients)m.receive({type:'hello'},0,id);m.core.startImmediately();
  for(let i=0;i<20;i++)m.tick(cmd());return {m,core:m.core};
}
const biggest=n=>{for(let c=5000;c;c--)if(Arsenal.validFit(n,c))return c;return 0;};
/** Everyone has guns of their own choice and is in the thick of it. */
function busy({m,core},worst=false){
  core.tick=40800;core.lastConsumedSeq.p2=40790;const v=(i,k)=>Math.sin(i*12.9898+k*78.233)*43758.5453%1;
  IDS.forEach((id,i)=>{
    Object.assign(core.players[id],{x:v(i,1)*25,y:Math.abs(v(i,2))*4,z:v(i,3)*25,vx:v(i,4)*7,vy:v(i,5)*3,vz:v(i,6)*7,yaw:v(i,7)*3,pitch:v(i,8)*.5,hp:1+Math.abs(v(i,9))*90,armor:Math.abs(v(i,10))*50,
      lifeId:9,kills:12,deaths:9,wind:1234,mag:17,reserve:150,gear:1,grenades:1,medkits:1,guns:[4,5,7,8],kit:[4,5,7,8].map(biggest),skins:[1,1,1,1],reloadUntil:i%2?40900:0,switchUntil:40700+i,inventory:[1,2,3,4].map(n=>({mag:n,reserve:130+n})),
      ...(worst&&{healT:50,own:{guns:[0,1,2,3],kit:[0,0,0,0],skins:[1,1,1,1]}})});
    for(let n=0;n<3;n++){const a=[v(i,n+11),v(i,n+12),v(i,n+13)],l=Math.hypot(...a);
      m.recentShots[id].add({by:id,tick:40800-n,seq:900+n,weapon:worst?'shotgun':'rifle',spread:.071,from:{x:v(i,n+14)*25,y:1.5,z:v(i,n+15)*25},aim:{x:a[0]/l,y:a[1]/l,z:a[2]/l},hits:Array.from({length:worst?9:1},(_,h)=>Math.abs(v(i,n+h+16))*40)});}
  });
  const cm=x=>Math.round(x*2500)/100;
  core.drops=Array.from({length:8},(_,i)=>({id:40+i,ammo:true,gun:5,kit:biggest(5),skin:1,mag:17,reserve:130,until:41500+i,x:cm(v(i,20)),y:0,z:cm(v(i,21))}));
  if(worst)for(let i=0;i<12;i++)m.items.items.push({id:90+i,kind:i%2,off:i%3===0,at:40700+i*7,x:cm(v(i,22)),y:1,z:cm(v(i,23))});
  Object.assign(core.play,{r:7,won:[3,3],ph:'set',bomb:[12.34,0,-18.22],on:1,do:['p6',211],out:['p2','p7','p8'],last:[1,'safe']});
  // Half a map broken, about 13 bytes. On top of the fullest one it can cost that one its last repeated shot too.
  if(!worst)m.broken.text='a7'.repeat(16);
  m.looks={};
}

test('with eight a snapshot arrives unchanged, and a busy one fits a packet with all its shots',t=>{
  const g=playing();busy(g);const msg=wire(g.m.snapshot('p2')),p=wrap(msg);
  assert.equal(typeof pack(msg).b,'string');assert.deepStrictEqual(unseal(json(p),'host',msg.room,'pvp'),msg);
  assert.equal(msg.snapshot.shots.length,8);assert.equal(msg.snapshot.drops.length,8);t.diagnostic(compressedSize(p)+' bytes');assert.ok(snapshotFits(p));
});
test('the fullest one imaginable loses its oldest shots, and nothing else',()=>{
  const g=playing();busy(g,true);const msg=wire(g.m.snapshot('p2')),p=fitSnapshot(msg,wrap);assert.ok(p);
  const got=unseal(json(p),'host',msg.room,'pvp').snapshot,{shots,...rest}=msg.snapshot;
  assert.ok(got.shots.length<8&&got.shots.length>0,got.shots?.length+' shots');assert.deepStrictEqual(got.shots,shots.slice(-got.shots.length));
  delete got.shots;assert.deepStrictEqual(got,rest);
});
test('the page is never without anything it knew, and hears of everyone within a few snapshots',()=>{
  const {m,core}=playing(),page=new Whole();let first=0,s;
  const next=()=>{m.tick(cmd());return page.add(unpack(pack(wire(m.snapshot('p3')))).snapshot);};
  while(!(s=next()))assert.ok(++first<8);
  const same=(got,id)=>{for(const k of ['guns','kit','skins','inventory','deaths','gear','reserve'])assert.deepEqual(got.players[id][k],json(core.players[id])[k],id+' '+k);};
  for(const id of IDS)same(s,id);
  // A new gun shows in the very next snapshot, whoever's turn it is, and so does going back to the standard ones.
  for(const id of ['p1','p6','p8']){core.players[id].guns=[0,5,2,3];same(next(),id);delete core.players[id].guns;same(next(),id);}
  // The rest comes round in turn, and a new match starts from nothing.
  core.players.p7.inventory[3].reserve=3;for(let i=0;i<7;i++)s=next();assert.equal(s.players.p7.inventory[3].reserve,3);
  // Deaths don't wait: the last snapshot of a match is the one the results are read from.
  for(const id of IDS)core.players[id].deaths=5;s=next();assert.ok(IDS.every(id=>s.players[id].deaths===5));
  const short=json(brief({matchRevision:2,players:core.players},()=>false));assert.equal(page.add(short),null);
});
test('a new host can carry on from what the page put together',()=>{
  const {m,core}=playing(),page=new Whole();core.damage('p2',500,'p5');let s;for(let i=0;i<20;i++){m.tick(cmd());s=page.add(json(m.snapshot('p3')))||s;}
  const d=new DuoHost({mode:'pvp',rules:'charge',ids:IDS,teams,host:'p3',zones,spawnPoints,onThrow(){},...flat});d.restore(s);
  for(const id of IDS){assert.deepEqual(d.players[id].inventory,core.players[id].inventory);assert.equal(d.players[id].alive,core.players[id].alive);}
  assert.deepEqual(d.play,core.play);for(let i=0;i<60;i++)d.step();assert.equal(d.state,'playing');
});
test('charge: teams of four start together, each player in a place of their own, and a round needs all four down',()=>{
  const {core}=playing();
  for(let round=1;round<=4;round++){
    const at=t=>IDS.filter(id=>teams[id]===t).map(id=>core.players[id]),atk=core.play.atk,apart=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    assert.ok(IDS.every(id=>core.players[id].alive));
    for(const list of [at(0),at(1)])list.forEach((a,i)=>list.slice(i+1).forEach(b=>assert.ok(apart(a,b)>2,'two in one place')));
    for(const a of at(atk))for(const b of at(1-atk))assert.ok(apart(a,b)>6,'starts among the enemy');
    const down=IDS.filter(id=>teams[id]!==atk);for(const id of IDS)delete core.players[id].shield;
    for(const id of down.slice(0,3))core.damage(id,500,IDS.find(o=>teams[o]===atk));core.step();assert.equal(core.play.ph,'fight');
    core.damage(down[3],500,IDS.find(o=>teams[o]===atk));core.step();assert.equal(core.play.ph,'rest');
    core.matchTicks=1;core.step();assert.equal(core.play.r,round+1);
  }
});
test('charge: the teams start out of sight of each other, and the same on a new host',()=>{
  // A wall from end to end, with a strip of the field behind it.
  const canSee=(a,b)=>(a.z>16)===(b.z>16),{core}=playing({canSee}),start=Modes.logic('charge').places;
  const [attack,defend]=core.play.atk===0?['p1','p8']:['p8','p1'];
  for(const a of start(core,attack))for(const d of start(core,defend))assert.equal(canSee(a,d),false,`${a.x},${a.z} sees ${d.x},${d.z}`);
  const next=playing({canSee}).core;next.play=json(core.play);
  for(const id of ['p1','p8'])assert.deepEqual(json(start(next,id)),json(start(core,id)));
});
test('only Plant the charge takes more than four',()=>{
  for(const m of Modes.LIST)assert.equal(Modes.mostOf(m),m.id==='charge'?8:m.sides==='pair'?2:4,m.id);
  assert.ok(Modes.LIST.every(m=>Modes.mostOf(m)<=Modes.LIMIT));
});

/* The lobby: who is ready, and who the match waits for. */
function gathering(n,o={}){
  const ids=IDS.slice(0,n),m=new HostMatch({mode:'pvp',rules:'duel',ids,env:{...flat,zones,spawnPoints},weapons:WEAPONS,worldRayDistance:()=>Infinity,send(){},...o});
  m.reset({matchId:ID,matchRevision:1});const say=(id,type,now=0)=>m.receive({type,...(type==='ready'&&{matchId:ID,revision:1})},now,id);
  return {m,say,run:(k=3)=>{for(let i=0;i<k;i++)m.tick(cmd());}};
}
test('everyone is told who is ready and who is there, in the lobby only, and it survives packing',()=>{
  for(const n of [2,3,8]){
    const {m,say,run}=gathering(n);
    assert.deepEqual(m.roll(),{ready:[],here:['p1']});
    say('p2','hello');m.setReady();run();
    const s=m.snapshot('p2');assert.deepEqual([s.ready,s.here],[['p1'],['p1','p2']]);
    const msg=wire(s),p=wrap(msg);assert.equal(typeof pack(msg).b,'string');assert.deepStrictEqual(unseal(json(p),'host',msg.room,'pvp'),msg);assert.ok(snapshotFits(p));
    m.service(6000,20);assert.deepEqual(m.roll().here,['p1'],'silent for six seconds');
    for(const id of m.clients)say(id,'ready',6000);assert.equal(m.core.state,'countdown');assert.deepEqual(m.snapshot('p2').ready,IDS.slice(0,n));
    run(125);assert.equal(m.core.state,'playing');assert.equal('ready' in m.snapshot('p2'),false);assert.equal('here' in m.snapshot('p2'),false);
  }
});
test('bots are always ready',()=>{
  const {m,say}=gathering(8,{rules:'charge',teams,bots:['p4','p5','p6','p7','p8']});
  for(const id of m.bots)m.receive({type:'ready',matchId:ID,revision:1},0,id,true);
  say('p2','ready');assert.deepEqual(m.roll(),{ready:['p2','p4','p5','p6','p7','p8'],here:['p1','p2','p4','p5','p6','p7','p8']});
});
test('nobody waits in the lobby for someone who left, unless nobody else is there',()=>{
  const {m,say,run}=gathering(3);say('p2','hello');say('p3','hello');m.setReady();
  m.leave('p3');assert.deepEqual(m.roll(),{ready:['p1'],here:['p1','p2']});assert.equal(m.core.state,'lobby');
  say('p2','ready');run(125);assert.equal(m.core.state,'playing');
  for(let t=20;t<400;t+=20){say('p2','ping',t);m.service(t,20);}assert.deepEqual([...m.core.away],['p3']);
  m.reset({matchId:ID,matchRevision:2});m.setReady();say('p2','ready');assert.equal(m.core.state,'countdown','nor in a rematch');
  const g=gathering(3);g.m.setReady();g.m.leave('p2');g.m.leave('p3');assert.equal(g.m.core.state,'lobby');
  const two=gathering(2);two.m.setReady();two.m.leave('p2');assert.equal(two.m.core.state,'lobby');
});
