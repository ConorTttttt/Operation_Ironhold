/* The host's side of a match: the players, shots, damage, score and the
 * messages to the joining players. It knows nothing about drawing, so it runs
 * either in the page's drawing loop or in a background worker (host-worker.js).
 */
(function(root,factory){
  const dep=(name,file)=>typeof module==='object'&&module.exports?require(file):root[name];
  const api=factory(dep('IronholdDuo','./duo-core.js'),dep('IronholdHits','./hit-authority.js'),
    dep('IronholdAccuracy','./weapon-accuracy.js'),dep('IronholdNetSnapshot','./net-snapshot.js'),
    dep('IronholdRepeat','./shot-repeat.js'),dep('IronholdLink','./link-health.js'),
    dep('IronholdRemoteShots','./remote-shots.js'),dep('IronholdArsenal','./arsenal.js'),dep('IronholdItems','./items.js'),dep('IronholdMelee','./melee.js'),dep('IronholdBreakables','./breakables.js'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdHostMatch=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Duo,Hits,Accuracy,NetSnapshot,Repeat,Link,RemoteShots,Arsenal,Items,Melee,Breakables){
  'use strict';
  const LAG=Hits?.LAG_COMPENSATION;
  function playerActor(id,p,team){const height=p.height<1?p.height:p.crouch?1.08:1.72; // crawling is lower still
    return {id,kind:'player',team,yaw:p.yaw,height,y:p.y,alive:p.alive,lifeId:p.lifeId,
      eye:{x:p.x,y:p.y+height*.92,z:p.z},hitboxes:p.alive?Hits.bodyBoxes(p):[]};
  }
  /* hooks, all optional:
   *   stepWorld()               advance the enemies, once per tick
   *   actors()                  enemies' hitboxes, and y, yaw and height for the knife
   *   hitActor(id,pellet,aim,by,gun) damage an enemy; true if it counted. For a stab gun is 'knife',
   *                             and pellet.back says whether it came from behind
   *   hit({part,seq,killed,target,broke}) the host player's shot landed; broke: and used up their armour; late: a kill after the host's own death
   *   hurt({part,seq,killed,from,by}) the host player was hit, from that spot
   *   news({shooter,target,part,gun}) one joining player killed another
   *   fired(id,p)               anyone fired, with what they have in hand
   *   shot(shot)                a joining player fired; see remote-shots.js
   *   blast(item)               a frag went off: hurt the enemies near it, and return
   *                             [{target,killed}] for the ones it hurt
   *   broke({kind,at,by})       glass, a lamp or a barrel has just broken; see breakables.js
   *   world(core)               extra snapshot fields
   *   ticked(core)              after each tick, before its snapshot is sent
   *   state(core)               the match changed state
   *   finished(core)            once, when the match ends                        */
  const UP=Object.freeze({state:'up',waiting:false,leftMs:0,clear(){}});
  /* One joining player's connection. */
  const newPeer=()=>({link:new Link.LinkHealth(),connected:false,lastReceived:0,lastPing:0,pingSeq:0,rtt:0});
  /* send(type,payload,to): `to` is the player the message is for. With one joining
   * player it can be ignored. With more, the transport must deliver to that player
   * only, and must say who each message came from in receive(); a message can't.
   *
   * With two players a dropout freezes the match. In PvP with more, the others play
   * on. The missing player stands still at first, so dropping out can't dodge a
   * bullet, then is off the field until their messages come back. A host who can hear
   * fewer than half of those on the field stops instead, as the rest carry on without
   * them under a new host: see host-handover.js. Bots live on the host's computer (see
   * bot-player.js), so they say nothing about the connection and aren't counted.
   *
   * With standIn(id,yes), a bot takes the place of someone who stays away, with their guns
   * and score, and they get it back with their next message. It also readies up for
   * someone who left before a match.                                                   */
  const RESUME_MS=1500; // how long a new host waits for the others to turn to them
  const STAND_IN_MS=6000; // silent for this long, a bot takes over
  const HERE_MS=5000; // silent for this long in the lobby, the others see that someone isn't there
  const LOOK_TICKS=20; // a change of guns goes to everyone in every snapshot for this long
  const AWAY_MS=3000,MAX_SHOTS=8; // the newest shots in one snapshot, so it fits a packet
  class HostMatch{
    constructor({mode,rules='duel',env,weapons,worldRayDistance,bulletThrough=null,surfaceAt=()=>null,send,hooks={},bufferHost=false,ids=['p1','p2'],host='p1',teams=null,bots=[],standIn=null,rivals=[],breakables=null}){
      // rivals: bots that bring other guns than the host player, who practises alone.
      // breakables: {things,setGone} of the map, see breakables.js.
      Object.assign(this,{breakables,rivals,standIn,stood:new Set(),bots,bufferHost,mode,rules,env,weapons,worldRayDistance,bulletThrough,surfaceAt,send,hooks,ids,host,teams});
      this.quit=new Set();this.clockAt=0;this.clients=ids.filter(id=>id!==host);this.peers=Object.fromEntries(this.clients.map(id=>[id,newPeer()]));
      // In Survival the others also play on, even with two players or alone.
      const waves=!!Duo.RULES[rules]?.waves;
      this.many=this.clients.length>1||waves;this.playOn=waves||this.many&&mode==='pvp';if(waves)this.standIn=null;if(!this.playOn)this.standIn=null;
      this.reset({matchId:null,matchRevision:0,announce:false});this.ready=false;
    }
    /* The page and worker ask about the connection as a whole. */
    get connected(){return this.clients.some(id=>this.peers[id].connected);}
    set connected(yes){for(const id of this.clients)this.peers[id].connected=yes;}
    /** The network connection is gone. Bots don't use it, so they play on. */
    lostPeople(){for(const id of this.clients)if(!this.bots.includes(id))this.peers[id].connected=false;}
    get rtt(){return Math.max(0,...this.clients.map(id=>this.peers[id].rtt));}
    set rtt(ms){for(const id of this.clients)this.peers[id].rtt=ms;}
    /** The link that is holding the match up, if any. */
    get link(){
      if(this.resuming)return {state:'waiting',waiting:true,leftMs:this.resuming.leftMs};
      if(this.playOn)return this.cutOff||UP;
      return (this.clients.map(id=>this.peers[id].link).find(l=>l.waiting))||this.peers[this.clients[0]].link;
    }
    toAll(type,payload){for(const id of this.clients)this.send(type,payload,id);}
    ackFor(id){return {matchId:this.matchId,matchRevision:this.matchRevision,...(this.many?{you:id}:{})};}
    /** resume: {snapshot, was, shotSeq} to carry on the match that player `was` hosted. */
    reset({matchId,matchRevision,announce=true,resume=null}){
      for(const id of this.clients)this.peers[id].link.clear();
      this.resuming=this.cutOff=null;this.ready=true;this.connected=false;this.ended=false;this.lastState='lobby';this.localSeq=0;
      this.shotQueue=[];this.shotInbox={};this.recentShots={};this.localShotSeq=0;this.matchId=matchId;this.matchRevision=matchRevision;
      this.core=new Duo.DuoHost({mode:this.mode,bufferInputs:true,rules:this.rules,bufferHost:this.bufferHost,ids:this.ids,host:this.host,teams:this.teams,...this.env,
        onThrow:(id,p)=>this.items.throwFrom(p,p.gear,id,this.core.tick),onStab:(id,p)=>this.stab(id,p)});
      this.looks={}; // each player's guns, and the tick they last changed
      this.places=[]; // where everyone stood in the last ticks, newest last
      this.items=new Items.Field({half:this.env.half,ray:this.surfaceAt,onBlast:item=>this.blast(item)});
      this.broken?.clear();this.round=undefined; // the map itself outlives a match
      this.broken=new Breakables.Breaker({...this.breakables,onBreak:e=>{if(e.kind==='fuel')this.burst(e);this.hooks.broke?.(e);}});
      this.history=new Hits.HitHistory({maxHistoryTicks:LAG.maxHistoryTicks});
      this.shots=new Hits.ShotAuthority({history:this.history,mode:this.mode,tickRate:60,maxRewindTicks:LAG.maxRewindTicks,
        weapons:this.weapons.map(w=>({id:w.id,rpm:w.rpm,range:w.range,damage:w.damage,
          headMult:w.headMult,lowerMult:w.lowerMult,pellets:w.pellets,magSize:w.magSize,spreadRadians:w.spreadBase,
          falloffStart:w.falloffStart,falloffRange:w.falloffRange,falloffMin:w.falloffMin,pierce:w.pierce,flesh:w.flesh})),
        worldRayDistance:this.worldRayDistance,bulletThrough:this.bulletThrough});
      this.accuracy={};
      for(const id of this.ids){this.accuracy[id]=new Accuracy.AccuracyTracker(this.weapons);
        this.shotInbox[id]=new Repeat.Inbox();this.recentShots[id]=new RemoteShots.Recent();
        this.shots.admit('local-'+id,id,'rifle');}
      if(resume)this.resume(resume);
      // prompt any already-started client to advertise readiness again
      if(announce)for(const id of this.clients)this.send('ack',this.ackFor(id),id);
      this.excuse();
    }
    /** Nobody waits in the lobby for someone who chose to leave, as long as there are others to play with. */
    excuse(){
      if(this.core.state!=='lobby'||!this.playOn||this.standIn||this.clients.every(id=>this.bots.includes(id)||this.quit.has(id)))return;
      for(const id of this.quit)this.core.setReady(id);
    }
    /** For the lobby: who is ready, and who is in touch. Someone may not have opened the match yet. */
    roll(){
      const program=id=>id===this.host||this.bots.includes(id)||this.stood.has(id)||this.rivals.includes(id);
      return {ready:this.ids.filter(id=>this.core.ready[id]&&!this.quit.has(id)||this.stood.has(id)),
        here:this.ids.filter(id=>program(id)||this.peers[id].connected&&this.clockAt-this.peers[id].heardAt<HERE_MS)};
    }
    resume({snapshot,was,shotSeq=0}){
      const {core}=this;core.restore(snapshot);this.items.restore(snapshot.items);this.broken.restore(snapshot.broken);this.round=core.play?.r;
      this.lastState=core.state;this.localShotSeq=shotSeq;
      for(const id of this.ids)this.matchGun(id,true);
      // Nobody has been heard yet. A worker's clock starts at nought, so nought would look recent.
      for(const id of this.clients)this.peers[id].lastReceived=-Infinity;
      if(core.state==='playing'){
        // Gone until they are heard from: the old host, those already off the field, and
        // those whose place the old host's bots kept. This host's own bots take over soon.
        for(const id of [was,...core.away,...snapshot.standIns||[]])if(this.peers[id]){this.peers[id].link.state='lost';core.setAway(id);}
        this.resuming={leftMs:RESUME_MS};
      }
    }
    /** guns: the four the host player chose, by number; kit is what is fitted to them. See arsenal.js, items.js for gear, and gun-skins.js for skins.
     *  Called again during the match, it is what they get with their next life. */
    setReady(guns,kit,gear=0,skins){if(guns){this.core.setGuns(this.host,guns,kit);if(this.core.state!=='playing')for(const id of this.rivals)this.core.setGuns(id,Arsenal.others(guns,this.core.random));}this.core.setGear(this.host,gear);if(skins)this.core.setSkins(this.host,skins);this.core.setReady(this.host);}
    queuedBy(id){return this.shotQueue.reduce((n,s)=>n+(s.id===id),0);}
    /** view: the tick the host player's screen was showing, if it runs behind. */
    fire({seq,aim,weapon,view}){
      if(this.queuedBy(this.host)>=64){this.localShotSeq=seq;return;}
      this.shotQueue.push({id:this.host,seq,aim,weapon,view,
        receivedTick:this.core.tick,afterSeq:this.core.lastSeq[this.host],lifeId:this.core.players[this.host].lifeId});
    }
    /** This player chose to leave, so nobody waits for them. With two that ends the match. */
    leave(id=this.clients[0]){
      const {core}=this,peer=this.peers[id];if(!peer||this.bots.includes(id))return;
      peer.connected=false;peer.lastReceived=peer.heardAt=-Infinity;this.quit.add(id);this.excuse();
      if(!this.playOn){if(['countdown','playing'].includes(core.state))core.finish('peer-left');}
      else if(core.state==='playing'&&!this.stood.has(id)){peer.link.state='lost';core.setAway(id);}
    }
    /** End the match for everyone. */
    end(win){this.core.finish('completed');
      this.toAll('match-end',{win,matchId:this.matchId,score:{...this.core.score},...(this.core.play?{play:this.core.snapshot().play}:{})});}
    /** Anything at all came from this player, game message or not. */
    heard(id,now){if(this.peers[id])this.peers[id].heardAt=now;}
    /** The place changes hands. Each of them numbers inputs and shots their own way. */
    swap(id){
      const {core}=this;core.newHands(id);this.peers[id].rtt=0;
      this.shotInbox[id]=new Repeat.Inbox();this.recentShots[id]=new RemoteShots.Recent();this.shotQueue=this.shotQueue.filter(s=>s.id!==id);
      this.shots.revoke('local-'+id);this.shots.admit('local-'+id,id,'rifle');this.matchGun(id,true);
    }
    /** A bot takes the place of someone who left, with a new life. */
    takeOver(id){
      this.stood.add(id);this.swap(id);this.standIn(id,true);
      this.send('ack',this.ackFor(id),id); // tells the bot which match this is
      if(this.core.state==='playing')this.core.setAway(id,false);
    }
    /** They are back. Off the field until service() sees that their connection is up. */
    giveBack(id){
      this.stood.delete(id);this.standIn(id,false);this.swap(id);
      if(this.core.state==='playing')this.core.setAway(id);else if(this.core.state==='lobby')this.core.setReady(id,false);
    }
    /** What the bot in someone's place sends. It says nothing about their connection. */
    fromStandIn(m,id){
      const {core}=this;if(!this.stood.has(id)||m.matchId!==this.matchId)return;
      if(m.type==='ready')core.setReady(id);
      else if(core.state!=='playing')return;
      else if(m.type==='input')core.accept(m.input,id);
      else if(m.type==='shot')this.receiveShot(m,id);
    }
    /** from: the player the transport received this from, never what the message claims.
     *  bot: it came from a bot on this computer. */
    receive(m,now,from=this.clients[0],bot=false){
      const core=this.core,playing=core.state==='playing',peer=this.peers[from];
      if(!peer)return;
      if(bot&&!this.bots.includes(from)){this.fromStandIn(m,from);return;}
      this.heard(from,now);
      if(this.stood.has(from)&&(m.type==='hello'||m.type==='ready'||m.type==='ping'||peer.connected&&m.matchId===this.matchId))this.giveBack(from);
      if(m.type==='hello'||m.type==='ready'){
        peer.connected=true;peer.lastReceived=now;if(this.quit.delete(from)&&core.state==='lobby')core.setReady(from,false);
        if(m.guns)core.setGuns(from,m.guns,m.kit);if(m.skins)core.setSkins(from,m.skins);
        core.setGear(from,m.gear||0);
        const ack=this.ackFor(from);
        if(m.type==='ready'&&m.matchId===this.matchId&&m.revision===1){
          core.setReady(from);ack.readyRevision=m.revision;
        }
        this.send('ack',ack,from);
      }else if(!peer.connected&&m.type!=='ping')return;   // a ping counts: a player who said hello before this match was made won't say it again
      else if(m.type==='input'&&m.matchId===this.matchId&&playing){
        peer.lastReceived=now;
        for(const c of m.prev||[])core.accept(c,from);
        core.accept(m.input,from);
        for(const shot of m.shots||[])this.receiveShot(shot,from);
      }else if(m.type==='shot'&&m.matchId===this.matchId&&playing&&Number.isSafeInteger(m.seq)&&m.seq>=0){
        peer.lastReceived=now;
        this.receiveShot(m,from);
      }else if(m.type==='ping'&&Number.isSafeInteger(m.nonce)){
        peer.connected=true;peer.lastReceived=now;this.send('pong',{nonce:m.nonce},from);
      }else if(m.type==='pong'&&Number.isSafeInteger(m.nonce)&&m.nonce===peer.pingSeq){
        const took=Math.max(0,now-peer.lastPing);
        peer.rtt=Math.min(500,peer.rtt?peer.rtt*.8+took*.2:took);
      }
    }
    /** Queue a shot from a joining player, once however many copies arrive. */
    receiveShot(m,from){
      const {core}=this;
      if(this.queuedBy(from)>=64||!this.weapons.some(w=>w.id===m.weapon)||!this.shotInbox[from].isNew(m.seq))return;
      // A shot held up by a dropout is too old to be fair.
      if(m.after<core.lastConsumedSeq[from]-30)return;
      // Wait for the movement sent before the shot, but not for a made-up later one.
      const afterSeq=Number.isSafeInteger(m.after)?Math.min(m.after,core.lastSeq[from]+4):core.lastSeq[from];
      this.shotQueue.push({id:from,seq:m.seq,weapon:m.weapon,aim:m.aim,view:m.view,
        receivedTick:core.tick,afterSeq,lifeId:core.players[from].lifeId});
    }
    /** Pings and dropouts, called often. Returns 'lost', 'resumed' or ''. While
     *  link.waiting, call this but not tick(): the match is frozen. */
    service(now,elapsedMs){
      const {core}=this,wasWaiting=this.link.waiting;let lost=false;this.clockAt=now;
      const field=this.playOn&&core.state==='playing'?this.clients.filter(id=>!core.away.has(id)&&!this.bots.includes(id)&&!this.stood.has(id)):[];
      if(this.resuming){
        this.resuming.leftMs-=Math.min(elapsedMs,250);
        if(this.resuming.leftMs<=0||field.every(id=>this.peers[id].connected)){
          this.resuming=null;
          // Whoever hasn't turned to this host yet gets the usual time to.
          for(const id of field)this.peers[id].lastReceived=Math.max(this.peers[id].lastReceived,now-Link.LINK.quietMs);
        }
      }
      for(const id of this.clients){
        const peer=this.peers[id],{link}=peer;
        if(this.resuming&&link.state!=='lost'){if(peer.connected&&now-peer.lastPing>Link.LINK.pingMs){peer.lastPing=now;this.send('ping',{nonce:++peer.pingSeq},id);}continue;}
        const change=link.update({active:!this.ended&&core.state==='playing',quietMs:now-peer.lastReceived,frameMs:elapsedMs});
        if(this.playOn&&core.state==='playing'&&this.quit.has(id)&&!this.stood.has(id))link.state='lost'; // left before the match began
        if(this.playOn){if(core.state==='playing'&&!this.cutOff&&!this.stood.has(id))core.setAway(id,link.state==='lost'||link.waiting&&link.waitedMs>=AWAY_MS);}
        else if(change==='lost')lost=true;
        // A joining player sends nothing else during the countdown.
        const every=link.state!=='up'||core.state==='countdown'?Link.LINK.pingMs:1000;
        if(peer.connected&&now-peer.lastPing>every){peer.lastPing=now;this.send('ping',{nonce:++peer.pingSeq},id);}
      }
      const reached=field.filter(id=>this.peers[id].link.state==='up').length;
      this.cutOff=field.length&&!this.resuming&&(reached+1)*2<field.length+1?{state:'waiting',waiting:true,leftMs:Math.max(...field.map(id=>this.peers[id].link.leftMs))}:null;
      if(this.standIn&&!this.cutOff&&!this.resuming&&!this.ended)for(const id of this.clients){
        if(this.bots.includes(id)||this.stood.has(id))continue;
        const peer=this.peers[id];
        // In the lobby, someone never heard may still be loading. Someone heard before has left.
        if(core.state==='playing'?core.away.has(id)&&now-peer.lastReceived>STAND_IN_MS:core.state==='lobby'&&now-peer.heardAt>STAND_IN_MS)this.takeOver(id);
      }
      // Playing on needs someone to play against, or the hope of their return.
      if(this.playOn&&core.state==='playing')lost=this.cutOff?this.clients.every(id=>this.bots.includes(id)||this.peers[id].link.state==='lost'):!this.ids.some(a=>!core.away.has(a)&&this.ids.some(b=>core.areEnemies(a,b)&&(this.stood.has(b)||this.peers[b]?.link.state!=='lost')))&&!core.rules.waves;
      if(lost){core.finish('peer-disconnected');return 'lost';}
      return wasWaiting&&!this.link.waiting&&core.state==='playing'?'resumed':'';
    }
    /** A numbered command from a page that predicts the host player's movement. */
    hostInput(input){if(this.core.state==='playing')this.core.accept(input,this.host);}
    /** One 60th of a second. input is the host player's command, without a seq;
     *  leave it out when commands come through hostInput(). */
    tick(input){
      const {core,shots,mode,hooks}=this;
      if(this.ready&&input)core.accept({...input,seq:++this.localSeq},this.host);
      core.step();
      if(core.state==='playing'){
        if(core.play?.r!==this.round){this.round=core.play?.r;this.broken.clear();} // each round on a whole map
        this.items.step(core.tick);
        this.broken.step(core.tick,{items:this.items.items,bodies:this.ids.filter(id=>core.players[id].alive&&!core.away.has(id)).map(id=>({id,...core.players[id]}))});
        hooks.stepWorld?.();
        const bodies=[...this.ids.map(id=>playerActor(id,core.players[id],
          mode==='coop'?'allies':'side-'+(core.teams?core.teams[id]:id))),...(hooks.actors?.()||[])];
        this.history.record(core.tick,bodies);this.places.push(bodies);if(this.places.length>LAG.maxRewindTicks+1)this.places.shift();
        for(const id of this.ids){
          this.matchGun(id,core.swapped.delete(id));
          this.accuracy[id].step(core.players[id],core.lastCommand[id]?.ads,core.tick,Duo.DT);
        }
        this.resolveShots();
        for(const id of this.ids){
          this.matchGun(id); // a kill can bring a new gun
          const p=core.players[id];p.mag=shots.peers.get('local-'+id).mag;p.inventory[p.weapon].mag=p.mag;
        }
      }else if(this.shotQueue.length&&core.state==='finished')this.shotQueue=[];
      hooks.ticked?.(core);
      const changed=core.state!==this.lastState;
      if(core.tick%LAG.snapshotTicks===0||changed)this.sendSnapshots();
      if(changed){this.lastState=core.state;hooks.state?.(core);}
      if(core.state==='finished'&&!this.ended){this.ended=true;hooks.finished?.(core);}
    }
    /** Tell the shot rules about a new gun, a refill or a new life. */
    matchGun(id,always=false){
      const peer=this.shots.peers.get('local-'+id),p=this.core.players[id],weapon=Duo.gunOf(p).id,fit=Arsenal.fitInHand(p);
      if(always||peer.weaponId!==weapon||(peer.fit||0)!==fit||(!p.reloadUntil&&p.mag>peer.mag)){
        const n=Arsenal.inHand(p);
        this.shots.hostEquip('local-'+id,weapon,p.mag,fit?Arsenal.changes(n,fit,this.weapons[n]):null);peer.fit=fit;
      }
    }
    resolveShots(){
      // Consume bounded, authenticated-intent *test* queue. In real MoQ the peer id
      // MUST come from a cryptographically admitted transport session.
      const {core,mode,hooks,shots}=this;
      for(const req of this.shotQueue.splice(0,8*this.ids.length)){
        const id=req.id,p=core.players[id],waited=core.tick-req.receivedTick;
        // Movement sent before the shot may still be queued. Play it first, so the
        // shot leaves from where the shooter stood, and rewind by the extra wait.
        if(req.afterSeq>core.lastConsumedSeq[id]&&waited<9){this.shotQueue.push(req);continue;}
        // Frames and packets bunch shots up by a tick or two. Hold one that is early
        // rather than lose it; the gun still can't fire faster than its rate.
        if(shots.peers.get('local-'+id).nextFireTick>core.tick&&waited<9&&p?.alive&&req.lifeId===p.lifeId&&
          !p.reloadUntil&&req.weapon===Duo.gunOf(p).id){this.shotQueue.push(req);continue;}
        if(id===this.host)this.localShotSeq=req.seq;
        if(!p?.alive||p.blade||core.state!=='playing')continue;
        // Never carry a queued shot over a respawn or an excessive authority delay.
        if(req.lifeId!==p.lifeId||waited>9||p.reloadUntil||p.healT||core.tick<p.switchUntil||req.weapon!==Duo.gunOf(p).id)continue;
        // Aim as fired, including recoil and scope sway. Older senders fall back to look angles.
        const aim=req.aim||{x:-Math.sin(p.yaw)*Math.cos(p.pitch),
          y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)};
        // Judge each shot against what its shooter saw: the network and display
        // delay for a joining player, only the display delay for the host.
        const estimate=id===this.host?0:this.peers[id].rtt+Math.max(0,waited-1)*1000/60+LAG.interpolationMs;
        const shot=this.shots.receive('local-'+id,{seq:req.seq,aim},
          {nowTick:core.tick,interpolationMs:Math.min(500,Hits.shownDelayMs(core.tick,req.view,estimate,
            {trustMs:id===this.host?250:LAG.viewTrustMs})),
            spreadRadians:this.accuracy[id].spread(p)});
        if(shot.status!=='fired')continue;
        const spread=this.accuracy[id].spread(p);
        this.accuracy[id].fired(p);core.endProtection(id);hooks.fired?.(id,p);
        p.mag=shot.remainingMag;p.inventory[p.weapon].mag=p.mag;
        const from=playerActor(id,p).eye;
        const seen=RemoteShots.describe({tick:core.tick,seq:req.seq,weapon:req.weapon,from,aim,spread,pellets:shot.pellets});
        if(this.many)seen.by=id;
        this.recentShots[id].add(seen);if(id!==this.host)hooks.shot?.(seen);
        const {damage}=this.weapons.find(w=>w.id===req.weapon);
        for(const {end,reach} of shot.pellets){ // reach: how far it really got, when that is past the first it hit
          const way={x:end.x-from.x,y:end.y-from.y,z:end.z-from.z},far=Math.hypot(way.x,way.y,way.z)||1;
          this.broken.shot(from,{x:way.x/far,y:way.y/far,z:way.z/far},reach??far,{damage,by:id,tick:core.tick});
        }
        for(const pellet of shot.pellets.flatMap(p=>[p,...p.beyond])){ // and whoever it hit behind them
          if(pellet.status!=='hit')continue;
          const target=pellet.targetId;let hit=false,killed=false,broke=false;
          if(mode==='pvp'&&this.ids.includes(target)){
            ({hit,killed,broke}=this.harm(target,pellet.damage,id));
            if(hit&&target===this.host)hooks.hurt?.({part:pellet.part,seq:req.seq,killed,from,...(killed?{gun:req.weapon}:{}),...(this.many?{by:id}:{})});
          }else if(mode==='coop'&&target.startsWith('ai-')){
            const result=hooks.hitActor?.(target,pellet,aim,id,req.weapon,req.seq);hit=!!result;killed=!!result?.killed;if(killed)core.creditKill(id);
          }
          if(!hit)continue;
          const how=killed?{gun:req.weapon,...(pellet.wall?{wall:true}:{})}:broke?{broke}:{}; // gun: for the list of kills
          // Everyone hears of a kill; a hit concerns only the two players in it.
          for(const to of this.clients)if(!this.many||killed||to===id||to===target)
            this.send('hit-confirmed',{seq:req.seq,shooter:id,part:pellet.part,target,killed,...how},to);
          if(killed&&id!==this.host&&target!==this.host)hooks.news?.({shooter:id,target,part:pellet.part,seq:req.seq,...how});
          if(id===this.host)hooks.hit?.({part:pellet.part,seq:req.seq,killed,target,...how});
        }
      }
    }
    /** Hurts a player. broke: it used up the armour of someone who is still standing. */
    harm(target,damage,by){
      const p=this.core.players[target],armor=p.armor,hit=this.core.damage(target,damage,by),killed=hit&&!p.alive;
      return {hit,killed,broke:hit&&!killed&&armor>0&&p.armor<=0};
    }
    /** A frag went off. It hurts the thrower and their enemies, never their own side. */
    blast(item){
      const {core,hooks}=this,{by}=item,seq=Items.blastSeq(item.id),from={x:item.x,y:item.y,z:item.z};
      const clear=(a,b)=>this.clear(a,b);
      const hits=[],late=!!core.players[by]&&!core.players[by].alive; // thrown by someone who has died since
      for(const target of this.ids){
        const p=core.players[target];if(!p.alive||target!==by&&!core.areEnemies(by,target))continue;
        const damage=Math.round(Items.blastDamage(item,p,p.height,clear));
        if(!(damage>0))continue;
        const {hit,killed,broke}=this.harm(target,damage,by);if(hit)hits.push({target,killed,broke,late:killed&&late});
      }
      hits.push(...(hooks.blast?.(item,clear,late)||[]).map(h=>({...h,late:h.killed&&late})));
      this.tell(hits,{seq,by,from,part:'blast',...(item.power?{gun:'barrel'}:{})});
      this.broken.blast(item,{by,tick:core.tick,clear});
    }
    /** A barrel went up. Whoever set it off answers for it, like the thrower of a grenade. */
    burst({at,by,tick}){this.blast(this.items.burst(at,by,tick,Breakables.FUEL.power));}
    /** A knife lands. It hits what was in front of the attacker on their own screen, like a shot. */
    stab(id,p){
      const {core,mode}=this,program=id===this.host||this.bots.includes(id)||this.stood.has(id)||this.rivals.includes(id);
      const late=program?0:Math.min(LAG.maxRewindTicks,Math.round((this.peers[id].rtt+LAG.interpolationMs)*.06));
      const past=this.places[Math.max(0,this.places.length-1-late)],now=this.places.at(-1);if(!past)return;
      const list=past.filter(b=>b.alive&&b.id!==id&&(b.kind==='ai'?mode==='coop':core.areEnemies(id,b.id)&&core.players[b.id].alive&&core.players[b.id].lifeId===b.lifeId)&&now.find(n=>n.id===b.id)?.alive)
        .map(b=>({id:b.id,x:b.eye.x,y:b.y,z:b.eye.z,yaw:b.yaw,height:b.height}));
      const hit=Melee.strike(p,list,(a,b)=>this.clear(a,b));if(!hit)return;
      const {target}=hit,damage=Melee.KNIFE.damage,body=list.find(b=>b.id===target);let killed=false,broke=false;
      if(this.ids.includes(target)){let hit;({hit,killed,broke}=this.harm(target,damage,id));if(!hit)return;}
      else{
        const n=hit.distance||1,aim={x:(body.x-p.x)/n,y:0,z:(body.z-p.z)/n};
        const result=this.hooks.hitActor?.(target,{damage,part:'chest',back:hit.back,end:{x:body.x,y:body.y+body.height*.7,z:body.z}},aim,id,'knife');
        if(!result)return;killed=!!result.killed;
      }
      this.tell([{target,killed,broke}],{seq:Melee.stabSeq(core.tick),by:id,from:{x:p.x,y:p.y+p.height*.9,z:p.z},part:hit.back?'back':'chest',gun:'knife'});
    }
    /** Is there nothing solid between two points? */
    clear(a,b){const d=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)||1e-6;
      return this.worldRayDistance(a,{x:(b.x-a.x)/d,y:(b.y-a.y)/d,z:(b.z-a.z)/d},d)>=d;}
    /** Word of what a blast or a knife did, to whom it concerns. */
    tell(hits,{seq,by,from,part,gun}){
      const {core,hooks}=this;
      for(const {target,killed,broke,late} of hits){
        const how={...(gun?{gun}:{}),...(broke?{broke}:{}),...(late?{late}:{})};
        if(killed&&target.startsWith('ai-'))core.creditKill(by);
        for(const to of this.clients)if(!this.many||killed||to===by||to===target)
          this.send('hit-confirmed',{seq,shooter:by,part,target,killed,...how},to);
        if(target===this.host)hooks.hurt?.({part,seq,killed,from,by,...how});
        else if(by===this.host)hooks.hit?.({part,seq,killed,target,...how});
        else if(killed)hooks.news?.({shooter:by,target,part,...how});
      }
    }
    /** Whose guns, ammunition and the like go out in this snapshot: the receiver's own, one other's in turn, and
     *  those of anyone whose guns have just changed. See brief() in net-snapshot.js. */
    fullFor(to){
      const {ids,core}=this,others=ids.filter(id=>id!==to),turn=others[Math.floor(core.tick/LAG.snapshotTicks)%others.length];
      return id=>{
        const p=core.players[id],key=[p.guns,p.kit,p.skins].join('|'),look=this.looks[id]??={key,at:-Infinity};
        if(look.key!==key){look.key=key;look.at=core.tick;}
        return id===to||id===turn||core.tick-look.at<LOOK_TICKS;
      };
    }
    sendSnapshots(){for(const id of this.clients)this.send('snapshot',{snapshot:this.snapshot(id)},id);}
    /** The match as sent to one joining player: their own motion exact, and others' shots. */
    snapshot(to=this.clients[0]){
      // Transport-only quantization: authoritative simulation and hitboxes retain
      // full precision. MoQ Latest has a strict 1024-byte compressed object cap.
      // `remote` duplicates players.p2; dropping it pays for the exact motion.
      const {core}=this,{remote,...world}=core.snapshot(),shots=(this.many?this.ids.filter(id=>id!==to):[this.host]).flatMap(id=>this.recentShots[id].at(core.tick))
        .sort((a,b)=>a.tick-b.tick).slice(-MAX_SHOTS),items=this.items.list();
      if(this.ids.length>NetSnapshot.FULL_UP_TO)world.players=NetSnapshot.brief(world,this.fullFor(to)).players;
      return NetSnapshot.compact({...world,ackSeq:core.lastConsumedSeq[to],matchRevision:this.matchRevision,
        time:core.matchTicks/60,kills:0,ai:[],matchId:this.matchId,over:core.state==='finished',
        win:this.mode==='pvp'&&core.leaders().includes(this.host),...(shots.length?{shots}:{}),...(this.stood.size?{standIns:this.ids.filter(id=>this.stood.has(id))}:{}),...(this.stood.has(to)?{ackSeq:-1}:{}),...(items.length?{items}:{}),...(this.broken.mask()?{broken:this.broken.mask()}:{}),...(['lobby','countdown'].includes(core.state)?this.roll():{}),...this.hooks.world?.(core)},{exactPlayer:to});
    }
  }
  return Object.freeze({HostMatch,playerActor});
});
