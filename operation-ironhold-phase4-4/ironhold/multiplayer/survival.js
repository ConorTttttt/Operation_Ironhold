/* Survival: one to four players against waves of soldiers that get harder, until nobody is
 * left standing. This file holds the rules: how big and how tough each wave is, what the
 * soldiers carry, when they come in, and the best wave so far. The soldiers themselves live
 * in the host's page, like in co-op; see SURVIVAL in index.html.
 *
 * Between waves there is a rest to take guns and ammunition from the bodies. Everyone who
 * fell comes back when a wave has been beaten, as long as someone was still standing.
 */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./arsenal.js'):root.IronholdArsenal);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdSurvival=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Arsenal){
  'use strict';
  /* slots: the most soldiers on the field at once. In ticks: first is the wait before wave 1, rest the one
   * before every other, enter the time between two soldiers coming in, drop how long a gun lies there.
   * spare: magazines each player starts with for each gun besides the one in it. mags: how many a body gives.
   * lost: a soldier who hasn't seen anyone for this long comes in again somewhere else. */
  const CFG=Object.freeze({slots:10,first:360,rest:1200,enter:40,drop:2700,spare:3,mags:1,lost:2400,far:14,shotTicks:10,maxShots:6});
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),EACH=[1,1.6,2.1,2.6];
  /** Everything that makes wave n harder than the one before. */
  function wave(n,players=1){
    const k=Math.max(0,n-1),more=clamp(players,1,4)-1;
    return {size:Math.min(48,Math.round((5+2*k)*EACH[more])),
      atOnce:Math.min(CFG.slots,4+Math.floor(k/2)+more*2),     // on the field together
      shooters:Math.min(6,2+Math.floor(k/3)+more),             // allowed to fire at the same moment
      hp:Math.min(150,70+10*k),damage:Math.min(1.6,.75+.07*k),error:Math.max(.7,1.2-.06*k),speed:Math.min(1.3,.95+.035*k)};
  }
  /* What they carry, by gun number: [first wave it is seen in, how common]. */
  const CARRY={pistol:[1,3],rifle:[1,4],shotgun:[2,2],wr62:[3,3],q9:[3,1],h50:[4,2],ds12:[5,2],sniper:[6,1],sa8:[8,1],mp5:[2,3],uzi:[3,2],ar10:[5,2]};
  function gunFor(n,random=Math.random){
    const list=Object.entries(CARRY).filter(([,[from]])=>n>=from);
    let r=random()*list.reduce((t,[,[,w]])=>t+w,0);
    return Arsenal.IDS.indexOf((list.find(([,[,w]])=>(r-=w)<0)||list[0])[0]);
  }
  /* How they shoot each kind of gun, by its key. burst: rounds. gap and rest: seconds between two rounds,
   * and after a burst. damage: of one hit. near: full damage to here, in metres; it is a third at twice as far. */
  const STYLE=Object.freeze([
    {burst:[2,4],gap:[.11,.15],rest:[.85,1.9],damage:[5.5,9],near:30,error:1,rounds:30},
    {burst:[1,1],gap:[.9,1.1],rest:[1.1,1.8],damage:[16,24],near:8,error:1,rounds:8},
    {burst:[1,3],gap:[.2,.3],rest:[.7,1.5],damage:[5,8],near:18,error:1.1,rounds:12},
    {burst:[1,1],gap:[1.5,2],rest:[2.2,3.2],damage:[22,32],near:60,error:.55,rounds:5}
  ].map(Object.freeze));
  /* Guns that are fired another way than the others on their key. */
  const OWN_STYLE=Object.freeze({
    mp5:{burst:[3,5],gap:[.08,.11],rest:[.8,1.7],damage:[5,8],near:16,error:1,rounds:30},
    uzi:{burst:[4,7],gap:[.06,.08],rest:[.9,1.8],damage:[3.5,6],near:12,error:1.2,rounds:32},
    ar10:{burst:[1,2],gap:[.28,.4],rest:[1,1.9],damage:[11,17],near:45,error:.85,rounds:20}
  });
  const styleOf=gun=>OWN_STYLE[Arsenal.IDS[gun]]||STYLE[Arsenal.slotOf(gun)];
  function hitDamage(gun,dist,n,players=1,random=Math.random){
    const s=styleOf(gun),[a,b]=s.damage;
    return (a+(b-a)*random())*wave(n,players).damage*clamp(1-Math.max(0,dist-s.near)/s.near*.67,.33,1);
  }

  /* The course of a match, on the host. step() once per tick says what has to happen now. */
  class Waves{
    constructor({players=1,random=Math.random}={}){
      Object.assign(this,{players,random});
      this.wave=0;this.next=null;this.left=0;this.enterAt=0; // left: soldiers of this wave still to come in
    }
    get resting(){return this.next!==null||this.wave===0;}
    get now(){return wave(Math.max(1,this.wave),this.players);}
    /** alive: how many soldiers are on the field. Returns {begin}, {clear}, and {enter: gun number} when one should come in. */
    step(tick,alive){
      if(this.wave===0&&this.next===null)this.next=tick+CFG.first;
      const out={};
      if(this.next!==null){
        if(tick<this.next)return out;
        this.wave++;this.next=null;this.left=this.now.size;this.enterAt=tick;out.begin=this.wave;
      }
      if(this.left===0&&alive===0){this.next=tick+CFG.rest;out.clear=this.wave;return out;}
      if(this.left>0&&alive<this.now.atOnce&&tick>=this.enterAt)out.enter=gunFor(this.wave,this.random);
      return out;
    }
    /** The soldier asked for is on the field. If there was no place for him, he is asked for again. */
    entered(tick){this.left--;this.enterAt=tick+CFG.enter;}
    /** What the other players need, and a new host. left here counts those on the field too. */
    state(alive){return {wave:this.wave,next:this.next??0,left:this.left+alive};}
    restore(s,alive,tick){this.wave=s.wave;this.next=s.next||null;this.left=Math.max(0,s.left-alive);this.enterAt=tick+CFG.enter;}
  }
  /** Where a soldier comes in: out of everyone's sight, not close, and not where he would
   *  have to cross the whole map. Without such a place, the furthest from everyone. */
  function entrance(points,players,canSee,random=Math.random){
    if(!points.length||!players.length)return points[0]||null;
    const all=points.map(p=>({p,d:Math.min(...players.map(q=>Math.hypot(p.x-q.x,p.z-q.z)))})).sort((a,b)=>a.d-b.d);
    const good=all.filter(({p,d})=>d>=CFG.far&&!players.some(q=>canSee(q,p))).slice(0,5);
    return good.length?good[Math.min(good.length-1,Math.floor(random()*good.length))].p:all.at(-1).p;
  }

  /* ---- the best wave, kept on this computer: alone and together, for each map ---- */
  const KEY='ironhold.survival.v1',place=(map,players)=>map+(players>1?':squad':':solo');
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  function readBest(store,map,players){
    try{const b=JSON.parse(store.getItem(KEY))?.[place(map,players)];return b&&count(b.wave)&&count(b.kills)?{wave:b.wave,kills:b.kills}:null;}catch{return null;}
  }
  /** Keeps this result if it is better. Returns whether it was. */
  function saveBest(store,map,players,result){
    const was=readBest(store,map,players);
    if(result.wave<1||was&&(was.wave>result.wave||was.wave===result.wave&&was.kills>=result.kills))return false;
    try{let all={};try{all=JSON.parse(store.getItem(KEY))||{};}catch{}
      store.setItem(KEY,JSON.stringify({...all,[place(map,players)]:{wave:result.wave,kills:result.kills}}));}catch{}
    return true;
  }

  /* ---- what arrives over the network; see game-wire.cjs ----
   * guns: what each of the ten soldiers carries. fire: their newest shots, {by, tick, x, y, z} with where each ended. */
  const near=v=>Number.isFinite(v)&&Math.abs(v)<=1000;
  const validState=s=>!!s&&typeof s==='object'&&['wave','next','left'].every(k=>count(s[k]))&&
    Array.isArray(s.guns)&&s.guns.length===CFG.slots&&s.guns.every(n=>count(n)&&n<Arsenal.IDS.length)&&
    Array.isArray(s.fire)&&s.fire.length<=CFG.maxShots&&s.fire.every(f=>!!f&&count(f.by)&&f.by<CFG.slots&&count(f.tick)&&near(f.x)&&near(f.y)&&near(f.z));
  return Object.freeze({CFG,wave,gunFor,styleOf,hitDamage,Waves,entrance,readBest,saveBest,validState});
});
