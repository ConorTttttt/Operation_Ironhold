/* Another player carries on the match when the host is gone. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {HostMatch}=require('./host-match.js'),{pack}=require('../network/compact-wire.cjs'),{parse}=require('../network/game-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0},json=x=>JSON.parse(JSON.stringify(x));
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,jumpPress:0,reloadPress:0,throwPress:0,...o});
const make=(ids,host,teams=null)=>{const sent=[];return {sent,m:new HostMatch({mode:'pvp',ids,host,teams,env:flat,weapons:WEAPONS,worldRayDistance:()=>Infinity,send:(type,p,to)=>sent.push({type,to,...p})})};};
/** What the player `to` last received from the host, over the wire. */
const received=(m,to)=>parse(JSON.stringify(pack({type:'snapshot',role:'host',room:'r1',mode:'pvp',snapshot:json(m.snapshot(to))})),'host','r1','pvp').snapshot;
function takeover(ids,teams){
  const a=make(ids,'p1',teams);a.m.reset({matchId:'one',matchRevision:1});
  for(const id of a.m.clients)a.m.receive({type:'hello',guns:id==='p2'?[1,0,2,3]:undefined},0,id);
  a.m.core.startImmediately();for(const id of ids)a.m.core.endProtection(id);
  for(let i=1;i<=90;i++){for(const id of a.m.clients)a.m.receive({type:'input',matchId:'one',input:cmd({seq:i,forward:1,yaw:id==='p2'?1:2,jumpPress:i>50?2:0,reloadPress:i>40?1:0})},i*16,id);a.m.tick(cmd());}
  a.m.core.damage('p3',60,'p2');a.m.core.damage('p1',500,'p2');
  const gun=a.m.core.players.p2;gun.mag-=7;a.m.shots.peers.get('local-p2').mag=gun.mag;gun.inventory[gun.weapon].mag=gun.mag;
  const s=received(a.m,'p2'),b=make(ids,'p2',teams);
  b.m.reset({matchId:'two',matchRevision:2,announce:false,resume:{snapshot:s,was:'p1',shotSeq:7}});
  return {old:a.m,s,...b,core:b.m.core};
}
test('the new host carries on with the same players, score, ammunition and clock',()=>{
  const {old,core,m,s}=takeover(['p1','p2','p3']);
  assert.equal(core.state,'playing');assert.equal(core.tick,old.core.tick);assert.equal(core.matchTicks,old.core.matchTicks);
  assert.deepEqual(core.score,{p1:0,p2:1,p3:0});assert.ok(core.away.has('p1'));
  for(const id of ['p2','p3'])for(const k of ['x','z','hp','armor','mag','reserve','weapon','lifeId','kills','deaths','guns'])
    typeof old.core.players[id][k]==='number'?assert.ok(Math.abs(core.players[id][k]-old.core.players[id][k])<.001,id+k):assert.deepEqual(core.players[id][k],old.core.players[id][k]);
  const mag=core.players.p2.mag;m.tick(cmd());assert.equal(core.players.p2.mag,mag,'no free bullets');assert.equal(core.tick,s.tick+1);
});
test('it waits for the others for a moment, then goes on without whoever is missing',()=>{
  const {m,core}=takeover(['p1','p2','p3','p4']);let t=1000;
  assert.equal(m.service(t,16),'');assert.equal(m.link.waiting,true);
  m.receive({type:'hello'},t,'p3');m.service(t+=16,16);assert.equal(m.link.waiting,true);
  m.receive({type:'hello'},t,'p4');assert.equal(m.service(t+=16,16),'resumed');assert.equal(m.link.waiting,false);
  const o=takeover(['p1','p2','p3','p4']);t=1000;o.m.receive({type:'hello'},t,'p3');let waited=0;
  while(o.m.link.waiting&&waited<5000){waited+=50;t+=50;o.m.receive({type:'pong',nonce:1},t,'p3');o.m.service(t,50);}
  assert.ok(waited>=1400&&waited<=1600,'waited '+waited);
  for(let i=0;i<80;i++){t+=50;o.m.receive({type:'ping',nonce:1},t,'p3');o.m.service(t,50);}
  assert.ok(o.core.away.has('p4')&&!o.core.away.has('p3'));assert.equal(o.core.state,'playing');
});
test('jumps and reloads from before the change are not played again, and new ones are',()=>{
  const {m,core}=takeover(['p1','p2','p3']);m.receive({type:'hello'},1000,'p3');m.service(1000,16);
  for(let i=0;i<60;i++)m.tick(cmd()); // back on the ground
  m.receive({type:'input',matchId:'two',input:cmd({seq:500,jumpPress:2,reloadPress:1})},1000,'p3');
  m.tick(cmd());assert.equal(core.players.p3.grounded,true);assert.equal(core.players.p3.reloadUntil,0);assert.equal(core.lastConsumedSeq.p3,500);
  m.receive({type:'input',matchId:'two',input:cmd({seq:501,jumpPress:3,reloadPress:1})},1016,'p3');
  m.tick(cmd());assert.equal(core.players.p3.grounded,false);
});
test('both the new host and the others can still hit each other',()=>{
  const {m,core}=takeover(['p1','p2','p3']);m.receive({type:'hello'},1000,'p3');m.service(1000,16);
  Object.assign(core.players.p2,{x:0,z:0,y:0});Object.assign(core.players.p3,{x:0,z:-10,y:0,hp:100});
  for(let i=0;i<20;i++)m.tick(cmd());
  const aim=(a,b)=>{const d=[b.x-a.x,(b.y+1.1)-(a.y+a.height*.92),b.z-a.z],l=Math.hypot(...d);return {x:d[0]/l,y:d[1]/l,z:d[2]/l};},gun=id=>WEAPONS.find(w=>w.magSize&&w.id===m.shots.peers.get('local-'+id).weaponId).id;
  m.fire({seq:8,aim:aim(core.players.p2,core.players.p3),weapon:gun('p2')});for(let i=0;i<4;i++)m.tick(cmd());
  assert.ok(core.players.p3.hp<100,'the host missed');const hp=core.players.p2.hp+core.players.p2.armor;
  m.receive({type:'shot',matchId:'two',seq:9,aim:aim(core.players.p3,core.players.p2),weapon:gun('p3')},1100,'p3');for(let i=0;i<4;i++)m.tick(cmd());
  assert.ok(core.players.p2.hp+core.players.p2.armor<hp,'the other player missed');
});
test('the old host comes back as an ordinary player with a new life and the old score',()=>{
  const {m,core,sent}=takeover(['p1','p2','p3']);let t=1000;m.receive({type:'hello'},t,'p3');
  for(let i=0;i<60;i++){t+=16;m.receive({type:'ping',nonce:1},t,'p3');m.service(t,16);m.tick(cmd());}
  assert.ok(core.away.has('p1'));
  m.receive({type:'hello'},t,'p1');for(let i=0;i<10;i++){t+=16;for(const id of ['p1','p3'])m.receive({type:'ping',nonce:1},t,id);m.service(t,16);m.tick(cmd());}
  assert.ok(!core.away.has('p1')&&core.players.p1.alive);assert.equal(core.players.p1.deaths,1);
  assert.ok(sent.some(x=>x.type==='snapshot'&&x.to==='p1'&&x.snapshot.players.p1.alive));
});
test('a new host whose clock has only just started still counts the old host as gone',()=>{
  const {m,core}=takeover(['p1','p2','p3']);m.service(5,5);m.receive({type:'hello'},20,'p3');
  assert.equal(m.service(21,16),'resumed');assert.ok(core.away.has('p1'));
});
test('teams keep their sides and shared score',()=>{
  const {core}=takeover(['p1','p2','p3','p4'],{p1:0,p2:1,p3:0,p4:1});
  assert.equal(core.sideScore('p4'),1);assert.equal(core.areEnemies('p2','p4'),false);assert.equal(core.areEnemies('p2','p3'),true);
});
test('a host who can hear fewer than half of the field stops, and goes on when they are back',()=>{
  const {m}=make(['p1','p2','p3'],'p1');m.reset({matchId:'one',matchRevision:1});let t=0;
  for(const id of m.clients)m.receive({type:'hello'},t,id);m.core.startImmediately();
  const run=(ms,who)=>{const got=[];for(let i=0;i<ms;i+=16){t+=16;for(const id of who)m.receive({type:'ping',nonce:1},t,id);const c=m.service(t,16);if(c)got.push(c);if(!m.link.waiting)m.tick(cmd());}return got;};
  run(500,['p2','p3']);run(5000,[]);const {tick}=m.core;
  assert.equal(m.link.waiting,true);assert.equal(m.core.away.size,0);run(1000,[]);assert.equal(m.core.tick,tick);
  assert.deepEqual(run(200,['p2']),['resumed']);assert.equal(m.link.waiting,false);
  assert.deepEqual(run(21000,[]),['lost']);
});
