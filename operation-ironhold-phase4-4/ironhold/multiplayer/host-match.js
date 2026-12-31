/* The host's side of a match: both players, shots, damage, score and the
 * messages to the joining player. It knows nothing about drawing, so it runs
 * either in the page's drawing loop or in a background worker (host-worker.js).
 */
(function(root,factory){
  const dep=(name,file)=>typeof module==='object'&&module.exports?require(file):root[name];
  const api=factory(dep('IronholdDuo','./duo-core.js'),dep('IronholdHits','./hit-authority.js'),
    dep('IronholdAccuracy','./weapon-accuracy.js'),dep('IronholdNetSnapshot','./net-snapshot.js'),
    dep('IronholdRepeat','./shot-repeat.js'),dep('IronholdLink','./link-health.js'),
    dep('IronholdRemoteShots','./remote-shots.js'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdHostMatch=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Duo,Hits,Accuracy,NetSnapshot,Repeat,Link,RemoteShots){
  'use strict';
  const IDS=['p1','p2'],LAG=Hits?.LAG_COMPENSATION;
  function playerActor(id,p,team){const height=p.crouch?1.08:1.72;
    return {id,kind:'player',team,alive:p.alive,lifeId:p.lifeId,
      eye:{x:p.x,y:p.y+height*.92,z:p.z},hitboxes:p.alive?[
        {part:'head',center:{x:p.x,y:p.y+height-.13,z:p.z},half:{x:.19,y:.17,z:.20}},
        // Crouched, the body and legs fold up below the head, as the soldier does.
        ...(p.crouch?[{part:'body',center:{x:p.x,y:p.y+.57,z:p.z},half:{x:.30,y:.21,z:.23}},
          {part:'legs',center:{x:p.x,y:p.y+.175,z:p.z},half:{x:.24,y:.185,z:.22}}]:
        [{part:'body',center:{x:p.x,y:p.y+height*.63,z:p.z},half:{x:.30,y:.33,z:.23}},
          {part:'legs',center:{x:p.x,y:p.y+.42,z:p.z},half:{x:.24,y:.43,z:.22}}])]:[]};
  }
  /* hooks, all optional:
   *   stepWorld()               advance the enemies, once per tick
   *   actors()                  enemies' hitboxes
   *   hitActor(id,pellet,aim)   damage an enemy; true if it counted
   *   hit({part,seq,killed,target}) the host player's shot landed
   *   hurt({part,seq,killed,from}) the host player was hit, from that spot
   *   shot(shot)                the joining player fired; see remote-shots.js
   *   world(core)               extra snapshot fields
   *   ticked(core)              after each tick, before its snapshot is sent
   *   state(core)               the match changed state
   *   finished(core)            once, when the match ends                        */
  class HostMatch{
    constructor({mode,env,weapons,worldRayDistance,send,hooks={},bufferHost=false}){
      Object.assign(this,{bufferHost,mode,env,weapons,worldRayDistance,send,hooks});
      this.link=new Link.LinkHealth();
      this.connected=false;this.lastReceived=0;this.lastPing=0;this.pingSeq=0;this.rtt=0;
      this.reset({matchId:null,matchRevision:0,announce:false});this.ready=false;
    }
    reset({matchId,matchRevision,announce=true}){
      this.link.clear();this.ready=true;this.connected=false;this.ended=false;this.lastState='lobby';this.localSeq=0;
      this.shotQueue=[];this.shotInbox=new Repeat.Inbox();this.recentShots=new RemoteShots.Recent();this.localShotSeq=0;this.matchId=matchId;this.matchRevision=matchRevision;
      this.core=new Duo.DuoHost({mode:this.mode,bufferInputs:true,bufferHost:this.bufferHost,...this.env});
      this.history=new Hits.HitHistory({maxHistoryTicks:LAG.maxHistoryTicks});
      this.shots=new Hits.ShotAuthority({history:this.history,mode:this.mode,tickRate:60,maxRewindTicks:LAG.maxRewindTicks,
        weapons:this.weapons.map(w=>({id:w.id,rpm:w.rpm,range:w.range,damage:w.damage,
          headMult:w.headMult,pellets:w.pellets,magSize:w.magSize,spreadRadians:w.spreadBase,
          falloffStart:w.falloffStart,falloffRange:w.falloffRange,falloffMin:w.falloffMin})),
        worldRayDistance:this.worldRayDistance});
      this.accuracy={};
      for(const id of IDS){this.accuracy[id]=new Accuracy.AccuracyTracker(this.weapons);
        this.shots.admit('local-'+id,id,'rifle');}
      // prompt any already-started client to advertise readiness again
      if(announce)this.send('ack',{matchId,matchRevision});
    }
    setReady(){this.core.setReady('p1');}
    /** view: the tick the host player's screen was showing, if it runs behind. */
    fire({seq,aim,weapon,view}){
      if(this.shotQueue.length>=64){this.localShotSeq=seq;return;}
      this.shotQueue.push({id:'p1',seq,aim,weapon,view,
        receivedTick:this.core.tick,afterSeq:this.core.lastSeq.p1,lifeId:this.core.players.p1.lifeId});
    }
    /** End the match for both players. */
    end(win){this.core.finish('completed');
      this.send('match-end',{win,matchId:this.matchId,score:{...this.core.score}});}
    receive(m,now){
      const core=this.core,playing=core.state==='playing';
      if(m.type==='hello'||m.type==='ready'){
        this.connected=true;this.lastReceived=now;
        const ack={matchId:this.matchId,matchRevision:this.matchRevision};
        if(m.type==='ready'&&m.matchId===this.matchId&&m.revision===1){
          core.setReady('p2');ack.readyRevision=m.revision;
        }
        this.send('ack',ack);
      }else if(!this.connected)return;
      else if(m.type==='input'&&m.matchId===this.matchId&&playing){
        this.lastReceived=now;
        for(const c of m.prev||[])core.accept(c,'p2');
        core.accept(m.input,'p2');
        for(const shot of m.shots||[])this.receiveShot(shot);
      }else if(m.type==='shot'&&m.matchId===this.matchId&&playing&&Number.isSafeInteger(m.seq)&&m.seq>=0){
        this.lastReceived=now;
        this.receiveShot(m);
      }else if(m.type==='ping'&&Number.isSafeInteger(m.nonce)){
        this.lastReceived=now;this.send('pong',{nonce:m.nonce});
      }else if(m.type==='pong'&&Number.isSafeInteger(m.nonce)&&m.nonce===this.pingSeq){
        const took=Math.max(0,now-this.lastPing);
        this.rtt=Math.min(500,this.rtt?this.rtt*.8+took*.2:took);
      }
    }
    /** Queue a shot from the joining player, once however many copies arrive. */
    receiveShot(m){
      const {core}=this;
      if(this.shotQueue.length>=64||!this.weapons.some(w=>w.id===m.weapon)||!this.shotInbox.isNew(m.seq))return;
      // A shot held up by a dropout is too old to be fair.
      if(m.after<core.lastConsumedSeq.p2-30)return;
      // Wait for the movement sent before the shot, but not for a made-up later one.
      const afterSeq=Number.isSafeInteger(m.after)?Math.min(m.after,core.lastSeq.p2+4):core.lastSeq.p2;
      this.shotQueue.push({id:'p2',seq:m.seq,weapon:m.weapon,aim:m.aim,view:m.view,
        receivedTick:core.tick,afterSeq,lifeId:core.players.p2.lifeId});
    }
    /** Pings and dropouts, called often. Returns 'lost', 'resumed' or ''. While
     *  link.waiting, call this but not tick(): the match is frozen. */
    service(now,elapsedMs){
      const {core,link}=this;
      const change=link.update({active:!this.ended&&core.state==='playing',quietMs:now-this.lastReceived,frameMs:elapsedMs});
      if(change==='lost')core.finish('peer-disconnected');
      // The joining player sends nothing else during the countdown.
      const every=link.waiting||core.state==='countdown'?Link.LINK.pingMs:1000;
      if(this.connected&&now-this.lastPing>every){this.lastPing=now;this.send('ping',{nonce:++this.pingSeq});}
      return change;
    }
    /** A numbered command from a page that predicts the host player's movement. */
    hostInput(input){if(this.core.state==='playing')this.core.accept(input,'p1');}
    /** One 60th of a second. input is the host player's command, without a seq;
     *  leave it out when commands come through hostInput(). */
    tick(input){
      const {core,shots,mode,hooks}=this;
      if(this.ready&&input)core.accept({...input,seq:++this.localSeq},'p1');
      core.step();
      if(core.state==='playing'){
        hooks.stepWorld?.();
        this.history.record(core.tick,[playerActor('p1',core.players.p1,'allies'),
          playerActor('p2',core.players.p2,mode==='pvp'?'opponents':'allies'),...(hooks.actors?.()||[])]);
        for(const id of IDS){
          const peer=shots.peers.get('local-'+id),p=core.players[id],weapon=this.weapons[p.weapon].id;
          if(peer.weaponId!==weapon||(!p.reloadUntil&&p.mag>peer.mag))shots.hostEquip('local-'+id,weapon,p.mag);
          this.accuracy[id].step(p,core.lastCommand[id]?.ads,core.tick,Duo.DT);
        }
        this.resolveShots();
        for(const id of IDS){
          const p=core.players[id];p.mag=shots.peers.get('local-'+id).mag;p.inventory[p.weapon].mag=p.mag;
        }
      }else if(this.shotQueue.length&&core.state==='finished')this.shotQueue=[];
      hooks.ticked?.(core);
      const changed=core.state!==this.lastState;
      if(core.tick%LAG.snapshotTicks===0||changed)this.send('snapshot',{snapshot:this.snapshot()});
      if(changed){this.lastState=core.state;hooks.state?.(core);}
      if(core.state==='finished'&&!this.ended){this.ended=true;hooks.finished?.(core);}
    }
    resolveShots(){
      // Consume bounded, authenticated-intent *test* queue. In real MoQ the peer id
      // MUST come from a cryptographically admitted transport session.
      const {core,mode,hooks,shots}=this;
      for(const req of this.shotQueue.splice(0,16)){
        const id=req.id,p=core.players[id],waited=core.tick-req.receivedTick;
        // Movement sent before the shot may still be queued. Play it first, so the
        // shot leaves from where the shooter stood, and rewind by the extra wait.
        if(req.afterSeq>core.lastConsumedSeq[id]&&waited<9){this.shotQueue.push(req);continue;}
        // Frames and packets bunch shots up by a tick or two. Hold one that is early
        // rather than lose it; the gun still can't fire faster than its rate.
        if(shots.peers.get('local-'+id).nextFireTick>core.tick&&waited<9&&p?.alive&&req.lifeId===p.lifeId&&
          !p.reloadUntil&&req.weapon===this.weapons[p.weapon].id){this.shotQueue.push(req);continue;}
        if(id==='p1')this.localShotSeq=req.seq;
        if(!p?.alive||core.state!=='playing')continue;
        // Never carry a queued shot over a respawn or an excessive authority delay.
        if(req.lifeId!==p.lifeId||waited>9||p.reloadUntil||core.tick<p.switchUntil||req.weapon!==this.weapons[p.weapon].id)continue;
        // Aim as fired, including recoil and scope sway. Older senders fall back to look angles.
        const aim=req.aim||{x:-Math.sin(p.yaw)*Math.cos(p.pitch),
          y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)};
        // Judge each shot against what its shooter saw: the network and display
        // delay for the joining player, only the display delay for the host.
        const estimate=id==='p1'?0:this.rtt+Math.max(0,waited-1)*1000/60+LAG.interpolationMs;
        const shot=this.shots.receive('local-'+id,{seq:req.seq,aim},
          {nowTick:core.tick,interpolationMs:Math.min(500,Hits.shownDelayMs(core.tick,req.view,estimate,
            {trustMs:id==='p1'?250:LAG.viewTrustMs})),
            spreadRadians:this.accuracy[id].spread(p)});
        if(shot.status!=='fired')continue;
        const spread=this.accuracy[id].spread(p);
        this.accuracy[id].fired(p);core.endProtection(id);
        p.mag=shot.remainingMag;p.inventory[p.weapon].mag=p.mag;
        const from=playerActor(id,p).eye;
        const seen=RemoteShots.describe({tick:core.tick,seq:req.seq,weapon:req.weapon,from,aim,spread,pellets:shot.pellets});
        if(id==='p1')this.recentShots.add(seen);else hooks.shot?.(seen);
        for(const pellet of shot.pellets){
          if(pellet.status!=='hit')continue;
          const target=pellet.targetId;let hit=false,killed=false;
          if(mode==='pvp'&&IDS.includes(target)){
            hit=core.damage(target,pellet.damage,id);killed=hit&&!core.players[target].alive;
            if(hit&&target==='p1')hooks.hurt?.({part:pellet.part,seq:req.seq,killed,from});
          }else if(mode==='coop'&&target.startsWith('ai-')){
            const result=hooks.hitActor?.(target,pellet,aim);hit=!!result;killed=!!result?.killed;
          }
          if(!hit)continue;
          this.send('hit-confirmed',{seq:req.seq,shooter:id,part:pellet.part,target,killed});
          if(id==='p1')hooks.hit?.({part:pellet.part,seq:req.seq,killed,target});
        }
      }
    }
    snapshot(){
      // Transport-only quantization: authoritative simulation and hitboxes retain
      // full precision. MoQ Latest has a strict 1024-byte compressed object cap.
      // `remote` duplicates players.p2; dropping it pays for p2's exact motion.
      const {core}=this,{remote,...world}=core.snapshot(),shots=this.recentShots.at(core.tick);
      return NetSnapshot.compact({...world,ackSeq:core.lastConsumedSeq.p2,matchRevision:this.matchRevision,
        time:core.matchTicks/60,kills:0,ai:[],matchId:this.matchId,over:core.state==='finished',
        win:core.score.p1>core.score.p2,...(shots.length?{shots}:{}),...this.hooks.world?.(core)},{exactPlayer:'p2'});
    }
  }
  return Object.freeze({HostMatch,playerActor});
});
