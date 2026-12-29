const test=require('node:test');
const assert=require('node:assert/strict');
const {HitHistory,ShotAuthority,rayBox,resolveRay,rewindTick}=require('./hit-authority.js');
const pos=(x,y,z)=>({x,y,z});
const box=(x,y,z,part='body',half=pos(.3,.35,.2),rotation)=>({part,center:pos(x,y,z),half,...(rotation?{rotation}:{})});
const actor=(id,x,z,{team=id,kind='player',alive=true,y=0,eyeY=1.5}={})=>({
 id,team,kind,alive,eye:pos(x,y+eyeY,z),hitboxes:alive?[
 box(x,y+1.65,z,'head',pos(.165,.17,.165)),
 box(x,y+1.2,z,'body',pos(.31,.31,.21)),
 box(x,y+.46,z,'legs',pos(.275,.46,.18))]:[]
});
const cover=(z,y=1)=>box(0,y,z,'cover',pos(2,2,.15));
const weapons=[{id:'m4',rpm:600,range:100,damage:30,headMult:2,pellets:1,magSize:30,spreadRadians:0},
 {id:'shotgun',rpm:60,range:35,damage:12,headMult:1.7,pellets:9,magSize:8,spreadRadians:0}];
const state=(frames,opts={})=>{const h=new HitHistory({maxHistoryTicks:16});
 for(const [tick,actors,cs] of frames)h.record(tick,actors,{dynamicCover:cs||[]});
 const auth=new ShotAuthority({history:h,mode:'pvp',weapons,...opts});auth.admit('peer-A','a','m4');
 return {h,auth};};
