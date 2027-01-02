/* Operation Ironhold 3.5: shared fixed-tick player physics and match rules.
 * Pure JS: a PORTABLE REFERENCE MODEL, not a secure authority while run in a tab.
 * Every player must use this same code path. No renderer-owned hit decisions.
 */
(function (root, factory) {
  const dep=(name,file)=>typeof module==='object'&&module.exports?require(file):root[name];
  const api=factory(dep('IronholdArsenal','./arsenal.js'),dep('IronholdItems','./items.js'),dep('IronholdSkins','./gun-skins.js'),dep('IronholdDrops','./drops.js'),dep('IronholdModes','./modes.js'),dep('IronholdSurvival','./survival.js'),dep('IronholdMelee','./melee.js'));
  if(typeof module==='object' && module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdDuo=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Arsenal,Items,Skins,Drops,Modes,Survival,Melee){
  'use strict';
  const DT=1/60, RATE=60, MAX_PLAYERS=8; // a mode says how many it takes: most, in modes.js
  /* How long anyone can sprint, in steps: 6 s from fresh, back in 5 s of not sprinting. Run
   * right out of breath and there is no sprinting for 1.25 s, which still leaves 1.5 s' worth.
   * p.wind is what is left. Out of breath it counts up from -TIRED, so one number holds both. */
  const WIND=Object.freeze({MAX:1800,RUN:5,REST:6,TIRED:450});
  const windLeft=p=>(p.wind<0?p.wind+WIND.TIRED:p.wind)/WIND.MAX;
  /* A slide: crouch while sprinting. A push past sprinting speed that dies down, a little slower
   * than sprinting on average, so it is for getting low and getting away, not for travelling.
   * p.slide counts down the steps left; -1 is asked for in the air, to start on landing. */
  const SLIDE=Object.freeze({TICKS:42,WIND:300,FAST:10.4,END:4.4,START:.72,STEER:11,STOP:2});
  const finite=Number.isFinite, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const PI=Math.PI;
  const cfg=Object.freeze({walk:4.9,sprint:7.9,crouch:2.35,aimSpeed:.6,accel:64,airAccel:11,
    brake:25,friction:11.5,gravity:-19.5,jump:6.95,doubleJump:6.05,
    radius:.36,standHeight:1.72,crouchHeight:1.08,crawlHeight:.62,crawl:1.5,edge:.8, // edge: how near the end of the map anyone gets
    vault:1.4,reach:1.95,stepDown:.4,landingPress:.15,
    inputTimeout:15,respawnTicks:180,matchTicks:10800});
  const WEAPON_LOADOUT=Object.freeze([
    Object.freeze({id:'rifle',magSize:30,reserve:210,reloadTicks:129,drawTicks:40}),
    Object.freeze({id:'shotgun',magSize:8,reserve:48,reloadTicks:165,drawTicks:53}),
    Object.freeze({id:'pistol',magSize:15,reserve:90,reloadTicks:93,drawTicks:18}),
    Object.freeze({id:'sniper',magSize:5,reserve:25,reloadTicks:186,drawTicks:78})
  ]);
  /* Every gun by its number: the standard four, then the ones in arsenal.js. */
  const GUNS=Object.freeze([...WEAPON_LOADOUT,...Arsenal.NEW_GUNS.map(g=>Object.freeze({id:g.id,magSize:g.magSize,reserve:g.reserve,
    reloadTicks:Math.ceil(g.reloadTime*RATE-1e-6),drawTicks:Math.ceil((g.drawTime+Arsenal.STOW)*RATE-1e-6)}))]);
  /** The gun a player has in hand, or has on another key. `weapon` is always the key, 0 to 3. */
  const fit=Arsenal.fitter(GUNS);
  const gunOf=(p,weapon=p.weapon)=>fit(p.guns?p.guns[weapon]:weapon,Arsenal.fitInHand(p,weapon));
  /* Gun game: every player climbs the same ladder, every gun there is, and wins with the knife.
   * A player's gun follows from their kills alone, so nothing extra is sent. Easiest to hardest, by kind:
   * automatics, shotguns, single shots from far away, pistols. */
  const KILLS_PER_GUN=1,LADDER=Object.freeze(['rifle','mp5','wr62','uzi','shotgun','ds12','ar10','sniper','sa8','pistol','q9','h50'].map(id=>Arsenal.IDS.indexOf(id)));
  /** What lies on the four keys at each step: the newest gun of the ladder on its own key, and the standard one on a key
   *  that hasn't had its turn. So only one gun changes at a time. */
  const LADDER_KEYS=LADDER.reduce((all,n)=>{const four=[...(all.at(-1)||Arsenal.DEFAULT)];four[Arsenal.slotOf(n)]=n;all.push(Object.freeze(four));return all;},[]);
  const RULES=Object.freeze({
    duel:Object.freeze({winKills:10,matchTicks:cfg.matchTicks,respawnTicks:cfg.respawnTicks,overtimeTicks:0,ladder:null}),
    gungame:Object.freeze({winKills:LADDER.length*KILLS_PER_GUN+1,matchTicks:18000,respawnTicks:120,overtimeTicks:3600,
      ladder:LADDER,killsPerGun:KILLS_PER_GUN}),
    // The modes with rules of their own: see modes.js.
    ...Object.fromEntries(Modes.LIST.filter(m=>m.play).map(m=>[m.id,Object.freeze({...m.play,ladder:null,squad:m.sides==='squad'})]))
  });
  /** The points that win: a side of two needs twice the kills, but a mode's own points are for the side. */
  const scoreLimitOf=(rules,teams,count)=>RULES[rules].limit!==undefined?RULES[rules].limit??Infinity:RULES[rules].winKills*(teams?Math.ceil(count/2):1);
  const ladderStep=(kills,rules)=>Math.min(rules.ladder.length-1,Math.floor(kills/rules.killsPerGun));
  /** The number of the gun a player with this many kills carries. */
  const ladderGun=(kills,rules=RULES.gungame)=>rules.ladder[ladderStep(kills,rules)];
  /** Whether a player with this many kills has finished the guns: p.blade, when only the knife works. */
  const onKnife=(kills,rules)=>!!rules.ladder&&kills>=rules.ladder.length*rules.killsPerGun;
  const allowed=['seq','forward','strafe','yaw','pitch','sprint','crouch','jump','reload','weapon','jumpPress','reloadPress','ads','heal','throwPress','knifePress','take','use'];
  function validateInput(c){
    if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!allowed.includes(k)))return false;
    if(!Number.isSafeInteger(c.seq)||c.seq<0 || !finite(c.forward)||Math.abs(c.forward)>1 ||
       !finite(c.strafe)||Math.abs(c.strafe)>1 || !finite(c.yaw)||Math.abs(c.yaw)>1e6 ||
       !finite(c.pitch)||Math.abs(c.pitch)>PI/2)return false;
    return ['sprint','crouch','jump','reload'].every(k=>typeof c[k]==='boolean') &&
      ['jumpPress','reloadPress','throwPress','knifePress'].every(k=>c[k]===undefined||(Number.isSafeInteger(c[k])&&c[k]>=0&&c[k]<=c.seq+1)) && ['ads','heal','use'].every(k=>c[k]===undefined||typeof c[k]==='boolean') && (c.take===undefined||(Number.isSafeInteger(c.take)&&c.take>=0)) && (c.weapon===undefined || (Number.isInteger(c.weapon)&&c.weapon>=0&&c.weapon<WEAPON_LOADOUT.length));
  }
  const zero=Object.freeze({seq:0,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false});
  /** guns: the four this player chose, by number. Left out for the standard four.
   *  kit: what is fitted to each. Left out when nothing is. */
  function createPlayer(x,z,guns=null,kit=null){const four=(guns||Arsenal.DEFAULT).map((n,i)=>fit(n,kit?kit[i]:0));return {x,y:0,z,yaw:0,pitch:0,vx:0,vy:0,vz:0,grounded:true,
    crouch:false,sprint:false,height:cfg.standHeight,jumpsLeft:1,prevJump:false,wind:WIND.MAX,slide:0,
    mantleT:0,mantleDur:0,mantleFrom:null,mantleTo:null,
    hp:100,armor:50,alive:true,lifeId:0,kills:0,deaths:0,weapon:0,
    inventory:four.map(w=>({mag:w.magSize,reserve:w.reserve})),
    mag:four[0].magSize,reserve:four[0].reserve,reloadUntil:0,reloadWeapon:-1,switchUntil:0,respawnAt:0,
    gear:0,grenades:0,medkits:0,throwAt:0,knifeAt:0,healT:0,...(guns&&{guns:[...guns]}),...(kit&&{kit:[...kit]})};}
  function saveAmmo(p){const slot=p.inventory[p.weapon];slot.mag=p.mag;slot.reserve=p.reserve;}
  function equip(p,weapon,tick){if(weapon===p.weapon)return false;
    // Mid-reload weapon switching cancels the unfinished reload without refilling.
    saveAmmo(p);p.reloadUntil=0;p.reloadWeapon=-1;p.weapon=weapon;
    const slot=p.inventory[weapon];p.mag=slot.mag;p.reserve=slot.reserve;
    p.switchUntil=tick+gunOf(p).drawTicks;return true;
  }
  /** Hands over a full gun that wasn't chosen. It still takes time to draw. */
  function giveGun(p,weapon,tick,drawn=false){
    const w=gunOf(p,weapon);
    p.reloadUntil=0;p.reloadWeapon=-1;p.weapon=weapon;p.mag=w.magSize;p.reserve=w.reserve;saveAmmo(p);
    p.switchUntil=drawn?0:tick+w.drawTicks;
  }
  /** Hands over the gun of the ladder that this player has come to. */
  function climbLadder(p,rules,tick,drawn){
    const four=LADDER_KEYS[ladderStep(p.kills,rules)];
    if(Arsenal.isDefault(four))delete p.guns;else p.guns=[...four];
    giveGun(p,Arsenal.slotOf(ladderGun(p.kills,rules)),tick,drawn);
  }
  function angleDelta(a,b){return Math.atan2(Math.sin(a-b),Math.cos(a-b));}
  /** Start climbing onto a ledge, if env.mantle finds one. dir: which way the player is pushing, or null. */
  function startClimb(p,env,dir,most){
    const ledge=env.mantle?.(p,dir,most);
    if(!ledge||![ledge.x,ledge.y,ledge.z].every(finite))return false;
    const rise=ledge.y-p.y;
    if(rise<.45||rise>most)return false;
    p.mantleFrom={x:p.x,y:p.y,z:p.z};p.mantleTo={x:ledge.x,y:ledge.y,z:ledge.z};
    // The speed stays in vx and vz through the climb: whoever keeps pushing runs on from the top.
    const along=dir?Math.max(0,p.vx*dir.x+p.vz*dir.z):0;
    p.vx=dir?dir.x*along:0;p.vz=dir?dir.z*along:0;p.vy=0;
    p.mantleDur=clamp(.26+rise*.13,.28,.55)*(1-.25*clamp(along/cfg.sprint,0,1));
    if(ledge.tuck){p.crouch=true;p.height=cfg.crouchHeight;}
    p.mantleT=Number.EPSILON;p.jumpsLeft=0;p.grounded=false;
    return true;
  }
  /** One step of a climb: up quickly, and forward without losing the run-up. */
  function climb(p,dt,pushing){
    p.mantleT+=dt;
    const t=clamp(p.mantleT/p.mantleDur,0,1),a=p.mantleFrom,b=p.mantleTo,X=b.x-a.x,Z=b.z-a.z,rise=b.y-a.y;
    const up=1-Math.pow(1-clamp(t*1.42,0,1),2),far=Math.hypot(X,Z)||1e-6;
    // Up to head height the body goes over as it rises. Anything taller is pulled up onto first.
    const wait=.3*clamp((rise-1)/.6,0,1),s=clamp((t-wait)/(1-wait),0,1);
    const pace=Math.min(2.4,Math.max(0,p.vx*X+p.vz*Z)/far*p.mantleDur/far),first=wait?0:pace;
    const on=s*s*(3-2*s)+first*s*(1-s)*(1-s)+pace*s*s*(s-1);
    p.x=a.x+X*on;p.z=a.z+Z*on;p.y=a.y+rise*up;
    if(t>=1){p.mantleT=0;p.grounded=true;p.jumpsLeft=1;if(!pushing)p.vx=p.vz=0;}
  }
  function movePlayer(p,c,env,dt=DT){
    if(!p.alive)return;
    // Follow the mouse exactly. The camera copies this yaw back, so limiting the
    // turn here would throw away mouse movement on every fast flick.
    p.yaw+=angleDelta(c.yaw,p.yaw);
    p.pitch=clamp(c.pitch,-PI/2+.02,PI/2-.02);
    const slowed=c.ads||c.heal; // hands on the sights, or on a medical kit
    // A pipe or another low place a map marks (see crawls in maps.js): whoever crouches there goes down on their belly, and can't slide or climb.
    const low=!!env.low?.(p);
    const ceiling=env.ceiling?env.ceiling(p.x,p.z,p.y+(low?cfg.crawlHeight:cfg.crouchHeight)):Infinity;
    const canStand=()=>ceiling-p.y>cfg.standHeight+.1&&(!env.fits||env.fits(p,cfg.standHeight));
    if(p.slide>0)p.slide=low?0:p.slide-1;
    else if(p.slide<0&&!c.crouch)p.slide=0;
    else if(c.crouch&&(p.slide<0?p.grounded:p.sprint&&!p.crouch&&!p.mantleT)){
      if(!p.grounded)p.slide=-1;
      else if(c.forward>0&&!slowed&&!low&&p.wind>0&&Math.hypot(p.vx,p.vz)>cfg.sprint*SLIDE.START*(p.pace||1)){
        p.slide=SLIDE.TICKS;p.wind-=SLIDE.WIND;if(p.wind<=0)p.wind=-WIND.TIRED;
      }else p.slide=0;
    }
    p.crouch=c.crouch || p.slide>0 || (p.crouch && (p.mantleT>0 || !canStand()));
    p.height=p.crouch?low?cfg.crawlHeight:cfg.crouchHeight:cfg.standHeight;
    p.sprint=!!(c.sprint&&!p.crouch&&!slowed&&c.forward>0&&p.wind>0);
    if(p.sprint){p.wind-=WIND.RUN;if(p.wind<=0)p.wind=-WIND.TIRED;}
    else if(p.wind<0){p.wind+=WIND.REST;if(p.wind>=0)p.wind=WIND.TIRED;}
    else p.wind=Math.min(WIND.MAX,p.wind+WIND.REST);
    const f=c.forward,s=c.strafe,sy=Math.sin(p.yaw),cy=Math.cos(p.yaw);
    let wx=-sy*f+cy*s,wz=-cy*f-sy*s;
    const len=Math.hypot(wx,wz);if(len){wx/=len;wz/=len;}
    const pressed=!!c.jump&&!p.prevJump;
    p.prevJump=!!c.jump;
    if(p.mantleT)return climb(p,dt,len>0);
    let speed=p.crouch?low?cfg.crawl:cfg.crouch:(p.sprint?cfg.sprint:cfg.walk);
    speed*=p.pace||1; // a mode can make someone faster or slower
    if(slowed)speed*=cfg.aimSpeed;
    const sliding=p.slide>0;
    if(p.slide<0)speed=cfg.sprint*(p.pace||1); // tucked in for a slide on landing
    // Brake into a slower pace, so letting go of sprint or raising the sights isn't a jolt.
    // What a slide gave on top of that lasts longer in the air, so jumping out of one carries.
    const before=Math.hypot(p.vx,p.vz);
    speed=Math.max(speed,before-cfg.brake*dt*(!p.grounded&&before>cfg.sprint?.25:1));
    const accel=p.grounded?cfg.accel:cfg.airAccel;
    if(sliding){
      // Steered a little by pushing sideways, and stopped sooner by pulling back.
      if(len&&wx*p.vx+wz*p.vz<-.3*before)p.slide=Math.max(1,p.slide-SLIDE.STOP);
      else if(len){p.vx+=wx*SLIDE.STEER*dt;p.vz+=wz*SLIDE.STEER*dt;}
      const v=Math.hypot(p.vx,p.vz)||1;
      speed=(SLIDE.END+(SLIDE.FAST-SLIDE.END)*p.slide/SLIDE.TICKS)*(p.pace||1);
      const now=Math.min(speed,before+cfg.accel*dt);p.vx*=now/v;p.vz*=now/v;
    }else if(len){p.vx+=wx*accel*dt;p.vz+=wz*accel*dt;}
    if(p.grounded&&!sliding){const v=Math.hypot(p.vx,p.vz);if(v){
      const drop=v*cfg.friction*dt*(len?.55:1);
      p.vx*=Math.max(0,v-drop)/v;p.vz*=Math.max(0,v-drop)/v;
    }}
    const v=Math.hypot(p.vx,p.vz);if(v>speed){p.vx*=speed/v;p.vz*=speed/v;}
    const push=len?{x:wx,z:wz}:null,walked=p.grounded;
    let jumped=false;
    if(p.grounded){p.jumpsLeft=1;
      if(pressed&&(!p.crouch||sliding&&canStand())){
        if(sliding){p.slide=0;p.crouch=c.crouch;p.height=p.crouch?cfg.crouchHeight:cfg.standHeight;}
        // Running at something low enough to clear: go straight over it instead of jumping into it.
        if(push&&!low&&startClimb(p,env,push,cfg.vault))return climb(p,dt,true);
        p.vy=cfg.jump;p.grounded=false;jumped=true;
      }
    }else if(c.jump&&p.vy<2.6&&!low&&startClimb(p,env,push,cfg.reach)){p.slide=0;return climb(p,dt,len>0);}
    else if(pressed&&p.jumpsLeft>0){p.jumpsLeft--;p.vy=cfg.doubleJump;p.slide=0;}
    else if(pressed&&p.vy<0){
      // Pressed just before landing: keep the press, and the jump comes on the ground.
      const below=env.ground(p.x,p.z,p.y);
      if(p.y-(finite(below)?below:0)<-p.vy*cfg.landingPress)p.prevJump=false;
    }
    p.vy=Math.max(-46,p.vy+cfg.gravity*dt);
    const m=env.move({x:p.x,y:p.y,z:p.z},p.vx*dt,p.vz*dt,p.height);
    if(!m||!finite(m.x)||!finite(m.z))throw Error('invalid map collision');
    if(p.slide>0&&Math.hypot(m.x-p.x,m.z-p.z)<Math.hypot(p.vx,p.vz)*dt*.35)p.slide=0; // into something
    const most=(env.half||30)-cfg.edge;p.x=clamp(m.x,-most,most);p.z=clamp(m.z,-most,most);
    const oldY=p.y;
    p.y+=p.vy*dt;
    const roof=env.ceiling?env.ceiling(p.x,p.z,p.y+p.height):Infinity;
    if(roof!==Infinity&&(!finite(roof)))throw Error('invalid ceiling');
    if(p.vy>0&&p.y+p.height>roof){p.y=roof-p.height-.01;p.vy=0;}
    const ground=env.ground(p.x,p.z,Math.max(oldY,p.y)+(p.grounded?.62:0));
    if(ground!==null&&ground!==undefined&&!finite(ground))throw Error('invalid ground');
    const floor=ground==null?0:ground;
    // Feet stay on the ground down slopes, steps and kerbs, instead of a small fall off each one.
    if(p.y<=floor+(walked&&!jumped?cfg.stepDown:.02)){p.y=floor;p.vy=0;p.grounded=true;p.jumpsLeft=Math.max(p.jumpsLeft,1);}
    else p.grounded=false;
  }
  class FixedClock{
    constructor({rate=RATE,maxSteps=5}={}){if(!Number.isInteger(rate)||rate<1||rate>120||
      !Number.isInteger(maxSteps)||maxSteps<1||maxSteps>20)throw Error('invalid clock');
      this.dt=1/rate;this.maxSteps=maxSteps;this.accumulator=0;this.totalSteps=0;this.dropped=0;}
    /** How far render time has moved from the latest tick towards the next, 0..1. */
    get alpha(){return clamp(this.accumulator/this.dt,0,1);}
    advance(elapsed,step){if(!finite(elapsed)||elapsed<0||typeof step!=='function')throw Error('bad frame');
      // Backlogged time is discarded instead of allowing unlimited catch-up/fire events.
      const added=Math.min(elapsed,this.maxSteps*this.dt);
      this.dropped+=Math.max(0,elapsed-added);
      this.accumulator+=added;
      if(this.accumulator>this.maxSteps*this.dt){this.dropped+=this.accumulator-this.maxSteps*this.dt;
        this.accumulator=this.maxSteps*this.dt;}
      let n=0;
      while(this.accumulator+1e-10>=this.dt&&n<this.maxSteps){this.accumulator-=this.dt;
        this.totalSteps++;n++;step(this.dt);}
      return n;
    }
  }
  /* The joining player predicts one movement step per input. If the host skips or
     repeats inputs when frames or packets bunch up, the two disagree and the
     player is pulled back. So the host plays each input once, in order, one per
     tick, and waits when none has arrived. A wait leaves later inputs a spare tick
     to arrive in, so the queue settles at just the depth the connection needs. */
  const BUFFER=Object.freeze({max:10,keep:4,fill:6,slowCheck:120,fastCheck:20});
  class InputBuffer{
    constructor(){this.queue=[];this.last=null;this.resetCheck();}
    resetCheck(){this.low=Infinity;this.ticks=0;}
    push(c){
      // A lost input still moved the player on their own screen: repeat its neighbour.
      const prev=this.queue.at(-1)||this.last,missing=prev?c.seq-prev.seq-1:0;
      if(missing>0&&missing<=BUFFER.fill)for(let i=1;i<=missing;i++)this.queue.push({...prev,seq:prev.seq+i});
      this.queue.push(c);
      // After a long stall, skip ahead rather than leave the player far behind.
      if(this.queue.length>BUFFER.max)this.queue=this.queue.slice(-BUFFER.keep);
    }
    /** Inputs to play this tick: normally one, none while waiting, two to catch up. */
    take(){
      const out=this.queue.splice(0,1);
      this.low=Math.min(this.low,this.queue.length);this.ticks++;
      // Inputs that were never needed as spares are only delay; work them off slowly.
      if(this.ticks>=(this.low>2?BUFFER.fastCheck:BUFFER.slowCheck)){
        if(this.low>0)out.push(...this.queue.splice(0,1));
        this.resetCheck();
      }
      if(out.length)this.last=out.at(-1);
      return out;
    }
    /** Drops everything queued and returns the newest input, if any. */
    clear(){const c=this.queue.at(-1)||null;this.queue=[];if(c)this.last=c;this.resetCheck();return c;}
  }
  const ENEMY_GAP=15; // metres from every enemy for a new life
  const GRIEF=600;    // ticks that the place of a death is avoided by the same side
  class DuoHost{
    constructor({mode='coop',rules='duel',bufferInputs=false,bufferHost=false,move,ground,ceiling=null,mantle=null,low=null,half=30,
      spawnPoints=[],canSee=()=>false,protectTicks=0,random=Math.random,
      ids=['p1','p2'],host='p1',teams=null,scoreLimit=null,spawns=null,onThrow=null,onStab=null,zones=null,choose=null,ends=null,threats=()=>[]}={}){
      if(!['coop','pvp'].includes(mode)||!Object.hasOwn(RULES,rules)||(mode==='coop'&&rules!=='duel'&&!RULES[rules].squad)||(mode==='pvp'&&RULES[rules].squad)||typeof move!=='function'||typeof ground!=='function'||
          (ceiling!==null&&typeof ceiling!=='function')||
          (mantle!==null&&typeof mantle!=='function'))throw Error('invalid host options');
      if(!Array.isArray(ids)||ids.length<(RULES[rules].squad?1:2)||ids.length>MAX_PLAYERS||ids.some((id,i)=>id!=='p'+(i+1))||!ids.includes(host)||
          (teams&&(mode!=='pvp'||ids.some(id=>![0,1].includes(teams[id]))||new Set(ids.map(id=>teams[id])).size!==2)))
        throw Error('invalid players');
      // Any player can be the host. teams is null when everyone in a PvP match is an enemy.
      this.ids=Object.freeze([...ids]);this.teams=teams?Object.freeze(Object.fromEntries(ids.map(id=>[id,teams[id]]))):null;
      const each=make=>Object.fromEntries(ids.map((id,i)=>[id,make(id,i)]));
      this.rules=RULES[rules];this.overtime=false;
      this.scoreLimit=scoreLimit??scoreLimitOf(rules,teams,ids.length);
      // A mode of its own: what it does (not in a copy that only predicts), and what it remembers, which every snapshot carries.
      this.ruleName=rules;this.logic=onThrow?Modes.logic(rules):null;this.play=null;this.zones=zones;
      // Gun game stays guns only. onThrow(id,player) puts a grenade in the world. A page that only
      // predicts has none, and leaves the throw and the healing to the host.
      this.supply=Items.SUPPLY[this.rules.ladder?'none':this.rules.supply||mode];this.onThrow=onThrow;this.onStab=onStab; // onStab(id,player): a knife lands
      this.mode=mode;this.env={move,ground,ceiling,mantle,low,half};
      // PvP picks a place for every life. Co-op, or a yard with too few, keeps the fixed row.
      this.spawnPoints=mode==='pvp'&&spawnPoints.length>1?spawnPoints:null;
      // choose({...}) finds the best place for a new life, and threats() says where the computer's soldiers are; see spawn-points.js.
      Object.assign(this,{canSee,random,choose,threats,graves:[],protectTicks:mode==='pvp'?protectTicks:0});
      if(this.spawnPoints){
        spawns={};
        const turn=this.teams&&ends&&random()<.5?1:0; // which team gets which end of the map
        for(const id of ids){const placed=Object.keys(spawns),foes=placed.filter(o=>this.areEnemies(id,o));
          if(this.teams&&ends&&foes.length===placed.length){spawns[id]=ends[this.teams[id]^turn];continue;} // the first of a team
          spawns[id]=placed.some(o=>!this.areEnemies(id,o))&&this.bestPlace(id,spawns,12)?.[0]||this.chooseSpawn(foes.length?foes.map(o=>spawns[o]):[{x:0,y:0,z:0}],placed.map(o=>spawns[o]));}
      }
      this.spawns=spawns=spawns||each((_,i)=>({x:[0,3,-3,6,-6,9,-9,12][i],y:0,z:24}));this.home={...spawns};
      this.players=each(id=>createPlayer(spawns[id].x,spawns[id].z));
      for(const id of ids){this.restock(id);this.players[id].y=spawns[id].y||0;this.players[id].yaw=spawns[id].yaw||0;}
      this.remote=this.players.p2; // compatibility with Phase 3 adapter
      this.lastSeq=each(()=>-1);this.lastConsumedSeq=each(()=>-1);
      this.actionCounters=each(()=>({jumpPress:0,reloadPress:0,throwPress:0,knifePress:0}));
      this.pendingActions=each(()=>({jump:false,reload:false,toss:false,stab:false}));
      this.lastCommand=each(()=>null);this.commandAge=each(()=>Infinity);
      this.inputBuffer=bufferInputs?Object.fromEntries(ids.filter(id=>id!==host).map(id=>[id,new InputBuffer()])):{};
      // The host player is only buffered when their page predicts movement too.
      if(bufferHost)this.inputBuffer[host]=new InputBuffer();
      this.drops=[];this.nextDrop=1;this.keyBefore={};this.swapped=new Set();this.stabBy={};this.coming={};this.hurtAt=each(()=>0); // coming: what each player chose during the match, for their next life. hurtAt: the tick of their last wound. stabBy: until when a press of the knife key waits for free hands
      this.tick=0;this.score=each(()=>0);this.state='lobby';this.away=new Set();this.fallen=new Set(); // fallen: away, and already out of this wave
      this.ready=each(()=>false);this.countdownTicks=0;this.matchTicks=this.rules.matchTicks;
    }
    pickFrom(list){return list[Math.min(list.length-1,Math.floor(this.random()*list.length))];}
    /** Whether two different players can hurt each other. */
    areEnemies(a,b){return a!==b&&this.mode==='pvp'&&(!this.teams||this.teams[a]!==this.teams[b]);}
    /** A side's points: its kills, a team's together, unless the mode counts something else. */
    sideScore(id){return Modes.points({rules:this.ruleName,ids:this.ids,teams:this.teams,score:this.score,play:this.play},id);}
    /** The players of the one side that is ahead, or nobody when the lead is shared. */
    leaders(){
      const best=Math.max(...this.ids.map(id=>this.sideScore(id))),top=this.ids.filter(id=>this.sideScore(id)===best);
      return top.some(id=>this.areEnemies(id,top[0]))?[]:top;
    }
    /** Far from every enemy and out of their sight. Any of the better ones, so it can't be predicted.
        `taken` are places where someone already stands. */
    chooseSpawn(enemies,taken=[],places=this.spawnPoints){
      const far=p=>Math.min(1e3,...enemies.map(e=>Math.hypot(p.x-e.x,p.z-e.z)));
      const clear=places.filter(p=>!taken.some(t=>Math.hypot(p.x-t.x,p.z-t.z)<2)),open=clear.length?clear:places;
      const most=Math.max(...open.map(far)),half=open.filter(p=>far(p)>=most*.5);
      const hidden=half.filter(p=>!enemies.some(e=>this.canSee(e,p))),pool=hidden.length?hidden:half;
      const best=Math.max(...pool.map(far));
      return this.pickFrom(pool.filter(p=>far(p)>=best*.6));
    }
    /** The best place for a new life: near a living teammate if it is safe there, at least ENEMY_GAP from every enemy and out
        of their sight. In a list, as respawn() takes it, or null when there is none. standing: where everyone in the game is. */
    bestPlace(id,standing=Object.fromEntries(this.ids.filter(o=>o!==id&&this.players[o].alive).map(o=>[o,this.players[o]])),max=undefined){
      const own=!!this.logic?.places,all=Object.keys(standing),mates=all.filter(o=>!this.areEnemies(id,o)).map(o=>standing[o]);
      if(!this.choose||!mates.length&&(!this.spawnPoints||own))return null; // nobody to go to, and the mode or the start decides
      const foes=[...all.filter(o=>this.areEnemies(id,o)).map(o=>standing[o]),...this.threats()],gap=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
      const shut=this.play&&this.logic?.keepOut?.(this,id)||[];
      const p=this.choose({mates,foes,random:this.random,max:max??(this.spawnPoints?undefined:32), // a squad's start may be right across the map
        graves:(this.graves||[]).filter(g=>!this.areEnemies(id,g.id)).map(g=>({x:g.x,z:g.z,k:1-(this.tick-g.tick)/GRIEF})).filter(g=>g.k>0),
        places:own||!this.spawnPoints?[]:this.spawnPoints,
        allow:p=>foes.every(f=>gap(p,f)>=ENEMY_GAP)&&all.every(o=>gap(p,standing[o])>=2)&&shut.every(q=>gap(p,q)>=q.r),seen:p=>foes.some(f=>this.canSee(f,p))});
      return p&&[p];
    }
    /** A new life can't be hurt for a moment, or until it shoots. The page also takes its first view from here. */
    protect(id){if(this.protectTicks)this.players[id].shield={until:this.tick+this.protectTicks,yaw:this.spawns[id].yaw||0};}
    endProtection(id){delete this.players[id].shield;}
    /** In Survival a life starts with a few magazines. The rest comes off the bodies. */
    ration(p){
      p.inventory.forEach((slot,i)=>{slot.reserve=Math.min(slot.reserve,Survival.CFG.spare*gunOf(p,i).magSize);});p.reserve=p.inventory[p.weapon].reserve;
    }
    beginPlay(){this.state='playing';
      if(this.logic){this.play={from:this.tick};this.logic.begin?.(this);}
      for(const id of this.ids)if(!this.away.has(id))this.protect(id);}
    /** Takes a player who lost contact off the field, or puts them back with a new life. No kill
        or death is counted. Not in co-op, which gives nobody a second life. In
        Survival someone who had already fallen still waits for the end of the wave. */
    setAway(id,yes=true){
      const p=this.players[id];
      if(!p||this.mode!=='pvp'&&!this.rules.waves||this.state==='finished'||this.away.has(id)===!!yes)return false;
      if(yes){this.away.add(id);if(this.rules.waves&&!p.alive)this.fallen.add(id);p.alive=false;p.respawnAt=0;}
      else{this.away.delete(id);p.respawnAt=(this.rules.waves?!this.fallen.has(id):this.rules.respawnTicks)?Math.max(1,this.tick):0;}
      if(this.state==='playing')this.logic?.away?.(this,id,!!yes);
      return true;
    }
    /** A wave is beaten: the fallen come back, and everyone gets new armour, a grenade and a medical kit. */
    waveCleared(){
      this.fallen.clear();
      for(const id of this.ids){
        const p=this.players[id];
        if(!p.alive){if(!this.away.has(id))p.respawnAt=Math.max(1,this.tick);continue;}
        p.armor=50;p.grenades=Math.min(this.supply.grenades,p.grenades+1);p.medkits=Math.min(this.supply.medkits,p.medkits+1);
      }
    }
    /** Someone else plays this place from now on, and counts their inputs from the start. */
    newHands(id){
      this.lastSeq[id]=this.lastConsumedSeq[id]=-1;this.lastCommand[id]=this.actionCounters[id]=null;this.commandAge[id]=Infinity;
      this.pendingActions[id]={jump:false,reload:false,toss:false,stab:false};delete this.keyBefore[id];delete this.stabBy[id];if(this.inputBuffer[id])this.inputBuffer[id]=new InputBuffer();
    }
    /** Carry on a match that another player was hosting, from the last snapshot of it. */
    restore(s){
      for(const id of this.ids){
        const p=JSON.parse(JSON.stringify(s.players[id])),own=this.players[id];
        for(const k of Object.keys(own))if(!(k in p))delete own[k];
        Object.assign(own,p);this.score[id]=s.score[id];this.ready[id]=true;
        // How often each has pressed jump, reload or throw so far is only known from their next input.
        this.actionCounters[id]=null;
        this.hurtAt[id]=s.tick; // nor when they were last hurt, so the wait starts again
      }
      Object.assign(this,{tick:s.tick,state:s.state,reason:s.reason,matchTicks:s.remainingTicks,countdownTicks:s.countdownTicks,overtime:!!s.overtime});
      this.away=new Set(s.away||[]);
      this.play=s.play?JSON.parse(JSON.stringify(s.play)):null;
      this.drops=(s.drops||[]).map(d=>({...d}));this.nextDrop=Math.max(0,...this.drops.map(d=>d.id))+1;
    }
    accept(c,id='p2'){
      if(!this.players[id]||!validateInput(c)||c.seq<=this.lastSeq[id])return false;
      const buffer=this.inputBuffer[id];
      if(buffer){this.lastSeq[id]=c.seq;buffer.push({...c});return true;}
      this.lastSeq[id]=c.seq;this.useCommand(id,c);return true;
    }
    /** Makes `c` the current command and latches any new jump or reload press. */
    useCommand(id,c){
      // Input may be superseded on the Latest lane before the next host tick.
      // Sticky action revisions preserve brief presses until one simulation step.
      this.actionCounters[id]??={jumpPress:c.jumpPress??0,reloadPress:c.reloadPress??0,throwPress:c.throwPress??0,knifePress:c.knifePress??0};
      for(const [field,action] of [['jumpPress','jump'],['reloadPress','reload'],['throwPress','toss'],['knifePress','stab']]){
        if(c[field]!==undefined&&c[field]>this.actionCounters[id][field]){
          this.actionCounters[id][field]=c[field];this.pendingActions[id][action]=true;
        }
      }
      this.lastCommand[id]={...c};this.commandAge[id]=0;
    }
    setReady(id,yes=true){if(!this.players[id]||this.state==='finished')return false;
      this.ready[id]=!!yes;
      if(this.ids.every(i=>this.ready[i])&&this.state==='lobby'){this.state='countdown';this.countdownTicks=120;}
      return true;
    }
    /** Chosen while the match is on: the life they have now keeps what it started with. */
    forNextLife(id,what){this.coming[id]={...this.coming[id],...what};return true;}
    /** The four guns a player chose and what is fitted to them. In gun game nobody can choose. During a match they
     *  come with the next life, and so do skins and grenades. */
    setGuns(id,guns,kit=null){
      const p=this.players[id];
      if(!p||this.rules.ladder||this.state==='finished'||!Arsenal.validPick(guns)||kit&&!Arsenal.validKit(kit,guns))return false;
      if(this.rules.quiet)({guns,kit}=Arsenal.quiet(guns,kit));
      if(this.state==='playing')return this.forNextLife(id,{guns:[...guns],kit:kit?[...kit]:null});
      const {inventory,mag,reserve,guns:own,kit:fitted}=createPlayer(0,0,Arsenal.isDefault(guns)?null:guns,kit?.some(Boolean)?kit:null);
      delete p.guns;delete p.kit;Object.assign(p,{inventory,mag,reserve,weapon:0},own&&{guns:own},fitted&&{kit:fitted});return true;
    }
    /** The skin on each of a player's four guns. Looks only, so every mode has them. */
    setSkins(id,skins){
      const p=this.players[id];
      if(!p||this.state==='finished'||!Skins.validSkins(skins))return false;
      if(this.state==='playing')return this.forNextLife(id,{skins:[...skins]});
      if(skins.some(Boolean))p.skins=[...skins];else delete p.skins;return true;
    }
    /** Which grenade a player brings: a number in items.js. */
    setGear(id,gear){
      const p=this.players[id];
      if(!p||this.state==='finished'||!Items.validGear(gear))return false;
      if(this.state==='playing')return this.forNextLife(id,{gear:this.rules.ladder?0:gear});
      p.gear=this.rules.ladder?0:gear;return true;
    }
    /** What every life starts with. */
    restock(id){Object.assign(this.players[id],this.supply);}
    /** A new life, for someone dead or alive. places: where it may start, or the mode's choice, or anywhere good. */
    respawn(id,places=this.logic?.places?.(this,id)||null){
      const p=this.players[id];
      if(p.alive){ // called back while alive: nothing pressed before may carry over
        const stale=this.inputBuffer[id]?.clear();
        if(stale){this.useCommand(id,stale);this.lastConsumedSeq[id]=stale.seq;}
        this.pendingActions[id]={jump:false,reload:false,toss:false,stab:false};
      }
      if(places?.length||this.spawnPoints){
        const alive=this.ids.filter(o=>o!==id&&this.players[o].alive),foes=this.ids.filter(o=>this.areEnemies(id,o));
        const near=foes.filter(o=>alive.includes(o)),at=list=>list.map(o=>this.players[o]);
        this.spawns[id]=this.chooseSpawn(at(near.length?near:foes),at(alive),places?.length?places:this.spawnPoints);
      }else this.spawns[id]=this.home[id];
      Drops.restore(p);delete this.keyBefore[id]; // a gun picked up is lost with the life
      const chose=this.coming[id];delete this.coming[id];
      if(chose){
        const put=(k,list,plain)=>{if(list.every((n,i)=>n===plain[i]))delete p[k];else p[k]=[...list];},none=[0,0,0,0];
        if(chose.guns){put('guns',chose.guns,Arsenal.DEFAULT);put('kit',chose.kit||none,none);}
        if(chose.skins)put('skins',chose.skins,none);
        if(chose.gear!==undefined)p.gear=chose.gear;
      }
      for(const k of ['pace','most','only','shield','blade'])delete p[k];delete this.stabBy[id];
      const next=createPlayer(this.spawns[id].x,this.spawns[id].z,p.guns,p.kit);
      Object.assign(p,next,{y:this.spawns[id].y||0,yaw:this.spawns[id].yaw||0,lifeId:p.lifeId+1,kills:p.kills,deaths:p.deaths,gear:p.gear});this.restock(id);
      if(this.rules.ladder){climbLadder(p,this.rules,this.tick,true);if(onKnife(p.kills,this.rules))p.blade=true;}
      this.protect(id);this.logic?.spawned?.(this,id);
    }
    /** Whether this player is holding the key for a mode's own action, such as planting. */
    using(id){return !!(this.players[id].alive&&this.commandAge[id]<=cfg.inputTimeout&&this.lastCommand[id]?.use);}
    /** What a mode can change about a player until their next life, each left out when usual:
     *  pace, times their speed; most, their full health; only, the one key (0 to 3) whose gun they may use. */
    setTraits(id,{pace,most,only}={}){
      const p=this.players[id];
      for(const [k,v] of [['pace',pace],['most',most],['only',only]])if(v===undefined)delete p[k];else p[k]=v;
      if(only!==undefined&&p.alive)equip(p,only,this.tick);
      if(p.hp>(most||100))p.hp=most||100;
    }
    startImmediately(){if(this.state!=='lobby'&&this.state!=='countdown')return false;
      this.beginPlay();for(const id of this.ids)this.ready[id]=true;this.countdownTicks=0;return true;}
    finish(reason='complete'){if(this.state==='finished')return false;this.state='finished';this.reason=reason;return true;}
    step(){
      this.tick++;
      if(this.state==='countdown'){if(--this.countdownTicks<=0)this.beginPlay();return;}
      if(this.state!=='playing')return;
      this.matchTicks=Math.max(0,this.matchTicks-1);
      for(const id of this.ids){
        const p=this.players[id],buffer=this.inputBuffer[id];
        if(!p.alive){
          // Nothing pressed before or during death may carry into the next life.
          const stale=buffer?.clear();
          if(stale){this.useCommand(id,stale);this.pendingActions[id]={jump:false,reload:false,toss:false,stab:false};this.lastConsumedSeq[id]=stale.seq;}
          if((this.mode==='pvp'||this.rules.waves)&&p.respawnAt&&this.tick>=p.respawnAt)this.respawn(id,this.bestPlace(id)||undefined);
          continue;}
        if(p.shield&&this.tick>=p.shield.until)this.endProtection(id);
        if(this.onThrow)p.hp=Items.regrow(p.hp,this.tick-this.hurtAt[id],this.mode,p.most); // a page that only predicts leaves it to the host
        if(p.throwAt&&this.tick>=p.throwAt){p.throwAt=0;this.onThrow?.(id,p);}
        if(p.knifeAt&&this.tick>=p.knifeAt){p.knifeAt=0;this.onStab?.(id,p);}
        if(p.reloadUntil&&this.tick>=p.reloadUntil){
          if(p.reloadWeapon===p.weapon){
            const n=Math.min(gunOf(p).magSize-p.mag,p.reserve);
            p.mag+=n;if(!this.rules.ladder)p.reserve-=n;saveAmmo(p); // one gun only, so it never runs dry
          }
          p.reloadUntil=0;p.reloadWeapon=-1;
        }
        if(buffer){
          const inputs=buffer.take();
          for(const c of inputs){this.useCommand(id,c);this.commandAge[id]=1;this.playCommand(id);}
          if(inputs.length)continue;
          // Wait for a late input; only a silent player is brought to a stop.
          if(++this.commandAge[id]<=cfg.inputTimeout)continue;
          this.playCommand(id);continue;
        }
        this.commandAge[id]++;
        this.playCommand(id);
      }
      this.stepDrops();
      this.logic?.step?.(this);
      const ended=this.logic?.over?.(this);
      if(ended)this.finish(ended);
      else if(this.mode==='coop'&&this.ids.every(id=>!this.players[id].alive)&&!this.logic?.allDown?.(this))this.finish('squad-eliminated');
      else if(this.mode==='pvp'&&this.ids.some(id=>this.sideScore(id)>=this.scoreLimit))this.finish('score-limit');
      else if(this.overtime&&this.leaders().length)this.finish('next-kill');
      else if(this.matchTicks===0&&!this.logic?.timeUp?.(this)){
        // Level on time: the next kill wins, and it is a draw if nobody gets one.
        if(this.rules.overtimeTicks&&!this.overtime&&!this.leaders().length){
          this.overtime=true;this.matchTicks=this.rules.overtimeTicks;
        }else this.finish('timeout');
      }
    }
    /** One movement step from the current command, or coasting to a stop once it is too old. */
    playCommand(id){
        const p=this.players[id];
        const c=this.commandAge[id]<=cfg.inputTimeout?this.lastCommand[id]:null;
        if(!c){p.prevJump=false;
          // On timeout, release movement but keep gravity/floor integration active.
          const idle={...zero,yaw:p.yaw,pitch:p.pitch};movePlayer(p,idle,this.env);
        }else{
          const pending=this.pendingActions[id];
          const command={...c,jump:c.jump||pending.jump,reload:c.reload||pending.reload};
          // An edge received and then released before this tick must still count.
          // A fresh press overrides the previous held-state edge detector once.
          if(pending.jump)p.prevJump=false;
          this.pendingActions[id]={jump:false,reload:false,toss:false,stab:false};
          this.lastConsumedSeq[id]=c.seq;
          movePlayer(p,command,this.env);
          // Until a player has heard that the gun they took is in their hands, they still ask for the old key.
          if(this.keyBefore[id]!==c.weapon)delete this.keyBefore[id];
          if(!this.rules.ladder&&p.only===undefined&&command.weapon!==undefined&&c.weapon!==p.weapon&&this.keyBefore[id]===undefined)equip(p,c.weapon,this.tick);
          if(c.take)this.takeGun(id,c.take,c.weapon);
          this.useKnife(id,pending.stab);this.useItems(id,command,pending.toss);
          const w=gunOf(p);
          if(command.reload&&!p.blade&&!p.reloadUntil&&!p.healT&&this.tick>=p.switchUntil&&p.mag<w.magSize&&p.reserve>0){
            p.reloadUntil=this.tick+w.reloadTicks;p.reloadWeapon=p.weapon;
          }
        }
    }
    /** A stab breaks off a reload or a medical kit, and the gun can't be used until the hand is back. */
    useKnife(id,stab){
      const p=this.players[id];
      if(stab)this.stabBy[id]=this.tick+Melee.KNIFE.hold;
      if(!(this.stabBy[id]>=this.tick)||p.throwAt||p.knifeAt||this.tick<p.switchUntil)return;
      delete this.stabBy[id];p.reloadUntil=0;p.reloadWeapon=-1;p.healT=0;this.endProtection(id);
      p.knifeAt=this.tick+Melee.KNIFE.wind;p.switchUntil=p.knifeAt+Melee.KNIFE.recover;
    }
    /** Throwing takes the gun out of use for a moment; healing lasts for as long as it is held. */
    useItems(id,command,toss){
      const p=this.players[id];
      if(toss&&p.grenades>0&&!p.throwAt&&this.tick>=p.switchUntil){
        p.grenades--;p.reloadUntil=0;p.reloadWeapon=-1;p.healT=0;this.endProtection(id);
        p.throwAt=this.tick+Items.THROW.wind;p.switchUntil=p.throwAt+Items.THROW.recover;
      }
      if(!command.heal||!p.medkits||p.hp>=(p.most||100)||p.throwAt||this.tick<p.switchUntil){p.healT=0;return;}
      p.reloadUntil=0;p.reloadWeapon=-1;p.healT++;
      if(p.healT<Items.HEAL.ticks)return;
      if(!this.onThrow){p.healT=Items.HEAL.ticks-1;return;}
      p.healT=0;p.medkits--;p.hp=Math.min(p.most||100,p.hp+Items.HEAL.health);
    }
    /* ---- guns on the ground: see drops.js ---- */
    leaveGun(gun,at,ammo){
      this.drops.push({id:this.nextDrop++,...gun,ammo,until:this.tick+(this.rules.waves?Survival.CFG.drop:Drops.DROP.ticks),x:at.x,y:at.y,z:at.z});
      // In Survival there can be more bodies than that: first go those with nothing left to pick up.
      if(this.drops.length>Drops.DROP.most)this.drops.splice(this.rules.waves?Math.max(0,this.drops.findIndex(d=>!d.ammo)):0,1);
    }
    /** Someone died: their gun, and ammunition, on the floor under them. */
    dropFrom(p){saveAmmo(p);this.leaveBeside(p,p.height,Drops.gunAt(p,p.weapon));}
    /** The same for a soldier. gun is its number, and ammo the {mag, reserve} left in it. */
    dropBody(at,gun,ammo){this.leaveBeside(at,cfg.standHeight,{gun,kit:0,skin:0,...ammo});}
    leaveBeside(p,height,gun){this.leaveGun(gun,Drops.beside(this.env,p,height),true);}
    /** The player asks for the gun with this number. Whoever is played first gets it. */
    takeGun(id,wanted,key){
      const p=this.players[id],d=this.drops.find(d=>d.id===wanted);
      if(!d||!p.alive||p.only!==undefined||p.throwAt||this.tick<p.switchUntil||Drops.away(p,d)>Drops.DROP.take+.3||Drops.same(p,d))return false;
      saveAmmo(p);p.reloadUntil=0;p.reloadWeapon=-1;p.healT=0;
      this.drops=this.drops.filter(o=>o!==d);this.leaveGun(Drops.swap(p,d),d,d.ammo);
      p.switchUntil=this.tick+gunOf(p).drawTicks;this.swapped.add(id);
      if(key!==undefined&&key!==p.weapon)this.keyBefore[id]=key;
      return true;
    }
    /** Ammunition goes to whoever walks over it and has room for some. */
    stepDrops(){
      if(!this.drops.length)return;
      this.drops=this.drops.filter(d=>this.tick<d.until);
      for(const d of this.drops)if(d.ammo)for(const id of this.ids){
        const p=this.players[id];if(!p.alive||Drops.away(p,d)>Drops.DROP.walk)continue;
        saveAmmo(p);if(Drops.addAmmo(p,gunOf,this.rules.waves?Survival.CFG.mags:Drops.DROP.mags)){d.ammo=false;break;}
      }
    }
    damage(id,damage,attacker='ai'){
      const p=this.players[id];if(!p||!finite(damage)||damage<0||damage>500||!p.alive||p.shield||
        (attacker!==id&&this.players[attacker]&&!this.areEnemies(attacker,id)))return false;
      if(this.logic?.harm)damage=this.logic.harm(this,id,damage,attacker);
      if(damage>0)this.hurtAt[id]=this.tick;
      const absorbed=Math.min(p.armor,damage*.5);p.armor-=absorbed;p.hp=Math.max(0,p.hp-(damage-absorbed));
      if(p.hp===0){p.alive=false;p.deaths++;this.graves=[...this.graves.filter(g=>this.tick-g.tick<GRIEF),{id,x:p.x,z:p.z,tick:this.tick}];if(!this.rules.ladder&&this.rules.drops!==false)this.dropFrom(p);if(attacker!==id&&this.players[attacker]){
        this.score[attacker]++;const killer=this.players[attacker];killer.kills++;
        if(this.rules.ladder&&ladderGun(killer.kills,this.rules)!==Arsenal.inHand(killer))climbLadder(killer,this.rules,this.tick);
        if(onKnife(killer.kills,this.rules)&&!killer.blade){killer.blade=true;killer.reloadUntil=0;killer.reloadWeapon=-1;killer.switchUntil=this.tick+Melee.KNIFE.draw;}}
        p.respawnAt=this.mode==='pvp'&&this.rules.respawnTicks?this.tick+this.rules.respawnTicks:0;
        this.logic?.killed?.(this,id,this.players[attacker]&&attacker!==id?attacker:null);}
      return true;
    }
    /** This player killed a soldier. Only Survival counts them one by one. */
    creditKill(id){if(this.rules.waves){this.score[id]++;this.players[id].kills++;}}
    damageRemote(dmg,attacker='p1'){return this.damage('p2',dmg,attacker);}
    snapshot(){return {tick:this.tick,mode:this.mode,state:this.state,remainingTicks:this.matchTicks,
      countdownTicks:this.countdownTicks,players:Object.fromEntries(this.ids.map(id=>[id,{...this.players[id]}])),
      remote:{...this.players.p2},score:{...this.score},...(this.overtime?{overtime:true}:{}),...(this.play?{play:JSON.parse(JSON.stringify(this.play))}:{}),...(this.drops.length?{drops:this.drops.map(d=>({...d}))}:{}),
      ...(this.teams?{teams:{...this.teams}}:{}),...(this.away.size?{away:this.ids.filter(id=>this.away.has(id))}:{}),
      ...(this.state==='finished'?{reason:this.reason||'complete'}:{})};}
  }
  return Object.freeze({DuoHost,FixedClock,WIND,SLIDE,windLeft,movePlayer,createPlayer,validateInput,WEAPON_LOADOUT,GUNS,gunOf,RULES,scoreLimitOf,ladderGun,DT,RATE,MAX_PLAYERS,config:cfg});
});
