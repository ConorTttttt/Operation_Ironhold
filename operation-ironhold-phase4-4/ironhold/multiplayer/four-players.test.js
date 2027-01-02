/* Three and four players: teams, who hits whom, dropouts, and what each player is sent. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const {pack}=require('../network/compact-wire.cjs'),{parse}=require('../network/game-wire.cjs'),{seal,unseal}=require('../network/moq/contract.cjs');
const {compressedSize,snapshotFits}=require('../network/moq/snapshot-budget.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0};
const FOUR=['p1','p2','p3','p4'],PAIRS={p1:0,p2:1,p3:0,p4:1},ID='0f8fad5b-d9cb-469f-a165-70867728950e';
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
const eye=p=>({x:p.x,y:p.y+1.72*.92,z:p.z}),chest=p=>({x:p.x,y:p.y+1.72*.63,z:p.z});
const at=(a,b)=>{const d=[b.x-a.x,b.y-a.y,b.z-a.z],l=Math.hypot(...d);return {x:d[0]/l,y:d[1]/l,z:d[2]/l};};
const wire=(type,x)=>({type,role:'host',room:'r1',mode:'pvp',...x}),json=x=>JSON.parse(JSON.stringify(x));
function match({ids=FOUR,teams=PAIRS,mode='pvp',hooks={},env={}}={}){
  const sent=[],m=new HostMatch({mode,ids,teams,env:{...flat,...env},weapons:WEAPONS,worldRayDistance:()=>Infinity,hooks,send:(type,p,to)=>sent.push({type,to,...p})});
  m.reset({matchId:ID,matchRevision:1});return {m,sent,core:m.core};
}
function playing(options){
  const g=match(options);for(const id of g.m.clients)g.m.receive({type:'hello'},0,id);
  g.core.startImmediately();
  // A square with 10 m sides, so nobody stands in anybody's way.
  [[0,0],[10,0],[0,10],[10,10]].forEach(([x,z],i)=>{const p=g.core.players['p'+(i+1)];if(p)Object.assign(p,{x,z});});
  for(let i=0;i<20;i++)g.m.tick(cmd()); // shots look back a few ticks
  g.sent.length=0;return g;
}
const shoot=(g,from,to,seq)=>{const {players}=g.core,s={seq,weapon:'rifle',aim:at(eye(players[from]),chest(players[to]))};
  if(from==='p1')g.m.fire(s);else g.m.receive({type:'shot',matchId:ID,...s},0,from);g.m.tick(cmd());};

test('the match waits until everyone is ready, and tells each player who they are',()=>{
  const {m,sent,core}=match();
  assert.deepEqual(sent.filter(s=>s.type==='ack').map(s=>[s.to,s.you]),[['p2','p2'],['p3','p3'],['p4','p4']]);
  m.setReady();for(const id of ['p2','p3'])m.receive({type:'ready',matchId:ID,revision:1},0,id);
  assert.equal(core.state,'lobby');
  m.receive({type:'ready',matchId:ID,revision:1},0,'p4');assert.equal(core.state,'countdown');
});
test('a player only ever moves themselves, and strangers are ignored',()=>{
  const g=playing(),{m,core}=g,before=json(core.players);
  for(let s=1;s<=30;s++){m.receive({type:'input',matchId:ID,input:cmd({seq:s,forward:1})},0,'p3');m.receive({type:'input',matchId:ID,input:cmd({seq:s,forward:1})},0,'p9');m.tick(cmd());}
  assert.ok(core.players.p3.z<before.p3.z-1);
  for(const id of ['p1','p2','p4'])assert.equal(core.players[id].z,before[id].z);
});
test('a team shares its score, and cannot hurt itself',()=>{
  const g=playing(),{core}=g;
  shoot(g,'p1','p3',1);assert.equal(core.players.p3.hp,100);
  assert.equal(core.damage('p3',50,'p1'),false);
  shoot(g,'p3','p2',1);assert.ok(core.players.p2.hp<100);
  core.damage('p2',500,'p3');core.damage('p4',500,'p1');
  assert.deepEqual(core.score,{p1:1,p2:0,p3:1,p4:0});assert.equal(core.sideScore('p1'),2);assert.equal(core.sideScore('p4'),0);
  assert.equal(core.scoreLimit,20);core.score.p3=19;core.step();assert.equal(core.reason,'score-limit');
  assert.equal(g.m.snapshot('p2').win,true);
});
test('in a free-for-all everyone is an enemy and plays for themselves',()=>{
  const g=playing({ids:FOUR.slice(0,3),teams:null}),{core}=g;
  shoot(g,'p2','p3',1);assert.ok(core.players.p3.hp<100);
  shoot(g,'p3','p1',1);assert.ok(core.players.p1.hp<100);
  core.score.p2=9;core.score.p3=9;core.step();assert.equal(core.state,'playing');
  core.score.p2=10;core.step();assert.equal(core.state,'finished');assert.equal(g.m.snapshot('p2').win,false);
});
test('a hit is told to the two players in it, and a kill to everyone',()=>{
  const hurt=[],g=playing({hooks:{hurt:h=>hurt.push(h)}}),hits=()=>g.sent.filter(s=>s.type==='hit-confirmed').map(s=>s.to);
  shoot(g,'p2','p3',1);assert.deepEqual(hits(),['p2','p3']);
  g.sent.length=0;g.core.players.p1.hp=1;g.core.players.p1.armor=0;
  shoot(g,'p4','p1',1);assert.deepEqual(hits(),['p2','p3','p4']);
  assert.equal(hurt[0].by,'p4');assert.equal(hurt[0].killed,true);
});
test('each player is sent their own motion exactly, their own answer, and only others\' shots',()=>{
  const g=playing(),{m,core}=g;
  for(const id of FOUR)core.players[id].x+=1/3;
  m.receive({type:'input',matchId:ID,input:cmd({seq:7})},0,'p3');shoot(g,'p2','p3',1);shoot(g,'p3','p4',1);
  for(const id of ['p2','p3','p4']){
    const s=g.sent.filter(x=>x.type==='snapshot'&&x.to===id).at(-1).snapshot;
    for(const o of FOUR)assert.equal(s.players[o].x===core.players[o].x,o===id,`${o} for ${id}`);
    assert.equal(s.ackSeq,id==='p3'?7:-1);
    assert.deepEqual(s.shots.map(x=>x.by),['p2','p3'].filter(o=>o!==id));
  }
});
test('each player\'s shots are judged by their own delay',()=>{
  const g=playing(),{m}=g;
  for(const [id,delay] of [['p2',20],['p3',120]]){
    const peer=m.peers[id];peer.lastPing=1000;peer.pingSeq=5;m.receive({type:'pong',nonce:5},1000+delay,id);assert.equal(peer.rtt,delay);}
  assert.equal(m.peers.p4.rtt,0);assert.equal(m.rtt,120);
});
test('a player who drops out stands still, leaves the field, and comes back to a new life',()=>{
  const g=playing(),{m,core}=g;let now=0;
  const run=(ms,quiet=[])=>{const out=[];for(const end=now+ms;now<end;){now+=20;
    for(const id of m.clients)if(!quiet.includes(id))m.receive({type:'ping',nonce:1},now,id);
    out.push(m.service(now,20));assert.equal(m.link.waiting,false);m.tick(cmd());}return out.filter(Boolean);};
  run(1000);assert.deepEqual(run(2500,['p4']),[]);assert.equal(core.players.p4.alive,true,'can still be shot at first');
  run(2500,['p4']);assert.equal(core.players.p4.alive,false);assert.deepEqual(m.snapshot('p2').away,['p4']);
  assert.equal(core.players.p4.deaths,0);assert.equal(core.state,'playing');
  const life=core.players.p4.lifeId;run(400,['p4']);assert.equal(core.players.p4.alive,false,'no respawn while away');
  run(100);assert.equal(core.players.p4.alive,true);assert.equal(core.players.p4.lifeId,life+1);assert.equal('away' in m.snapshot('p2'),false);
  // Even after the wait has run out, as long as there is still an enemy to play.
  run(25000,['p4']);assert.equal(core.state,'playing');run(100);assert.equal(core.players.p4.alive,true);
  assert.deepEqual(run(25000,['p2','p4']),['lost']);assert.equal(core.reason,'peer-disconnected');
});
test('players start and return away from every enemy, and not on top of a friend',()=>{
  const spawnPoints=[-25,-12,0,12,25].flatMap(x=>[-25,-12,0,12,25].map(z=>({x,y:0,z,yaw:0})));
  for(const teams of [PAIRS,null])for(let i=0;i<60;i++){
    const h=new DuoHost({mode:'pvp',ids:FOUR,teams,...flat,spawnPoints});h.startImmediately();
    const check=()=>{for(const a of FOUR)for(const b of FOUR)if(a<b){const d=Math.hypot(h.players[a].x-h.players[b].x,h.players[a].z-h.players[b].z);
      assert.ok(d>=(h.areEnemies(a,b)?10:2),`${a} ${b} ${d}`);}};
    check();h.damage('p3',500,'p2');for(let t=0;t<181;t++)h.step();assert.equal(h.players.p3.alive,true);check();
  }
});
test('co-op with four ends only when all are down, and still pauses for a dropout',()=>{
  const g=playing({mode:'coop',teams:null}),{core,m}=g;
  for(const id of ['p1','p2','p3'])core.damage(id,500);core.step();assert.equal(core.state,'playing');
  for(const id of ['p2','p4'])m.receive({type:'ping',nonce:1},1000,id);
  m.service(1010,20);assert.equal(m.link.waiting,true);m.receive({type:'ping',nonce:1},1020,'p3');assert.equal(m.service(1030,20),'resumed');
  core.damage('p4',500);core.step();assert.equal(core.reason,'squad-eliminated');
});
test('players and teams that make no sense are refused',()=>{
  const make=o=>()=>new DuoHost({mode:'pvp',...flat,...o});
  for(const ids of [['p1'],['p1','p3'],['p2','p1'],Array.from({length:9},(_,i)=>'p'+(i+1)),'p1'])assert.throws(make({ids}),/invalid players/);
  assert.throws(make({ids:FOUR,teams:{p1:0,p2:1}}),/invalid players/);assert.throws(make({ids:FOUR,teams:{p1:0,p2:0,p3:0,p4:0}}),/invalid players/);
  assert.throws(make({mode:'coop',teams:{p1:0,p2:1}}),/invalid players/);make({ids:FOUR,teams:PAIRS})();
});
test('a snapshot of three or four is packed, arrives unchanged and fits one packet at its fullest',t=>{
  for(const [ids,teams] of [[FOUR,PAIRS],[FOUR,null],[FOUR.slice(0,3),null]]){
    const {m,core}=playing({ids,teams});core.setAway('p3');m.tick(cmd());
    const msg=json(wire('snapshot',{snapshot:m.snapshot('p2')}));
    assert.equal(typeof pack(msg).b,'string');assert.deepStrictEqual(unseal(json(seal(msg,'host','r1','pvp')),'host','r1','pvp'),msg);
  }
  const {m,core}=playing();core.tick=10800;core.lastConsumedSeq.p2=10790;let n=1;
  for(const id of FOUR){const k=n++;
    Object.assign(core.players[id],{x:-27.1234567+k,y:4.4212345,z:25.9876543-k,vx:4.1234567,vz:-3.7654321,yaw:2.7181+k,pitch:-.3127,hp:63.417+k,armor:12.713,lifeId:11,kills:9,deaths:11,reloadUntil:10900,respawnAt:10700,shield:{until:10850,yaw:-1.234},guns:[4,5,7,8],gear:1,healT:120});
    for(let i=0;i<3;i++)m.items.items.push({id:90+n*3+i,kind:i%2,off:i<2,at:10700+i*7,x:-27.41+k*3.3,y:.06+i*1.71,z:22.17-i*4.9});
    for(let i=0;i<4;i++)m.recentShots[id].add({by:id,tick:10800-i,seq:900+i,weapon:'shotgun',spread:.071,from:{x:-27.123+k,y:5.987,z:25.456-i},aim:at({x:0,y:0,z:0},{x:.7*k,y:-.3,z:.4+i}),hits:Array.from({length:9},(_,h)=>31.237+h*k*.113)});}
  const full=json(wire('snapshot',{snapshot:m.snapshot('p2')})),p={...seal(full,'host','r1','pvp'),session_id:'0123456789abcdef01234567'};
  assert.deepStrictEqual(unseal(json(p),'host','r1','pvp'),full);
  t.diagnostic(`${compressedSize(p)} bytes at the very most, with ${full.snapshot.shots.length} shots`);assert.ok(snapshotFits(p));
});
test('damaged or made-up group snapshots are refused',()=>{
  const {m}=playing(),good=json(wire('snapshot',{snapshot:m.snapshot('p2')})),ok=x=>!!parse(JSON.stringify({...good,snapshot:{...good.snapshot,...x}}),'host','r1','pvp');
  assert.ok(ok({}));const {p1,p2,p3,p4}=good.snapshot.players;
  assert.ok(!ok({players:{p1,p2,p4}}));assert.ok(!ok({players:{p1,p2,p3,p4,p5:p4}}));assert.ok(!ok({players:{p1,p2,p3,p4:null}}));
  assert.ok(!ok({teams:{p1:0,p2:1}}));assert.ok(!ok({teams:{p1:0,p2:1,p3:0,p4:2}}));assert.ok(!ok({away:['p7']}));assert.ok(!ok({score:{p1:1,p2:1}}));
  const raw=Buffer.from(pack(good).b,'base64');
  for(let i=0;i<raw.length*8;i++){const b=Buffer.from(raw);b[i>>3]^=1<<(i&7);
    assert.doesNotThrow(()=>parse(JSON.stringify({...pack(good),b:b.toString('base64')}),'host','r1','pvp'));}
  assert.ok(parse(JSON.stringify(wire('hit-confirmed',{seq:1,shooter:'p4',target:'p3',part:'head',killed:true})),'host','r1','pvp'));
  for(const [broke,ok] of [[true,true],['yes',false]])assert.equal(!!parse(JSON.stringify(wire('hit-confirmed',{seq:1,shooter:'p4',target:'p3',part:'head',killed:false,broke})),'host','r1','pvp'),ok);
  assert.equal(parse(JSON.stringify(wire('hit-confirmed',{seq:1,shooter:'p9',target:'p3',part:'head',killed:true})),'host','r1','pvp'),null);
});
test('a side is ahead only when no enemy matches it, and gun game plays on until one is',()=>{
  const {core}=playing({teams:null});assert.deepEqual(core.leaders(),[]);
  core.score.p3=2;core.score.p4=2;assert.deepEqual(core.leaders(),[]);core.score.p4=3;assert.deepEqual(core.leaders(),['p4']);
  const t=playing().core;t.score.p2=2;t.score.p1=1;t.score.p3=1;assert.deepEqual(t.leaders(),[]);t.score.p3=2;assert.deepEqual(t.leaders(),['p1','p3']);
  const g=new DuoHost({mode:'pvp',rules:'gungame',ids:FOUR,...flat});g.startImmediately();
  Object.assign(g.score,{p1:3,p2:3});g.matchTicks=1;g.step();assert.equal(g.overtime,true);assert.equal(g.state,'playing');
  g.score.p2=4;g.step();assert.equal(g.reason,'next-kill');
});
test('the host hears of a kill between two joining players',()=>{
  const news=[],g=playing({teams:null,hooks:{news:n=>news.push(n)}});
  g.core.players.p3.hp=1;g.core.players.p3.armor=0;shoot(g,'p2','p3',1);assert.equal(news.length,1);
  assert.equal(news[0].shooter,'p2');assert.equal(news[0].target,'p3');assert.equal(news[0].gun,'rifle'); // for the picture in the list of kills
});
