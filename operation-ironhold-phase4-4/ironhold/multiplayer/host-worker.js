/* Runs the host's match away from the page, so a slow or hidden window cannot
 * slow it down. The connection lives here too. The page sends what the player is
 * doing and draws what comes back; see worker-host.js for the page's side.
 */
'use strict';
let match=null,channel=null,timer=0,running=false,paused=false,tickAt=0,servedAt=0,dropped=0,stepMs;
const DT=1000/60,MAX_BEHIND=5;
const now=()=>performance.now();
const post=(type,data)=>self.postMessage({type,...data});

function start({three,config,weapons,map,body}){
  importScripts(three);
  self.window=self; // the shared modules publish themselves on window
  importScripts('arsenal.js','gun-skins.js','items.js','duo-core.js','hit-authority.js','weapon-accuracy.js','net-snapshot.js','shot-repeat.js','link-health.js','remote-shots.js',
    'map-collision.js','spawn-points.js','host-match.js','ws-bridge.js','moq-bridge.js','group-tabs.js',
    ...(config.transport==='bot'?['bot-player.js']:[]));
  const {role,mode,rules,ids,teams,room,transport}=config;
  const world=IronholdMapCollision.fromData(THREE,map);
  channel=transport==='bot'?IronholdBot.connect({room,mode,skill:config.skill,world,body,weapons:weapons.slice(0,4)}):transport==='moq'?IronholdMoQ.connect({role,room,mode,token:config.moqToken,url:config.sidecar,players:ids.length>2?ids:null}):
    transport==='ws'?IronholdLAN.connect({role,room,mode,ticket:config.ticket,url:config.gateway}):
    ids.length>2?IronholdGroupTabs.connect({room,me:'p1'}):new BroadcastChannel('ironhold-phase35-'+room);
  match=new IronholdHostMatch.HostMatch({mode,rules,ids,teams,bufferHost:true,weapons,worldRayDistance:world.worldRayDistance,surfaceAt:world.surfaceAt,
    env:{...IronholdMapCollision.motorEnv(world,body),...IronholdSpawns.duelOptions(world,body)},
    send:(type,payload,to)=>channel.postMessage({type,role,mode,room,...payload},to),
    hooks:{hit:e=>post('hit',e),hurt:e=>post('hurt',e),news:e=>post('news',e),shot:shot=>post('remote-shot',{shot}),
      finished:core=>{const win=core.leaders().includes('p1');match.end(win);
        publish();running=false;post('finished',{win});}}});
  channel.onmessage=ev=>{const m=ev.data;
    if(m&&m.room===room&&m.mode===mode&&m.role!==role&&typeof m.type==='string'){
      const was=match.connected;match.receive(m,now(),ev.from);
      if(match.connected!==was)publish();
    }};
  if(transport==='moq'){
    channel.onstatus=event=>{if(event.state!=='ready'){if(event.player)match.peers[event.player].connected=false;else match.connected=false;}post('link',{event});};
    channel.onclose=()=>{match.connected=false;post('closed');};
  }
  post('started');
}
function publish(){
  const c=match.core;
  post('tick',{at:tickAt,stepMs,link:{waiting:match.link.waiting,leftMs:match.link.leftMs},dropped,connected:match.connected,rtt:match.rtt,shotSeq:match.localShotSeq,
    matchId:match.matchId,core:{tick:c.tick,state:c.state,reason:c.reason,countdownTicks:c.countdownTicks,
      matchTicks:c.matchTicks,overtime:c.overtime,score:c.score,away:c.ids.filter(id=>c.away.has(id)),players:c.players,items:match.items.list(),ackSeq:c.lastConsumedSeq.p1}});
}
function loop(){
  if(!running||paused)return;
  const behind=now()-tickAt-MAX_BEHIND*DT;
  if(behind>0){tickAt+=behind;dropped+=behind/1000;} // skip lost time, never race to catch up
  const change=match.service(now(),now()-servedAt);servedAt=now();
  if(change)post('change',{change});
  while(running&&tickAt+DT<=now()){
    const from=now();tickAt+=DT;
    if(!match.link.waiting)match.tick(); // frozen until the other player is back
    stepMs=now()-from;if(running)publish();
  }
  if(running)timer=setTimeout(loop,Math.max(0,tickAt+DT-now()));
}
self.onmessage=({data:m})=>{
  if(m.type==='start')start(m);
  else if(m.type==='input')match.hostInput(m.input);
  else if(m.type==='shot')match.fire(m);
  else if(m.type==='ready')match.setReady(m.guns,m.kit,m.gear,m.skins);
  else if(m.type==='pause'){ // only when playing alone
    clearTimeout(timer);paused=m.paused;
    if(!paused){channel.nudge();tickAt=servedAt=now();loop();}
  }else if(m.type==='reset'){
    clearTimeout(timer);paused=false;match.reset(m);tickAt=servedAt=now();running=true;loop();
  }
};
