/* What the joining player sees vs what the host checks, using the real shipped
   timeline, history and shot modules over a simulated link. A player who aims
   exactly at the middle of the drawn enemy must hit it. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {HitHistory,ShotAuthority,shownDelayMs,LAG_COMPENSATION:LAG}=require('./hit-authority.js');
const {RemoteTimeline}=require('./stability.js');
const {config}=require('./duo-core.js');
const TICK=1000/60;
// Same torso and eye geometry as actor() in index.html.
const player=(id,x,z)=>({id,kind:'player',team:id,alive:true,lifeId:0,eye:{x,y:1.62,z},
  hitboxes:[{part:'body',center:{x,y:1.08,z},half:{x:.30,y:.33,z:.23}}]});
const weapons=[{id:'rifle',rpm:760,range:140,damage:31,headMult:2,pellets:1,magSize:30,spreadRadians:0}];
/** p1 strafes on the host at `speed`; p2, `rtt` ms away, fires at the drawn centre + `lead`. */
function volley({rtt,speed=config.walk,lead=0,shots=24,estimate=rtt}){
  const one=rtt/2,history=new HitHistory({maxHistoryTicks:LAG.maxHistoryTicks});
  const auth=new ShotAuthority({history,mode:'pvp',tickRate:60,maxRewindTicks:LAG.maxRewindTicks,weapons});
  auth.admit('peer2','p2','rifle');
  const view=new RemoteTimeline({delayMs:LAG.interpolationMs,adapt:{minMs:LAG.minDelayMs,maxMs:LAG.maxDelayMs}});
  const wire=[],inbound=[];let hits=0,fired=0,seq=0;
  for(let tick=1;tick<=60+shots*7+30;tick++){
    const now=tick*TICK,x=speed*now/1000-10;
    history.record(tick,[player('p1',x,0),player('p2',0,15)]);
    if(tick%LAG.snapshotTicks===0)wire.push({at:now+one,tick,x});
    while(wire.length&&wire[0].at<=now){const s=wire.shift();
      view.push({x:s.x,y:0,z:0,yaw:0,lifeId:0,alive:true},s.at,s.tick);}
    if(tick>60&&tick%7===0&&seq<shots){
      const drawn=view.sample(now),d={x:drawn.x+lead,y:1.08-1.62,z:-15},l=Math.hypot(d.x,d.y,d.z);
      inbound.push({at:now+one,seq:++seq,aim:{x:d.x/l,y:d.y/l,z:d.z/l},view:drawn.view});
    }
    while(inbound.length&&inbound[0].at<=now){const s=inbound.shift();
      const r=auth.receive('peer2',{seq:s.seq,aim:s.aim},
        {nowTick:tick,interpolationMs:shownDelayMs(tick,s.view,estimate+LAG.interpolationMs)});
      assert.equal(r.status,'fired');fired++;if(r.pellets[0].status==='hit')hits++;}
  }
  assert.equal(fired,shots);return hits/fired;
}
for(const rtt of [2,40,80,140])test(`aiming at the drawn enemy hits at ${rtt} ms round trip`,()=>{
  assert.equal(volley({rtt}),1,'walking');
  assert.equal(volley({rtt,speed:-config.sprint}),1,'sprinting the other way');
});
test('aim still counts when the host has the wrong idea of the ping',()=>{
  assert.equal(volley({rtt:120,estimate:40,speed:config.sprint}),1);assert.equal(volley({rtt:40,estimate:120,speed:config.sprint}),1);
});
test('aiming clearly beside the drawn enemy still misses',()=>{
  for(const lead of [-.6,.6])assert.equal(volley({rtt:40,lead}),0);
});
test('rewind stays bounded and inside recorded history',()=>{
  assert.ok(LAG.maxRewindTicks<=15); // 250 ms at 60 Hz
  assert.ok(LAG.maxRewindTicks<LAG.maxHistoryTicks);
});
test('game wires the drawn delay into hit checks from one shared constant',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.equal(html.match(/RemoteTimeline\(\{delayMs:LAG\.interpolationMs,/g)?.length,3);
  assert.doesNotMatch(html,/RemoteTimeline\(\{delayMs:\d/);
  const hostMatch=fs.readFileSync(path.join(__dirname,'host-match.js'),'utf8');
  assert.match(hostMatch,/maxRewindTicks:LAG\.maxRewindTicks/);
  assert.match(hostMatch,/this\.peers\[id\]\.rtt\+Math\.max\(0,waited-1\)\*1000\/60\+LAG\.interpolationMs/);
});