const cmd=(seq=0,aim=pos(0,0,1))=>({seq,aim});
const fire=(a,seq,tick,extra={})=>a.receive('peer-A',cmd(seq),{nowTick:tick,...extra});
test('3D body shot vs miss above head',()=>{
 const {auth,h}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 assert.equal(fire(auth,1,0).pellets[0].status,'hit');
 assert.equal(resolveRay({history:h,nowTick:0,targetTick:0,shooterId:'a',dir:pos(0,1,0),range:100,mode:'pvp'}).status,'miss');
});
test('headshot part and multiplier',()=>{
 const {auth}=state([[0,[actor('a',0,0,{eyeY:1.65}),actor('b',0,8)]]]);
 const r=fire(auth,1,0);assert.equal(r.pellets[0].part,'head');assert.equal(r.pellets[0].damage,60);
});
test('wall blocks enemy',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]],{staticCover:[cover(4)]});
 assert.equal(fire(auth,1,0).pellets[0].status,'blocked');
});
test('wall behind target cannot block',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]],{staticCover:[cover(12)]});
 assert.equal(fire(auth,1,0).pellets[0].status,'hit');
});
test('world solids adapter blocks and disallows forged ranges',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]],{worldRayDistance:()=>3});
 assert.equal(fire(auth,1,0).pellets[0].status,'blocked');
 const {auth:broken}=state([[0,[actor('a',0,0),actor('b',0,8)]]],{worldRayDistance:()=>-1});
 assert.throws(()=>fire(broken,1,0),/untrusted/);
});
test('rewind hits moving target at trusted historical location',()=>{
 const f0=[actor('a',0,0),actor('b',0,8)];
 const f1=[actor('a',0,0),actor('b',6,8)];
 const {auth,h}=state([[0,f0],[1,f1],[2,f1],[3,f1]],{maxRewindTicks:3});
 assert.equal(resolveRay({history:h,nowTick:3,targetTick:3,shooterId:'a',dir:pos(0,0,1),range:50,mode:'pvp'}).status,'miss');
 assert.equal(fire(auth,1,3,{smoothedRttMs:200}).pellets[0].status,'hit');
});
test('cap 200ms for 30hz despite extreme RTT',()=>{
 assert.equal(rewindTick(30,4000,500,{tickRate:30,maxRewindTicks:6}),24);
 assert.equal(rewindTick(2,0,0,{tickRate:30,maxRewindTicks:6}),2);
});
test('client supplied rewind tick, damage or targetID rejected',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 for (const x of [{...cmd(1),targetTick:0},{...cmd(1),damage:9999},{...cmd(1),hitId:'b'},
                    {...cmd(1),weaponId:'m4'}, {...cmd(1),timestamp:1}])
   assert.equal(auth.receive('peer-A',x,{nowTick:0}).status,'invalid-input');
});
test('not admitted and replay blocked',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 assert.equal(auth.receive('stranger',cmd(1),{nowTick:0}).status,'not-admitted');
 assert.equal(fire(auth,1,0).status,'fired');
 assert.equal(fire(auth,1,0).status,'replayed');
});
test('cooldown and ammo are owned by host',()=>{
 const {auth,h}=state([[0,[actor('a',0,0),actor('b',0,8)]],[1,[actor('a',0,0),actor('b',0,8)]],
 [2,[actor('a',0,0),actor('b',0,8)]],[3,[actor('a',0,0),actor('b',0,8)]]]);
 assert.equal(auth.receive('peer-A',cmd(1),{nowTick:3}).remainingMag,29);
 assert.equal(auth.receive('peer-A',cmd(2),{nowTick:3}).status,'cooldown');
});
test('coop friendly body blocks without friendly damage',()=>{
 const h=new HitHistory();h.record(0,[actor('a',0,0,{team:'blue'}),actor('b',0,4,{team:'blue'}),
   actor('e',0,8,{team:'ai',kind:'ai'})]);
 const auth=new ShotAuthority({history:h,mode:'coop',weapons});auth.admit('peer-A','a','m4');
 const r=auth.receive('peer-A',cmd(1),{nowTick:0}).pellets[0];
 assert.equal(r.status,'friendly-blocked');assert.equal(r.damage,0);
});
test('coop shots hit AI behind clear view',()=>{
 const h=new HitHistory();h.record(0,[actor('a',0,0,{team:'blue'}),
 actor('e',0,8,{team:'ai',kind:'ai'})]);
 const auth=new ShotAuthority({history:h,mode:'coop',weapons});auth.admit('peer-A','a','m4');
 assert.equal(auth.receive('peer-A',cmd(1),{nowTick:0}).pellets[0].targetId,'e');
});
test('pvp ignores AI and hits player',()=>{
 const h=new HitHistory();h.record(0,[actor('a',0,0),actor('e',0,4,{team:'ai',kind:'ai'}),actor('b',0,8)]);
 const auth=new ShotAuthority({history:h,mode:'pvp',weapons});auth.admit('peer-A','a','m4');
 assert.equal(auth.receive('peer-A',cmd(1),{nowTick:0}).pellets[0].targetId,'b');
});
test('dead / respawned targets cannot be hit from old history',()=>{
 const h=new HitHistory();h.record(0,[actor('a',0,0),actor('b',0,8)]);
 h.record(1,[actor('a',0,0),actor('b',5,8,{alive:false})]);
 assert.equal(resolveRay({history:h,nowTick:1,targetTick:0,shooterId:'a',dir:pos(0,0,1),range:100,mode:'pvp'}).status,'miss');
});
test('dynamic cover from current OR rewind frame blocks',()=>{
 for (const index of [0,1]){
   const h=new HitHistory(); h.record(0,[actor('a',0,0),actor('b',0,8)],{dynamicCover:index===0?[cover(4)]:[]});
   h.record(1,[actor('a',0,0),actor('b',0,8)],{dynamicCover:index===1?[cover(4)]:[]});
   assert.equal(resolveRay({history:h,nowTick:1,targetTick:0,shooterId:'a',dir:pos(0,0,1),range:100,mode:'pvp'}).status,'blocked');
 }
});
test('full 3D rotated box quaternion hit',()=>{
 const q={x:0,y:Math.sin(Math.PI/4),z:0,w:Math.cos(Math.PI/4)};
 const b=box(0,1.5,5,'body',pos(1,.4,.1),q);
 assert.ok(rayBox(pos(0,1.5,0),pos(0,0,1),b)<Infinity);
 assert.equal(rayBox(pos(5,1.5,0),pos(0,0,1),b),Infinity);
});
test('snapshot is deep cloned and immutable',()=>{
 const h=new HitHistory();const p=actor('a',0,0);h.record(0,[p]);
 p.eye.z=999;p.hitboxes[0].center.z=999;
 assert.equal(h.get(0).actors[0].eye.z,0);
 assert.equal(h.get(0).actors[0].hitboxes[0].center.z,0);
});
test('rejects duplicate ids / malformed geometry / nonmonotonic ticks',()=>{
 const h=new HitHistory();const p=actor('a',0,0);
 assert.throws(()=>h.record(0,[p,p]),/duplicate/);
 assert.throws(()=>h.record(0,[{...p,hitboxes:[box(0,1,0,'head',pos(Infinity,1,1))]}]),/invalid hitbox/);
 h.record(0,[p]);assert.throws(()=>h.record(0,[p]),/increase/);
});
test('invalid player aim gets rejected',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 for (const aim of [pos(0,0,0),pos(NaN,0,1),pos(0,0,9)])
   assert.equal(auth.receive('peer-A',cmd(1,aim),{nowTick:0}).status,'invalid-aim');
});
test('shotgun emits nine independently processed pellets',()=>{
 const h=new HitHistory();h.record(0,[actor('a',0,0),actor('b',0,8)]);
 const auth=new ShotAuthority({history:h,mode:'pvp',weapons});auth.admit('peer-A','a','shotgun');
 const r=auth.receive('peer-A',cmd(1),{nowTick:0});
 assert.equal(r.pellets.length,9); assert.equal(r.remainingMag,7);
});
test('current shooter eye is never client supplied',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 assert.equal(auth.receive('peer-A',{...cmd(1),origin:pos(0,10,0)},{nowTick:0}).status,'invalid-input');
});
test('new life cannot be hit through rewind from a previous respawn',()=>{
 const h=new HitHistory(); h.record(0,[actor('a',0,0),{...actor('b',0,8),lifeId:1}]);
 h.record(1,[actor('a',0,0),{...actor('b',5,8),lifeId:2}]);
 const r=resolveRay({history:h,nowTick:1,targetTick:0,shooterId:'a',dir:pos(0,0,1),range:100,mode:'pvp'});
 assert.equal(r.status,'miss');
});
test('bad host latency does not crash the input receiver or consume ammo',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 assert.equal(auth.receive('peer-A',cmd(1),{nowTick:0,smoothedRttMs:NaN}).status,'invalid-timing');
 const ok=auth.receive('peer-A',cmd(2),{nowTick:0});
 assert.equal(ok.status,'fired');assert.equal(ok.remainingMag,29);
});
test('distance falloff matches canonical weapon parameters',()=>{
 const h=new HitHistory(); h.record(0,[actor('a',0,0),actor('b',0,8)]);
 const w={...weapons[0],falloffStart:5,falloffRange:5,falloffMin:0.2};
 const auth=new ShotAuthority({history:h,mode:'pvp',weapons:[w]});auth.admit('peer-A','a','m4');
 const r=auth.receive('peer-A',cmd(1),{nowTick:0});
 assert.ok(r.pellets[0].damage < 60); assert.ok(r.pellets[0].damage >= 12);
});
test('distinct peers cannot claim same admitted player',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 assert.throws(()=>auth.admit('peer-B','a','m4'),/admission/);
});
test('760 RPM scheduling uses fractional ticks rather than permanent 720 RPM rounding',()=>{
 const h=new HitHistory({maxHistoryTicks:16});
 const a=new ShotAuthority({history:h,mode:'pvp',tickRate:60,maxRewindTicks:0,
  weapons:[{id:'rifle',rpm:760,range:100,damage:31,headMult:2,pellets:1,
   magSize:250,spreadRadians:0}]});
 a.admit('one','p1','rifle');let fired=0,acceptedTicks=[];
 for(let tick=0;tick<600;tick++){
  h.record(tick,[actor('p1',0,0),actor('p2',0,15)]);
  const r=a.receive('one',{seq:tick,aim:{x:0,y:0,z:1}},{nowTick:tick});
  if(r.status==='fired'){fired++;acceptedTicks.push(tick);}
 }
 assert.ok(fired>=126&&fired<=128,`Expected about 127 shots per 10 seconds, got ${fired}`);
 assert.ok(acceptedTicks.some((t,i)=>i>0&&t-acceptedTicks[i-1]===4),'No four-tick shot intervals');
 assert.ok(acceptedTicks.some((t,i)=>i>0&&t-acceptedTicks[i-1]===5),'No five-tick shot intervals');
});

// Regression for the real Phase 4.5 aiming crash when looking up/down.
test('pitching weapon up/down does not throw on non-unit cross product',()=>{
 for (const pitch of [-1.10,-0.50,0,0.50,1.10]){
  const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
  const aim=pos(0,Math.sin(pitch),Math.cos(pitch));
  const result=auth.receive('peer-A',{seq:1,aim},{nowTick:0});
  assert.equal(result.status,'fired');
 }
});
test('spread-adjusted shotgun vectors are normalized internally without weakening client validation',()=>{
 const {auth}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 auth.hostEquip('peer-A','shotgun',8);
 // An exaggerated but valid weapons-spec spread exercises non-unit computed rays.
 auth.weaponDefs.set('shotgun',{...auth.weaponDefs.get('shotgun'),spreadRadians:0.35});
 const result=auth.receive('peer-A',{seq:1,aim:pos(0,0,1)},{nowTick:0});
 assert.equal(result.status,'fired');
 assert.equal(result.pellets.length,9);
 const {auth:bad}=state([[0,[actor('a',0,0),actor('b',0,8)]]]);
 assert.equal(bad.receive('peer-A',{seq:1,aim:pos(0,0.5,0.5)},{nowTick:0}).status,'invalid-aim');
});
