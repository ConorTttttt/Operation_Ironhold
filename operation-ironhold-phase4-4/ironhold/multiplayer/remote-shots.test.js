'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {HostMatch}=require('./host-match.js'),{Pending,KEEP_TICKS,STALE_TICKS}=require('./remote-shots.js'),{pelletDirections}=require('./hit-authority.js');
const {seal,unseal}=require('../network/moq/contract.cjs'),{snapshotFits,compressedSize}=require('../network/moq/snapshot-budget.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const cmd=o=>({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...o});
function playing(hooks={},mode='pvp'){
  const snaps=[],sent=[],m=new HostMatch({mode,env:{move:(p,x,z)=>({x:p.x+x,y:p.y,z:p.z+z}),ground:()=>0},weapons:WEAPONS,worldRayDistance:()=>Infinity,hooks,
    send:(type,p)=>{sent.push({type,...p});if(type==='snapshot')snaps.push({type,role:'host',room:'r1',mode,...JSON.parse(JSON.stringify(p))});}});
  m.reset({matchId:'0f8fad5b-d9cb-469f-a165-70867728950e',matchRevision:1});m.core.startImmediately();m.connected=true;m.tick(cmd());
  return {m,snaps,sent};
}
const at=(a,b)=>{const d=[b.x-a.x,b.y-a.y,b.z-a.z],l=Math.hypot(...d);return {x:d[0]/l,y:d[1]/l,z:d[2]/l};};
const eye=p=>({x:p.x,y:p.y+1.72*.92,z:p.z}),chest=p=>({x:p.x,y:p.y+1.72*.63,z:p.z});
const size=s=>({...seal(s,'host','r1',s.mode),session_id:'a'.repeat(32)});

test('every host shot reaches the joining player once, with bullets going where the host sent them',()=>{
  const {m,snaps}=playing(),view=new Pending(),{p1}=m.core.players;const got=[];
  const aim=at({x:0,y:0,z:0},{x:-.31,y:.07,z:-1});let seq=0,fired=0;
  for(let i=0;i<120;i++){if(i%5===0)m.fire({seq:++seq,aim,weapon:'rifle'});const mag=p1.mag;m.tick(cmd());if(p1.mag<mag)fired++;}
  // Two snapshots in three are lost, in runs shorter than a shot is repeated for.
  snaps.forEach((s,i)=>{if(i%12<4)got.push(...view.add(unseal(size(s),'host','r1','pvp').snapshot.shots||[]));});
  assert.ok(fired>=20);assert.equal(got.length,fired);assert.equal(new Set(got.map(s=>s.seq)).size,fired);
  const s=got[0],len=Math.hypot(s.aim.x,s.aim.y,s.aim.z),n={x:s.aim.x/len,y:s.aim.y/len,z:s.aim.z/len};
  const [d]=pelletDirections({seq:s.seq,playerId:'p1',aim:n,spread:s.spread,pellets:1}),[real]=pelletDirections({seq:s.seq,playerId:'p1',aim,spread:s.spread,pellets:1});
  assert.ok(Math.hypot(d.x-real.x,d.y-real.y,d.z-real.z)*40<.05,'within 5 cm at 40 m');
});
test('shots stop being sent, and an idle snapshot costs nothing extra',()=>{
  const {m,snaps}=playing();assert.equal('shots' in snaps[0].snapshot,false);
  m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'rifle'});for(let i=0;i<30;i++)m.tick(cmd());
  assert.equal(snaps.filter(s=>s.snapshot.shots).length,KEEP_TICKS);
});
test('the fullest snapshot with shots still fits one packet',t=>{
  for(const [mode,ai] of [['pvp',0],['coop',10]]){
    const {m,snaps}=playing({world:()=>({ai:Array.from({length:ai},(_,i)=>({x:Math.sin(i*1.13)*28.1523,y:i%3?0:4.42,z:Math.cos(i*1.9)*25.138,yaw:i*1.7-6,hp:63.4,dead:false}))})},mode);
    const from={x:-27.123,y:5.987,z:25.456},shot=(seq,weapon,n)=>({tick:10800+seq,seq:900+seq,weapon,from,aim:at({x:0,y:0,z:0},{x:.7,y:-.3,z:.4}),spread:.071,hits:Array(n).fill(31.237)});
    for(const s of [shot(1,'shotgun',9),shot(2,'shotgun',9),shot(3,'rifle',1),shot(4,'rifle',1)])m.recentShots.p1.add(s);
    Object.assign(m.core.players.p1,{x:-27.1234567,z:25.9876543,vx:4.1234567,vz:-3.7654321});Object.assign(m.core.players.p2,{x:21.1234567,z:-25.9876543,vx:4.1234567,vz:-3.7654321});
    const plain=size(snaps[0]);m.core.tick=10805;const full={...snaps[0],snapshot:m.snapshot()};
    assert.equal(full.snapshot.shots.length,4);const p=size(full);
    assert.ok('b' in JSON.parse(p.payload),'packed');assert.deepEqual(unseal(p,'host','r1',mode),full);
    t.diagnostic(`${mode}: ${compressedSize(plain)} idle, ${compressedSize(p)} bytes at the very most`);assert.ok(snapshotFits(p));
  }
});
test('the host page is told of the joining player\'s shots and who hit it from where',()=>{
  const seen=[],hurt=[],{m,snaps}=playing({shot:s=>seen.push(s),hurt:e=>hurt.push(e)}),{p1,p2}=m.core.players,matchId=m.matchId;for(let i=0;i<20;i++)m.tick(cmd());
  m.receive({type:'shot',matchId,seq:1,weapon:'rifle',aim:at(eye(p2),chest(p1))},0);m.tick(cmd());
  assert.equal(seen.length,1);assert.equal(seen[0].weapon,'rifle');assert.ok(seen[0].hits[0]>2);assert.deepEqual(seen[0].from,hurt[0].from);
  assert.equal(hurt[0].seq,1);assert.equal(hurt[0].killed,false);
  assert.ok(!snaps.some(s=>s.snapshot.shots),'their own shot is not sent back to them');
});
test('a shot waits until its shooter is drawn firing it, and a long overdue one is dropped',()=>{
  const p=new Pending(),s=(seq,tick)=>({seq,tick});
  assert.equal(p.add([s(1,100),s(2,105)]).length,2);assert.equal(p.add([s(1,100),s(2,105)]).length,0);
  assert.deepEqual(p.due(99.5),[]);assert.deepEqual(p.due(100.2).map(x=>x.seq),[1]);
  assert.deepEqual(p.due(105+STALE_TICKS+1),[]);assert.equal(p.queue.length,0);
  p.clear();assert.equal(p.add([s(1,5)]).length,1,'numbering starts again with a new match');
});
test('forged shot descriptions are refused',()=>{
  const {snaps}=playing(),good={tick:1,seq:1,weapon:'rifle',from:{x:0,y:1,z:0},aim:{x:0,y:0,z:-1},spread:.01,hits:[0]};
  const ok=shots=>{const {validateMessage}=require('../network/game-wire.cjs');return validateMessage({...snaps[0],snapshot:{...snaps[0].snapshot,shots}},'host');};
  assert.ok(ok([good]));
  for(const bad of [{weapon:'laser'},{aim:{x:9,y:0,z:0}},{from:null},{hits:Array(40).fill(0)},{hits:[-1]},{spread:9},{seq:-1}])assert.equal(ok([{...good,...bad}]),false);
  assert.equal(ok(Array(9).fill(good)),false);assert.equal(ok('x'),false);
});
test('the connection lets through every snapshot the host sends in a second',()=>{
  for(const f of ['moq/sidecar.cjs','lan-gateway.cjs']){
    const limit=Number(fs.readFileSync(path.join(__dirname,'../network',f),'utf8').match(/snapshot:(\d+)/)[1]);
    assert.ok(limit>=60/require('./hit-authority.js').LAG_COMPENSATION.snapshotTicks*1.25,f);
  }
});

test('a shot with a lower number is new once someone else plays that place',()=>{
  const p=new Pending(),shot=(seq,tick)=>({seq,tick});assert.equal(p.add([shot(57,100),shot(58,105)]).length,2);
  assert.equal(p.add([shot(57,100),shot(58,105)]).length,0);assert.deepEqual(p.add([shot(1,500)]),[shot(1,500)]);assert.equal(p.add([shot(1,500)]).length,0);assert.equal(p.add([shot(2,505),shot(3,510)]).length,2);
});
