/* Runs the host's match away from the page, so a slow or hidden window cannot
 * slow it down. The connection lives here too. The page sends what the player is
 * doing and draws what comes back; see worker-host.js for the page's side.
 */
'use strict';
let sayLeave=null,match=null,channel=null,council=null,timer=0,running=false,paused=false,tickAt=0,servedAt=0,dropped=0,stepMs;
const DT=1000/60,MAX_BEHIND=5;
const now=()=>performance.now();
const post=(type,data)=>self.postMessage({type,...data});

function start({three,config,weapons,map,body}){
  importScripts(three);
  self.window=self; // the shared modules publish themselves on window
  importScripts('modes.js');
  if(IronholdModes.withRules(config.rules))importScripts('mode-'+config.rules+'.js');
  importScripts('arsenal.js','gun-skins.js','items.js','breakables.js','drops.js','survival.js','melee.js','duo-core.js','materials.js','hit-authority.js','weapon-accuracy.js','net-snapshot.js','shot-repeat.js','link-health.js','remote-shots.js',
    'map-collision.js','spawn-points.js','host-match.js','host-handover.js','ws-bridge.js','moq-bridge.js','group-tabs.js',
    ...(config.transport==='bot'||config.bots.length||config.standIns?['bot-player.js']:[]));
  const {role,mode,rules,ids,me,bots,standIns,teams,room,transport}=config,many=ids.length>2,people=ids.filter(id=>!bots.includes(id));
  const bot={room,mode,rules,skill:config.skill,body,weapons};
  const world=IronholdMapCollision.fromData(THREE,map);
  channel=transport==='bot'?many?null:IronholdBot.connect({...bot,world}):transport==='moq'?IronholdMoQ.connect({role,room,mode,token:config.moqToken,url:config.sidecar,players:many?people.filter(id=>id!==me):null,moving:config.moving}):
    transport==='ws'?IronholdLAN.connect({role,room,mode,ticket:config.ticket,url:config.gateway}):
    many?IronholdGroupTabs.connect({room,me}):new BroadcastChannel('ironhold-phase35-'+room);
  if(bots.length||standIns)channel=IronholdBot.fill(channel,{...bot,world,ids:bots});
  match=new IronholdHostMatch.HostMatch({mode,rules,ids,bots,host:me,teams,bufferHost:true,weapons,worldRayDistance:world.worldRayDistance,bulletThrough:world.bulletThrough,surfaceAt:world.surfaceAt,breakables:world.breakables,
    env:{...IronholdMapCollision.motorEnv(world,body),...IronholdSpawns.duelOptions(world,body,rules,ids.length)},
    rivals:transport==='bot'?ids.filter(id=>id!==me):[],send:(type,payload,to)=>channel.postMessage({type,role,mode,room,...payload},to),standIn:standIns?(id,yes)=>channel.standIn(id,yes):null,
    hooks:{hit:e=>post('hit',e),hurt:e=>post('hurt',e),news:e=>post('news',e),shot:shot=>post('remote-shot',{shot}),
      finished:core=>{const win=core.leaders().includes(me);match.end(win);
        publish();running=false;post('finished',{win});}}});
  // After a change of host everyone's game has loaded long ago, so silence means they left.
  if(config.moving)for(const id of people)match.heard(id,now());
  const peers=()=>{for(const id of people)if(id!==me)channel.postMessage({type:'peer',role,mode,room,...council.message(now())},id);};
  if(many){
    council=new IronholdHandover.Council({ids:people,me,order:config.order,host:me,epoch:config.epoch,now:now()});peers();
    // Not on the page's clock, which slows down in a hidden window.
    setInterval(()=>{const change=council.update(now());
      if(change?.follow){running=false;clearTimeout(timer);match.connected=false;post('handover',change);council=null;channel.close();self.close();return;}
      peers();},IronholdHandover.HANDOVER.everyMs);
  }
  channel.onmessage=ev=>{const m=ev.data;
    if(m?.type==='leave'&&m.room===room&&m.mode===mode){if(!ev.bot){council?.left(ev.from);match.leave(ev.from);post('left',{from:ev.from,lobby:m.lobby===true});}return;}
    if(many&&!ev.bot&&m&&m.room===room&&m.mode===mode){
      council?.heard(ev.from,now());match.heard(ev.from,now());if(m.type==='peer'){council?.hear(ev.from,m,now());return;}
    }
    if(m&&m.room===room&&m.mode===mode&&m.role!==role&&typeof m.type==='string'){
      const was=match.connected;match.receive(m,now(),ev.from,ev.bot);
      if(match.connected!==was)publish();
    }};
  if(transport==='moq'){
    channel.onstatus=event=>{if(event.state!=='ready'){council?.left(event.player);if(event.player)match.peers[event.player].connected=false;else match.connected=false;}post('link',{event});};
    channel.onclose=()=>{match.lostPeople();post('closed');};
  }
  sayLeave=lobby=>{ // the last thing the others hear from here
    running=false;clearTimeout(timer);
    for(const id of people)if(id!==me)channel.postMessage({type:'leave',role,mode,room,...(lobby&&{lobby})},id);
    channel={postMessage(){},close(){},nudge(){}};
  };
  post('started');
}
function publish(){
  const c=match.core;
  post('tick',{at:tickAt,stepMs,link:{waiting:match.link.waiting,leftMs:match.link.leftMs},dropped,connected:match.connected,rtt:match.rtt,shotSeq:match.localShotSeq,
    matchId:match.matchId,core:{tick:c.tick,state:c.state,reason:c.reason,countdownTicks:c.countdownTicks,
      matchTicks:c.matchTicks,overtime:c.overtime,play:c.play,score:c.score,away:c.ids.filter(id=>c.away.has(id)),standIns:[...match.stood],roll:match.roll(),players:c.players,items:match.items.list(),broken:match.broken.mask(),drops:c.drops,ackSeq:c.lastConsumedSeq[match.host]}});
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
  else if(m.type==='leave')sayLeave?.(m.lobby);
  else if(m.type==='gone')match.leave(m.id); // left while someone else was the host
  else if(m.type==='pause'){ // only when playing alone
    clearTimeout(timer);paused=m.paused;
    if(!paused){channel.nudge();tickAt=servedAt=now();loop();}
  }else if(m.type==='reset'){
    clearTimeout(timer);paused=false;match.reset(m);if(council)council.epoch=m.matchRevision;tickAt=servedAt=now();running=true;loop();
  }
};
