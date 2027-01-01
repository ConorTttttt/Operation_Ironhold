/* The stealth mission: what its guards see and hear, what they do about it, and where they
 * walk. Plain rules without a page, so the tests can run them. What the mission asks for
 * (charges, the way out, checkpoints) is in mode-stealth.js; the STEALTH block in index.html
 * puts both to work on the soldiers.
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
    body:[15,4.5],fall:1.2,call:1.7,lost:20,harm:3,loud:25,hp:80,wave:4,pace:1,hurry:1.35,look:1.6,search:5,halfway:.4,most:4});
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
  /** How much surer a guard becomes each second, by sight alone; walls are up to the caller. */
  function sight(g,p){
    const d=Math.hypot(p.x-g.x,(p.y-g.y)*1.5,p.z-g.z),far=reach(p),off=aside(g,p);
    if(d<CFG.near&&!p.crouch)return CFG.fast;
    if(d>far||off>CFG.side)return 0;
    const rate=CFG.slow+(CFG.fast-CFG.slow)*(1-d/far)**1.5;
    return off<=CFG.ahead?rate:d<far*.5?rate*.35:0;
  }
  /** How far a footstep carries: nothing when crouched. */
  const steps=p=>p.crouch||!p.grounded||p.speed<1?0:p.speed>6?9:3.5;
  /** Does he see this dead man? age: seconds since he fell. */
  const seesBody=(g,b)=>flat(g,b)<(CFG.body[1]+(CFG.body[0]-CFG.body[1])*b.light)*(b.age<CFG.fall?2:1)&&Math.abs(g.y-b.y)<2.5&&aside(g,b)<CFG.ahead+.15;

  /* ---- what one guard does ----
   * do: 'walk' his round, 'look' at something, 'check' it, 'search' around it, or 'call' it in.
   * sure: 0 to 1. at: the place on his mind. why: 'seen', 'body', 'noise' or 'hurt'. */
  const fresh=(round,i=0)=>({round,i,wait:0,do:'walk',left:0,sure:0,at:null,why:'',calm:0});
  /** What the others see of it: 0 nothing, 1 unsure, 2 looking into it, 3 calling it in. */
  const level=m=>m.do==='call'?3:m.do!=='walk'?2:m.sure>.12?1:0;
  const spot=p=>({x:p.x,y:p.y,z:p.z});
  function call(m,p,why){if(m.do==='call')return false;Object.assign(m,{do:'call',left:CFG.call,at:spot(p),why,sure:1});return true;}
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
    m.calm=0;m.sure=Math.min(1,m.sure+most*dt);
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

  /* ---- the mission, on the night map ----
   * Rounds are fixed, with fixed stops, so that they can be watched and timed. Which way a stop faces is in
   * radians: 0 north, turning left. from: the fewest players that guard is there for.
   * starts: where the mission begins. targets: where a charge goes, and where one starts again after it. */
  const N=0,W=Math.PI/2,S=Math.PI,E=-Math.PI/2;
  const stop=(x,z,wait=0,face,y=0)=>Object.freeze({at:[x,z],wait,face,y});
  const MISSION=Object.freeze({map:'night',radius:1.9,
    starts:[[-27.5,26.5],[-28.5,28],[-28.5,25],[-26.5,28]].map(([x,z])=>({x,y:0,z,yaw:-.7})),
    targets:[
      {name:'A',what:'THE FUEL WAGON',at:[-3.5,12],charge:[-4.55,1.0,12],back:[[-3.5,14],[-3.5,10],[-3.5,16],[-3.5,8]]},
      {name:'B',what:'THE ENGINE SHED',at:[22.5,12],charge:[21.6,0,12],back:[[28.6,11],[28.6,9.5],[28.6,8],[28.6,12.5]]},
      {name:'C',what:'THE SIGNAL BOX',at:[20,-21],charge:[20,0,-22],back:[[27.5,-27.5],[26,-28],[28,-26],[24.5,-28]]}
    ],
    exit:{at:[-25,-28],radius:3},
    guards:[
      {from:1,round:[stop(-3.5,23,4,S),stop(-3.5,4,4,N)]},                                                          // between tracks 1 and 2, past the fuel wagon
      {from:1,round:[stop(-16,18.5,5,N),stop(-10.5,24,5,E),stop(-13,21,3,N)]},                                        // the road
      {from:1,round:[stop(10,22,5,S),stop(10,-3,5,N)]},                                                            // west of the engine shed
      {from:1,round:[stop(17,19,3,W),stop(17,8,4,N),stop(22.5,8,5,S),stop(17,8,0)]},                                // in the engine shed
      {from:1,round:[stop(20,-15.5,5,S),stop(24,-18,2,E),stop(23.5,-25.5,3,N),stop(16.5,-25,3,W),stop(23.5,-25.5,0),stop(24,-18,0)]}, // around the signal box
      {from:1,round:[stop(13,-26.5,5,E),stop(-9,-27,5,W)]},                                                         // the north crossing
      {from:1,round:[stop(-9,9,5,S,1.1),stop(-11,-5,4,N,1.1)]},                                                     // the platform
      {from:1,round:[stop(2.5,20,4,S),stop(2.5,-10,4,N)]},                                                          // between tracks 2 and 3
      {from:2,round:[stop(23,.5,4,W),stop(22,-11,4,N)]},                                                            // the fuel bays
      {from:3,round:[stop(-21,-14,5,N,1.1),stop(-24.5,1,5,S,1.1)]}                                                  // the goods shed
    ]});

  /* ---- the best result, kept on this computer: alone and together ---- */
  const KEY='ironhold.stealth.v1',good=v=>!!v&&Number.isSafeInteger(v.alarms)&&v.alarms>=0&&Number.isFinite(v.secs)&&v.secs>0;
  const better=(a,b)=>!b||a.alarms<b.alarms||a.alarms===b.alarms&&a.secs<b.secs;
  function readBest(store,players){try{const b=JSON.parse(store.getItem(KEY))?.[players>1?'squad':'solo'];return good(b)?{alarms:b.alarms,secs:b.secs}:null;}catch{return null;}}
  /** Keeps this result if it is better: fewer alarms, then less time. Returns whether it was. */
  function saveBest(store,players,result){
    if(!better(result,readBest(store,players)))return false;
    try{let all={};try{all=JSON.parse(store.getItem(KEY))||{};}catch{}store.setItem(KEY,JSON.stringify({...all,[players>1?'squad':'solo']:result}));}catch{}
    return true;
  }
  return Object.freeze({CFG,MISSION,lightAt,reach,sight,steps,seesBody,fresh,level,call,wonder,hears,notice,next,towards,readBest,saveBest});
});
