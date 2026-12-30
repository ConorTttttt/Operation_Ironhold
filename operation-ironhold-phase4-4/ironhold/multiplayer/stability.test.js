const test=require('node:test'),assert=require('node:assert/strict');
const {RemoteTimeline,SampleWindow,notice,correction,replayUnacknowledged}=require('./stability');
test('interpolates positions between snapshots at buffered render time',()=>{
 const b=new RemoteTimeline({delayMs:100});
 assert.equal(b.push({x:0,y:0,z:0,yaw:0,alive:true,lifeId:1},1000,100),true);
 b.push({x:10,y:4,z:0,yaw:0,alive:true,lifeId:1},1100,106);
 assert.equal(b.sample(1150).x,5);assert.equal(b.sample(2000).x,10);
});
test('never interpolates separate lives or alive-to-dead transitions',()=>{
 const b=new RemoteTimeline({delayMs:100});
 b.push({x:0,y:0,z:0,yaw:0,lifeId:1,alive:true},1000,1);
 b.push({x:99,y:0,z:0,yaw:0,lifeId:2,alive:true},1100,2);
 assert.equal(b.length,1);assert.equal(b.sample(1150).x,99);
 b.push({x:99,y:0,z:0,yaw:0,lifeId:2,alive:false},1200,3);
 assert.equal(b.length,1);
});
test('angular interpolation uses shortest arc',()=>{
 const b=new RemoteTimeline({delayMs:0});b.push({x:0,y:0,z:0,yaw:3.1},100,1);
 b.push({x:0,y:0,z:0,yaw:-3.1},200,2);
 assert.ok(Math.abs(Math.abs(b.sample(150).yaw)-Math.PI)<.1);
});
test('stale ticks, invalid poses and nonfinite times are rejected',()=>{
 const b=new RemoteTimeline();const p={x:0,y:0,z:0,yaw:0};
 assert.equal(b.push(p,100,2),true);
 assert.equal(b.push(p,200,2),false);
 assert.equal(b.push({...p,x:NaN},300,3),false);
 assert.equal(b.push(p,Infinity,3),false);assert.equal(b.length,1);
});
test('bounded jitter buffer drops oldest without extrapolating',()=>{
 const b=new RemoteTimeline({maxFrames:3,delayMs:0});
 for(let i=0;i<6;i++)b.push({x:i,y:0,z:0,yaw:0},1000+i*50,i);
 assert.equal(b.length,3);assert.equal(b.sample(2000).x,5);
});
test('player death notices distinguish pause-independent death, respawn and finished',()=>{
 assert.equal(notice({alive:false,state:'playing'}).code,'eliminated');
 assert.equal(notice({mode:'pvp',alive:false,respawnAt:240,tick:120}).detail,'Respawning in 2s');
 assert.equal(notice({state:'finished',reason:'squad-eliminated'}).title,'SQUAD ELIMINATED');
 assert.equal(notice({state:'playing',alive:true}).code,'hidden');
});
test('connection interruption takes precedence over stale local life state',()=>{
 assert.equal(notice({state:'playing',alive:false,hadSnapshot:true,connected:false}).code,'disconnected');
 assert.equal(notice({state:'playing',alive:false,hadSnapshot:true,snapshotAgeMs:5000}).code,'disconnected');
});
test('samples compute percentiles and reject invalid numbers',()=>{
 const w=new SampleWindow(4);[1,2,3,4,5,NaN].forEach(n=>w.add(n));
 assert.equal(w.count,4);assert.equal(w.percentile(.95),5);assert.equal(w.percentile(.5),3);
});
test('correction detects teleports and respawn transitions',()=>{
 assert.equal(correction({x:0,y:0,z:0,lifeId:2},{x:0,y:0,z:0,lifeId:1}).teleport,true);
 assert.equal(correction({x:5,y:0,z:0,lifeId:1},{x:0,y:0,z:0,lifeId:1}).teleport,true);
 assert.equal(correction({x:.2,y:0,z:0,lifeId:1},{x:0,y:0,z:0,lifeId:1}).teleport,false);
});

test('input ACK discards processed commands and replays only bounded outstanding inputs',()=>{
 const a={x:10,y:0,z:0,alive:true,lifeId:0};
 const inputs=Array.from({length:10},(_,i)=>({seq:i+1,forward:1}));
 const r=replayUnacknowledged(a,inputs,7,(p,c)=>{p.x+=c.forward;},null,{maxReplay:5});
 assert.equal(r.player.x,13);assert.equal(r.applied,3);assert.equal(r.remaining[0].seq,8);
 assert.equal(a.x,10);
});
test('eliminated player cannot be replayed into movement and queue is cleared',()=>{
 const a={x:10,alive:false};
 const r=replayUnacknowledged(a,[{seq:9}],0,()=>{throw Error('must not replay');},null);
 assert.equal(r.applied,0);assert.equal(r.remaining.length,0);
});
test('a new host window is followed by players and sidecars that knew the closed one',()=>{
 const {nextMatchRevision}=require('./stability'),{makeSeen,authorizeMatch}=require('../network/moq/contract.cjs');
 const seen=makeSeen(),closed=nextMatchRevision(0,1000),rematch=nextMatchRevision(closed,1000);
 assert.equal(authorizeMatch(seen,'closed-host-0001',closed),true);
 assert.equal(authorizeMatch(seen,'closed-host-0002',rematch),true);
 assert.equal(authorizeMatch(seen,'new-host-000001',nextMatchRevision(0,5000)),true);
 assert.equal(authorizeMatch(seen,'closed-host-0002',rematch),false);
});
