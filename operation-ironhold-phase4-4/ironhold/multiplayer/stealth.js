/* The guards in the missions: what they see and hear, and what they do about it. Plain rules
 * without a page, so the tests can run them. What a mission asks for and where its guards walk
 * is in missions.js, how it goes in mode-mission.js; the MISSIONS block in index.html puts it
 * all to work on the soldiers.
 *
 * A guard notices by degrees, from 0 to 1. Distance, light, crouching and pace decide how
 * fast. Halfway he stops to look, then goes to check. At 1 he calls it in, which takes him a
 * moment, and only when he has finished does the alarm go off. Killed before that, he stays quiet.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdStealth=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* Distances in metres, times in seconds.
   * lit, dark: how far off a standing player is made out in full light, and in none. crouch, still, run: times that.
   * ahead: how far from straight on he sees well, and side: at all, in radians. near: in any direction, unless crouched.
   * slow, fast: how quickly he becomes sure, at the very edge and up close. fade: how quickly he forgets.
   * body: how far off he sees a dead man, lit and dark, and fall: how long one is seen from twice as far.
   * call: how long calling it in takes. lost: the alarm ends when nobody has seen anyone for this long.
   * harm: times a bullet's damage to a guard who isn't on to anyone. loud: a noise that carries this far raises the alarm. */
  const CFG=Object.freeze({lit:24,dark:8,crouch:.62,still:.85,run:1.25,ahead:.95,side:1.6,near:1.5,slow:.40,fast:3.4,fade:.16,
    body:[15,4.5],fall:1.2,call:1.7,lost:20,harm:3,loud:25,hp:80,pace:1,hurry:1.35,look:1.6,search:5,halfway:.4});
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  /** Radians between the way he faces and the way to p. A yaw of 0 looks along -z. */
  const aside=(g,p)=>{const t=Math.atan2(g.x-p.x,g.z-p.z)-g.yaw;return Math.abs(Math.atan2(Math.sin(t),Math.cos(t)));};
  const towards=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);

  /** How brightly the lamps light a place, 0 to 1. clear(a,b): nothing solid is between. */
  function lightAt(lamps,p,clear){
    let sum=0;
    for(const l of lamps){
      const q={x:l.at[0],y:l.at[1],z:l.at[2]},dx=p.x-q.x,dy=p.y-q.y,dz=p.z-q.z,d=Math.hypot(dx,dy,dz)||.1,much=l.strength/(d*d);
      if(much<.06)continue;
      if(l.dir&&(dx*l.dir[0]+dy*l.dir[1]+dz*l.dir[2])/d/Math.hypot(...l.dir)<Math.cos(l.cone*Math.PI/180))continue;
      // Stop short of the lamp, which hangs from something solid.
      const k=Math.min(.45,d*.5)/d;
      if(clear(p,{x:q.x+dx*k,y:q.y+dy*k,z:q.z+dz*k}))sum+=much;
      if(sum>=1.4)return 1;
    }
    return clamp(sum/1.4,0,1);
  }
  /** How far off this player can be made out. p: {crouch, speed, light}. */
  const reach=p=>(CFG.dark+(CFG.lit-CFG.dark)*p.light)*(p.crouch?CFG.crouch:1)*(p.speed<.4?CFG.still:p.speed>6?CFG.run:1);
  /** How much surer a guard becomes each second, by sight alone; walls are up to the caller. g.far: times as far as others. */
  function sight(g,p){
    const d=Math.hypot(p.x-g.x,(p.y-g.y)*1.5,p.z-g.z),far=reach(p)*(g.far||1),off=aside(g,p);
    if(d<CFG.near&&!p.crouch)return CFG.fast;
    if(d>far||off>CFG.side)return 0;
    const rate=CFG.slow+(CFG.fast-CFG.slow)*(1-d/far)**1.5;
    return off<=CFG.ahead?rate:d<far*.5?rate*.35:0;
  }
  /** How far a footstep carries: nothing when crouched, but a slide scrapes. */
  const steps=p=>p.slide>0?7:p.crouch||!p.grounded||p.speed<1?0:p.speed>6?9:3.5;
  /** Does he see this dead man? age: seconds since he fell. */
  const seesBody=(g,b)=>flat(g,b)<(CFG.body[1]+(CFG.body[0]-CFG.body[1])*b.light)*(b.age<CFG.fall?2:1)&&Math.abs(g.y-b.y)<2.5&&aside(g,b)<CFG.ahead+.15;

  /* ---- what one guard does ----
   * do: 'walk' his round, 'look' at something, 'check' it, 'search' around it, or 'call' it in.
   * keen and slow: see LEVELS in missions.js. sure: 0 to 1. at: the place on his mind. why: 'seen', 'body', 'noise' or 'hurt'. */
  const fresh=(round,i=0,{keen=1,call=CFG.call}={})=>({round,i,keen,slow:call,wait:0,do:'walk',left:0,sure:0,at:null,why:'',calm:0});
  /** What the others see of it: 0 nothing, 1 unsure, 2 looking into it, 3 calling it in. */
  const level=m=>m.do==='call'?3:m.do!=='walk'?2:m.sure>.12?1:0;
  const spot=p=>({x:p.x,y:p.y,z:p.z});
  function call(m,p,why){if(m.do==='call')return false;Object.assign(m,{do:'call',left:m.slow,at:spot(p),why,sure:1});return true;}
  /** Something makes him look. Called again, or from close by, he goes there. */
  function wonder(m,p,why){
    if(m.do==='call')return;
    m.at=spot(p);m.why=why;m.calm=0;
    if(m.do==='walk')Object.assign(m,{do:'look',left:CFG.look});
    else if(m.do==='look'&&m.left<CFG.look*.5||m.do==='search')m.do='check';
  }
  /** A noise at p that carries r metres. */
  function hears(g,m,p,r,why='noise'){
    const d=Math.hypot(p.x-g.x,(p.y-g.y)*1.5,p.z-g.z);if(d>r)return false;
    if(r>=CFG.loud)return call(m,p,'noise');
    m.sure=Math.max(m.sure,CFG.halfway+.05);
    // He knows roughly where it was, and better from close by.
    const k=d*.12,a=(p.x*7.3+p.z*3.1)%6.28;wonder(m,{x:p.x+Math.cos(a)*k,y:p.y,z:p.z+Math.sin(a)*k},why);return true;
  }
  /** One look around, dt seconds after the last. seen: the players he has a clear line to; bodies: the
   *  dead he has one to. Returns what he has just found out: 'seen', 'body' or null. */
  function notice(g,m,seen,bodies,dt){
    if(m.do==='call'){const p=seen[0];if(p&&m.why!=='body')m.at=spot(p);return null;}
    const body=bodies.find(b=>seesBody(g,b));
    if(body&&call(m,body,'body'))return 'body';
    let most=0,who=null;
    for(const p of seen){const r=sight(g,p);if(r>most){most=r;who=p;}}
    if(!who){m.calm+=dt;if(m.calm>1)m.sure=Math.max(0,m.sure-CFG.fade*dt);return null;}
    m.calm=0;m.sure=Math.min(1,m.sure+most*m.keen*dt);
    if(m.sure>=1){call(m,who,'seen');return 'seen';}
    if(m.sure>=CFG.halfway){if(m.do==='walk'||m.do==='look'&&m.left<=.2||m.do==='search')wonder(m,who,'seen');else{m.at=spot(who);m.left=Math.max(m.left,.4);}}
    return null;
  }
  /** What he does next: {go, near, pace} to walk, {face} to stand and look that way, and raise when he has
   *  finished calling it in. round: places {at:[x,z], wait, face}. */
  function next(g,m,dt){
    const turn=p=>({face:towards(g,p)});
    if(m.do==='call'){m.left-=dt;return {...turn(m.at),...(m.left<=0?{raise:true}:{})};}
    if(m.do==='look'){m.left-=dt;if(m.left<=0){if(m.sure>=CFG.halfway)m.do='check';else m.do='walk';}return turn(m.at);}
    if(m.do==='check'){
      if(flat(g,m.at)<1.4||m.stuck){m.do='search';m.left=CFG.search;m.stuck=false;m.turn=g.yaw;return {face:g.yaw};}
      return {go:m.at,near:1.3,pace:CFG.hurry};
    }
    if(m.do==='search'){
      m.left-=dt;if(m.left<=0){m.do='walk';m.sure=Math.min(m.sure,.2);}
      return {face:m.turn+Math.sin((CFG.search-m.left)*1.5)*1.9};
    }
    const stop=m.round[m.i];
    if(m.wait>0){m.wait-=dt;if(m.wait<=0)m.i=(m.i+1)%m.round.length;return {face:stop.face??g.yaw};}
    const to={x:stop.at[0],y:stop.y||0,z:stop.at[1]};
    if(flat(g,to)<.45||m.stuck){m.stuck=false;m.wait=stop.wait||.01;return {face:stop.face??g.yaw};}
    return {go:to,near:.4,pace:CFG.pace};
  }

  return Object.freeze({CFG,lightAt,reach,sight,steps,seesBody,fresh,level,call,wonder,hears,notice,next,towards});
});
