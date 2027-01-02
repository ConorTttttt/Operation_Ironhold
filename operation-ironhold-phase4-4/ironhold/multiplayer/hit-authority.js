/* Operation Ironhold: host-side 3D hitscan + bounded history. MIT.
 * Needs only materials.js, no DOM/Three.js/network. Works in Node and browsers.
 * Security boundary: ONLY the host may record snapshots, own loadout/state and
 * map authenticated peers to player IDs. This is not a host-cheat solution.
 */
(function (root, make) {
  const api = make(typeof require === 'function' && typeof module === 'object' ? require('./materials.js') : root.IronholdMaterials || root.window.IronholdMaterials);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.IronholdHits = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Materials) {
  'use strict';
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  const safeTick = n => Number.isSafeInteger(n) && n >= 0;
  const idOK = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s);
  const vecOK = v => v && finite(v.x) && finite(v.y) && finite(v.z) &&
    Math.abs(v.x) <= 100000 && Math.abs(v.y) <= 100000 && Math.abs(v.z) <= 100000;
  const qOK = q => q && [q.x,q.y,q.z,q.w].every(finite) &&
    Math.abs(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w-1) < 0.005;
  const V = v => ({x:v.x,y:v.y,z:v.z});
  const normalize = v => {
    if (!vecOK(v)) throw Error('invalid aim vector');
    const l = Math.hypot(v.x,v.y,v.z);
    if (l < 0.99 || l > 1.01) throw Error('aim direction must be unit length');
    return {x:v.x/l,y:v.y/l,z:v.z/l};
  };
  // Intermediate vectors (such as cross products and spread-adjusted rays)
  // are not unit length. Normalize them safely, but retain strict unit-length
  // validation for untrusted external aim inputs in receive().
  const normalizeComputed = v => {
    if (!vecOK(v)) throw Error('invalid computed direction');
    const l = Math.hypot(v.x,v.y,v.z);
    if (l < 1e-9) throw Error('degenerate computed direction');
    return {x:v.x/l,y:v.y/l,z:v.z/l};
  };
  const dot = (a,b) => a.x*b.x+a.y*b.y+a.z*b.z;
  const sub = (a,b) => ({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
  const addScaled = (a,b,t) => ({x:a.x+b.x*t,y:a.y+b.y*t,z:a.z+b.z*t});
  function boxCopy(b){
    if (!b || !vecOK(b.center) || !vecOK(b.half) ||
        ![b.half.x,b.half.y,b.half.z].every(n=>n>0&&n<=100) ||
        typeof b.part !== 'string' || !['head','chest','belly','arms','legs','body','cover'].includes(b.part) ||
        (b.rotation != null && !qOK(b.rotation))) throw Error('invalid hitbox');
    return Object.freeze({part:b.part, center:Object.freeze(V(b.center)), half:Object.freeze(V(b.half)),
      rotation:Object.freeze(b.rotation ? {...b.rotation} : {x:0,y:0,z:0,w:1})});
  }
  /* Where a soldier can be hit, measured from the drawn model (assets/characters/
   * soldier.js) holding a gun. Metres from the feet: right, up and forward, each
   * from..to, before turning with the soldier. The neck counts as head. */
  const BODY=Object.freeze({
    stand:[['head',-.13,.13,1.42,1.76,-.14,.14],['chest',-.21,.21,1.15,1.42,-.30,.15],['belly',-.21,.21,.85,1.15,-.22,.14],
      ['legs',-.22,.22,0,.85,-.22,.24],['arms',.14,.29,1.07,1.44,-.15,.15],['arms',-.29,-.12,1.15,1.44,-.02,.32],['arms',-.14,.24,1.17,1.43,.15,.56]],
    crouch:[['head',-.13,.13,.72,1.06,-.14,.14],['chest',-.22,.22,.45,.72,-.48,.02],['belly',-.24,.24,.30,.45,-.56,-.10],
      ['legs',-.42,.22,0,.42,-.54,.24],['arms',.13,.29,.38,.75,-.25,.02],['arms',-.29,-.12,.47,.74,-.12,.22],['arms',-.14,.24,.47,.71,.02,.50]]
  });
  /** Hitboxes, in the soldier's own space: -z is forward, as for the models. */
  const bodyShape=crouch=>BODY[crouch?'crouch':'stand'].map(([part,x0,x1,y0,y1,f0,f1])=>({part,
    center:{x:(x0+x1)/2,y:(y0+y1)/2,z:-(f0+f1)/2},half:{x:(x1-x0)/2,y:(y1-y0)/2,z:(f1-f0)/2}}));
  const SHAPES={stand:bodyShape(false),crouch:bodyShape(true)};
  /** A player's hitboxes in the world, turned the way they face. */
  function bodyBoxes(p){
    const yaw=p.yaw||0,s=Math.sin(yaw),c=Math.cos(yaw),rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
    return SHAPES[p.crouch?'crouch':'stand'].map(b=>({part:b.part,half:b.half,rotation,
      center:{x:p.x+b.center.x*c+b.center.z*s,y:p.y+b.center.y,z:p.z-b.center.x*s+b.center.z*c}}));
  }
  /** Which contact with one soldier counts: the nearest, but arms held in front of
   *  the head or body don't shield it. */
  function pickContact(contacts){
    let best=null;
    for(const c of contacts)if(!best||(best.part==='arms')!==(c.part==='arms')?!best||best.part==='arms':c.distance<best.distance)best=c;
    return best;
  }
  /** Damage by place. A gun with lowerMult uses it for everything but head and chest. */
  function partScale(w,part){
    if(part==='head')return w.headMult;
    if(w.lowerMult!==undefined&&(part==='belly'||part==='arms'||part==='legs'))return w.lowerMult;
    return part==='legs'?.78:1;
  }
  function actorCopy(a){
    if (!a || !idOK(a.id) || !['player','ai'].includes(a.kind) || !idOK(a.team) ||
        typeof a.alive !== 'boolean' || (a.lifeId !== undefined && !safeTick(a.lifeId)) || !vecOK(a.eye) ||
        !Array.isArray(a.hitboxes) || a.hitboxes.length>8 ||
        (a.alive && a.hitboxes.length===0)) throw Error('invalid actor');
    return Object.freeze({id:a.id, kind:a.kind, team:a.team, alive:a.alive,
      eye:Object.freeze(V(a.eye)), lifeId:a.lifeId??0, hitboxes:Object.freeze(a.hitboxes.map(boxCopy))});
  }
  /** Exact oriented-box raycast; quaternion represents model-to-world rotation. */
  function rayBox(origin, dir, box, maxDistance=Infinity) {
    if (!vecOK(origin) || !vecOK(dir) || !box || !vecOK(box.center) || !vecOK(box.half))
      throw Error('invalid ray or box');
    const q=box.rotation || {x:0,y:0,z:0,w:1};
    if (!qOK(q)) throw Error('invalid box orientation');
    // rotate by inverse unit quaternion into the box's local coordinate system
    const unrotate = p => {
      const x=-q.x,y=-q.y,z=-q.z,w=q.w;
      const tx=2*(y*p.z-z*p.y),ty=2*(z*p.x-x*p.z),tz=2*(x*p.y-y*p.x);
      return {x:p.x+w*tx+(y*tz-z*ty),y:p.y+w*ty+(z*tx-x*tz),z:p.z+w*tz+(x*ty-y*tx)};
    };
    const o=unrotate(sub(origin,box.center)), d=unrotate(dir);
    let enter=-Infinity, exit=Infinity;
    for (const k of ['x','y','z']) {
      const h=box.half[k];
      if (Math.abs(d[k]) < 1e-12) { if (o[k]<-h || o[k]>h) return Infinity; }
      else {
        const t1=(-h-o[k])/d[k],t2=(h-o[k])/d[k];
        enter=Math.max(enter,Math.min(t1,t2)); exit=Math.min(exit,Math.max(t1,t2));
      }
    }
    const t=enter>=0?enter:0;
    return exit>=t && t<=maxDistance ? t : Infinity;
  }
  class HitHistory {
    constructor({maxHistoryTicks=16}={}){
      if (!safeTick(maxHistoryTicks) || maxHistoryTicks<2 || maxHistoryTicks>300)
        throw Error('invalid history capacity');
      this.maxHistoryTicks=maxHistoryTicks;
      this.latestTick=-1; this.frames=new Map();
    }
    record(tick,actors,{dynamicCover=[]}={}){
      if (!safeTick(tick) || tick<=this.latestTick) throw Error('host ticks must increase');
      if (!Array.isArray(actors) || actors.length>128 || !Array.isArray(dynamicCover) || dynamicCover.length>512)
        throw Error('invalid host frame');
      const copied=actors.map(actorCopy);
      if (new Set(copied.map(x=>x.id)).size!==copied.length) throw Error('duplicate actor');
      this.frames.set(tick,Object.freeze({tick,actors:Object.freeze(copied),
        dynamicCover:Object.freeze(dynamicCover.map(boxCopy))}));
      this.latestTick=tick;
      for (const key of this.frames.keys()) if (key<tick-this.maxHistoryTicks) this.frames.delete(key);
    }
    get(tick){return this.frames.get(tick)||null;}
  }
  /* Shared by the client's presentation buffer and the host's hit checks, so the
   * two cannot drift apart. The host sends a snapshot every snapshotTicks (60 a
   * second). The buffer starts at interpolationMs, then fits itself to the
   * connection between minDelayMs and maxDelayMs. The rewind cap is 250 ms in all. */
  const LAG_COMPENSATION=Object.freeze({snapshotTicks:1,interpolationMs:75,minDelayMs:40,maxDelayMs:110,
    viewTrustMs:120,maxRewindTicks:15,maxHistoryTicks:18});
  /* How far behind the host a shooter's screen was. The shooter says which host tick
   * it was drawing (view, may be a fraction), which stays right when ping or the
   * buffer changes. The host only believes it near its own estimate, and
   * rewindTick() still applies the cap, so a false claim gains little. */
  function shownDelayMs(nowTick,view,estimateMs,{tickRate=60,trustMs=LAG_COMPENSATION.viewTrustMs}={}){
    if (!finite(view) || view<0) return estimateMs;
    return Math.max(0,estimateMs-trustMs,Math.min(estimateMs+trustMs,(nowTick-view)*1000/tickRate));
  }
  /* Where each pellet of a shot goes. The host decides hits with it, and the
   * shooter's page uses the same function to draw the same bullets at once. */
  function pelletDirections({seed=0x5eeda1,seq,playerId,aim,spread,pellets}){
    const dir=normalize(aim),out=[];
    for (let i=0;i<pellets;i++){
      // Host-owned deterministic pellet randomness; never take spread seed from clients.
      let s=(seed ^ Math.imul(seq+1,0x9e3779b9) ^ Math.imul(i+1,0x85ebca6b) ^
        [...playerId].reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,0))>>>0;
      const rnd=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};
      // Same distribution as the local renderer: single bullets favour the centre.
      const r=spread*(pellets>1?Math.sqrt(rnd()):rnd()),ang=2*Math.PI*rnd();
      let up=Math.abs(dir.y)<0.95?{x:0,y:1,z:0}:{x:1,y:0,z:0};
      const right=normalizeComputed({x:up.y*dir.z-up.z*dir.y,y:up.z*dir.x-up.x*dir.z,z:up.x*dir.y-up.y*dir.x});
      up={x:dir.y*right.z-dir.z*right.y,y:dir.z*right.x-dir.x*right.z,z:dir.x*right.y-dir.y*right.x};
      out.push(normalizeComputed({x:dir.x+r*(Math.cos(ang)*right.x+Math.sin(ang)*up.x),
        y:dir.y+r*(Math.cos(ang)*right.y+Math.sin(ang)*up.y),
        z:dir.z+r*(Math.cos(ang)*right.z+Math.sin(ang)*up.z)}));
    }
    return out;
  }
  /* A remote shooter sees the world one downstream trip plus the interpolation
   * delay late, and the shot takes one upstream trip back: a full RTT in all. */
  function rewindTick(nowTick,smoothedRttMs=0,interpolationMs=0,{tickRate=30,maxRewindTicks=6}={}){
    if (!safeTick(nowTick) || !finite(smoothedRttMs) || smoothedRttMs<0 || smoothedRttMs>5000 ||
      !finite(interpolationMs) || interpolationMs<0 || interpolationMs>500 ||
      !safeTick(tickRate) || tickRate<1 || tickRate>240 ||
      !safeTick(maxRewindTicks) || maxRewindTicks>30) throw Error('invalid timing');
    const totalMs=smoothedRttMs+interpolationMs;
    return Math.max(0,nowTick-Math.min(maxRewindTicks,Math.round(totalMs*tickRate/1000)));
  }
  function rayObstacles(origin,dir,boxes,range){
    let distance=Infinity;
    for (const b of boxes) distance=Math.min(distance,rayBox(origin,dir,b,range));
    return distance;
  }
  /** Returns the closest ray contact. Friendly bodies block the ray but take no damage.
   *  bulletThrough (see bulletLook in map-collision.js) lists what is in the way, and pierce is the
   *  force to go through it. flesh is the share of that force which comes out behind a person. `left` is
   *  the share of the damage that reached the target, `wall` is true if it came through cover, `beyond` the people hit behind them, `reach` how
   *  far the bullet got, and `passed` the cover it went through, in order, as in materials.js. */
  function resolveRay({history,nowTick,targetTick,shooterId,dir,range,mode='coop',
    staticCover=[],worldRayDistance=null,bulletThrough=null,pierce=0,flesh=0}={}){
    if (!(history instanceof HitHistory) || !safeTick(nowTick) || nowTick!==history.latestTick ||
       !safeTick(targetTick) || targetTick>nowTick || !idOK(shooterId) ||
       !finite(range) || range<=0 || range>1000 || !['coop','pvp'].includes(mode) ||
       !Array.isArray(staticCover) || staticCover.length>10000 ||
       (worldRayDistance!==null && typeof worldRayDistance !== 'function') ||
       (bulletThrough!==null && typeof bulletThrough !== 'function') || !finite(pierce) || pierce<0 || !finite(flesh) || flesh<0 || flesh>1) throw Error('invalid shot');
    const d=normalize(dir), current=history.get(nowTick), past=history.get(targetTick);
    if (!current || !past) return Object.freeze({status:'no-history',targetId:null});
    const shooter=current.actors.find(a=>a.id===shooterId && a.kind==='player' && a.alive);
    if (!shooter) return Object.freeze({status:'invalid-shooter',targetId:null});
    const nowById=new Map(current.actors.map(a=>[a.id,a]));
    const origin=shooter.eye;
    const reached=[]; // each soldier the ray meets, with every box it crosses
    for (const a of past.actors) {
      if (a.id===shooterId || !a.alive || !nowById.get(a.id)?.alive ||
          a.lifeId !== nowById.get(a.id)?.lifeId ||
          (mode==='pvp' && a.kind!=='player') || (mode==='coop' && a.kind==='ai' && a.team===shooter.team)) continue;
      const contacts=a.hitboxes.map(b=>({part:b.part,distance:rayBox(origin,d,b,range)})).filter(c=>c.distance<=range);
      if (contacts.length) reached.push({a,contacts});
    }
    let block=rayObstacles(origin,d,staticCover,range);
    block=Math.min(block,rayObstacles(origin,d,past.dynamicCover,range));
    // Dynamic cover in the current world can also block a shot: no shooting
    // through a door that is now closed, even if it was open in the rewind frame.
    block=Math.min(block,rayObstacles(origin,d,current.dynamicCover,range));
    let cover=[];
    if (bulletThrough) cover=bulletThrough(origin,d,range,pierce);
    else if (worldRayDistance) {
      const measured=worldRayDistance(origin,d,range);
      if (measured!==Infinity && (!finite(measured) || measured<0 || measured>range+1e-5))
        throw Error('untrusted obstruction distance');
      block=Math.min(block,measured);
    }
    if (block<=range) cover=[...cover,{matter:'solid',in:block,out:Infinity}].sort((a,b)=>a.in-b.in);
    // Only what is in front of cover counts, so an arm past a corner can still be hit.
    const most=Materials.travel(cover,pierce).stop, bodies=[];
    for (const {a,contacts} of reached){
      const open=contacts.filter(c=>c.distance<most);
      if (!open.length) continue;
      const friendly=a.team===shooter.team;
      bodies.push({near:Math.min(...open.map(c=>c.distance)),targetId:a.id,...pickContact(open),kind:a.kind,friendly});
    }
    // Nobody is hit behind someone nearer, unless the bullet comes out of them. Teammates stop it.
    bodies.sort((a,b)=>a.near-b.near);
    let at=0;
    const flight=Materials.fly(cover,bodies.map(b=>({in:at=Math.max(at,b.distance),share:b.friendly?0:flesh,hit:b})),pierce);
    const reach=Math.min(flight.stop,range),passed=flight.passed;
    if (!flight.met.length) return Object.freeze(flight.by
      ?{status:'blocked',targetId:null,distance:reach,reach,passed,end:addScaled(origin,d,reach),rewindTick:targetTick}
      :{status:'miss',targetId:null,distance:range,reach:range,passed,end:addScaled(origin,d,range),rewindTick:targetTick});
    const [first,...beyond]=flight.met.map(({hit:{near,...b},had})=>({...b,status:b.friendly?'friendly-blocked':'hit',
      left:had,wall:Materials.hidden(passed,b.distance),end:addScaled(origin,d,b.distance)}));
    return Object.freeze({...first,reach,passed,beyond:beyond.filter(b=>b.status==='hit'),rewindTick:targetTick});
  }
  /** This state object is private to the trusted match process, NEVER to the renderer. */
  class ShotAuthority {
    constructor({history,mode='coop',tickRate=30,maxRewindTicks=6,weapons,staticCover=[],worldRayDistance=null,bulletThrough=null,
      seed=0x5eeda1}={}){
      if (!(history instanceof HitHistory) || !['coop','pvp'].includes(mode) || !safeTick(tickRate) || tickRate<1 || tickRate>240 ||
          !safeTick(maxRewindTicks) || maxRewindTicks>history.maxHistoryTicks || !Array.isArray(weapons) ||
          !weapons.length || weapons.length>12 || !safeTick(seed)) throw Error('invalid host config');
      this.history=history;this.mode=mode;this.tickRate=tickRate;
      this.maxRewindTicks=maxRewindTicks;this.staticCover=staticCover;this.worldRayDistance=worldRayDistance;this.bulletThrough=bulletThrough;
      this.weaponDefs=new Map();this.peers=new Map();this.seed=seed>>>0;this.eventId=0;
      for (const w of weapons) {
        if (!idOK(w.id) || this.weaponDefs.has(w.id) || ![w.rpm,w.range,w.damage,w.headMult,w.pellets,w.magSize].every(finite) ||
            w.rpm<30 || w.rpm>3000 || w.range<=0 || w.range>1000 || w.damage<0 || w.damage>500 ||
            w.headMult<1 || w.headMult>10 || !Number.isInteger(w.pellets) || w.pellets<1 || w.pellets>32 ||
            !Number.isInteger(w.magSize) || w.magSize<1 || w.magSize>500 ||
            !finite(w.spreadRadians) || w.spreadRadians<0 || w.spreadRadians>0.5 ||
            (w.flesh!==undefined && (!finite(w.flesh) || w.flesh<0 || w.flesh>1)) ||
            (w.pierce!==undefined && (!finite(w.pierce) || w.pierce<0 || w.pierce>100)) ||
            (w.lowerMult!==undefined && (!finite(w.lowerMult) || w.lowerMult<0 || w.lowerMult>1)) ||
            (w.falloffStart!==undefined && (!finite(w.falloffStart) || w.falloffStart<0 || w.falloffStart>1000 ||
              !finite(w.falloffRange) || w.falloffRange<=0 || w.falloffRange>1000 ||
              !finite(w.falloffMin) || w.falloffMin<0 || w.falloffMin>1))) throw Error('invalid weapon spec');
        this.weaponDefs.set(w.id,Object.freeze({...w}));
      }
    }
    /** Host-side admission hook: caller MUST cryptographically bind peerId and playerId. */
    admit(peerId,playerId,weaponId){
      if (!idOK(peerId)||!idOK(playerId)||!this.weaponDefs.has(weaponId)||this.peers.has(peerId)||
          [...this.peers.values()].some(v=>v.playerId===playerId)) throw Error('invalid admission');
      const w=this.weaponDefs.get(weaponId);
      this.peers.set(peerId,{playerId,weaponId,def:w,mag:w.magSize,lastSeq:-1,nextFireTick:0});
    }
    revoke(peerId){this.peers.delete(peerId);}
    /** Weapon selection and refill MUST be validated by authoritative game rules.
     *  changed: the numbers that attachments change on it. */
    hostEquip(peerId,weaponId,mag,changed=null){
      const p=this.peers.get(peerId),known=this.weaponDefs.get(weaponId),w=known&&changed?{...known,...changed}:known;
      if (!p || !w || !Number.isInteger(mag) || mag<0 || mag>w.magSize) throw Error('invalid equip');
      p.weaponId=weaponId;p.def=w;p.mag=mag;p.nextFireTick=0;
    }
    receive(peerId,intent,{nowTick,smoothedRttMs=0,interpolationMs=0,spreadRadians=null}={}) {
      // spreadRadians is host-computed (scope, stance, bloom), never a client claim.
      if (spreadRadians!==null && (!finite(spreadRadians) || spreadRadians<0 || spreadRadians>0.5)) throw Error('invalid host spread');
      const p=this.peers.get(peerId);
      if (!p) return {status:'not-admitted'};
      const keys=['seq','aim'];
      if (!intent || typeof intent!=='object' || Array.isArray(intent) ||
          Object.keys(intent).some(k=>!keys.includes(k)) ||
          !safeTick(intent.seq)) return {status:'invalid-input'};
      let aim;
      try {aim=normalize(intent.aim);}catch(_){return {status:'invalid-aim'};}
      if (!safeTick(nowTick) || nowTick!==this.history.latestTick) return {status:'invalid-host-tick'};
      if (intent.seq<=p.lastSeq) return {status:'replayed'};
      // Sequence consumed regardless of ammo/cooldown: repeated intents cannot later fire.
      p.lastSeq=intent.seq;
      const frame=this.history.get(nowTick);
      if (!frame?.actors.some(a=>a.id===p.playerId && a.alive && a.kind==='player'))
        return {status:'shooter-not-alive'};
      if (nowTick<p.nextFireTick) return {status:'cooldown'};
      if (p.mag===0) return {status:'empty-mag'};
      let tick;
      try {tick=rewindTick(nowTick,smoothedRttMs,interpolationMs,
        {tickRate:this.tickRate,maxRewindTicks:this.maxRewindTicks});}
      catch (_) {return {status:'invalid-timing'};}
      const w=p.def;
      if (!this.history.get(tick)) return {status:'no-history'};
      p.mag--;
      // Preserve fractional shot scheduling (760 RPM at 60 Hz = 4.73684 ticks),
      // instead of rounding every shot to 5 ticks (~720 RPM). Never catch up
      // after an idle interval or accept multiple shots at one simulation tick.
      const interval=60*this.tickRate/w.rpm;
      // Sub-tick credit (<1 tick) is retained, but missing multiple ticks does
      // not accumulate a burst of catch-up shots after a paused connection.
      p.nextFireTick=(nowTick-p.nextFireTick>1?nowTick:p.nextFireTick)+interval;
      const shots=[];
      for (const direction of pelletDirections({seed:this.seed,seq:intent.seq,playerId:p.playerId,aim,
        spread:spreadRadians??w.spreadRadians,pellets:w.pellets})){
        const r=resolveRay({history:this.history,nowTick,targetTick:tick,shooterId:p.playerId,
          dir:direction,range:w.range,mode:this.mode,staticCover:this.staticCover,
          worldRayDistance:this.worldRayDistance,bulletThrough:this.bulletThrough,pierce:w.pierce??0,flesh:w.flesh??0});
        const hurt=h=>{
          if (h.status!=='hit') return 0;
          const falloff=w.falloffStart===undefined?1:Math.max(w.falloffMin??0.2,
            Math.min(1,1-Math.max(0,h.distance-w.falloffStart)/w.falloffRange));
          return w.damage*partScale(w,h.part)*falloff*h.left;
        };
        shots.push({...r,damage:hurt(r),beyond:(r.beyond||[]).map(b=>({...b,damage:hurt(b)}))});
      }
      // Damage is proposed, not applied. The authoritative world must consume these
      // events through its own damage/armor/score/death functions exactly once.
      return {status:'fired',eventId:++this.eventId,playerId:p.playerId,weaponId:p.weaponId,
        seq:intent.seq,nowTick,rewindTick:tick,remainingMag:p.mag,pellets:shots};
    }
  }
  return Object.freeze({bodyShape,bodyBoxes,pickContact,partScale,HitHistory,ShotAuthority,resolveRay,rayBox,rewindTick,shownDelayMs,pelletDirections,LAG_COMPENSATION});
});
