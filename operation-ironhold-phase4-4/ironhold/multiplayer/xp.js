/* Points during a match, and the XP, levels and ranks they add up to. Every point is a point of XP.
 *
 * Each PC counts for itself from what it is told anyway, so nothing here is sent to anyone or can change
 * a match. Friends can change their own copy, so it is for pride and looks only: never hang an advantage
 * on it. Match records that every player signed are something else, see achievements.js.
 *
 * In the app the progress is one file on the player's PC (launcher/progress.cjs, which uses this file
 * too). The page's address can change from one start to the next, and with it what the browser
 * remembers, so the browser only keeps a copy and whatever has not reached the app yet.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdXP=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* points; pop: the words beside the crosshair; row: the line in the breakdown after the match. */
  const P=(points,pop,row)=>Object.freeze({points,pop,row});
  const FOR=Object.freeze({
    kill:P(100,'KILL','Kills'),bot:P(50,'BOT DOWN','Bots'),soldier:P(50,'SOLDIER DOWN','Soldiers'),
    head:P(25,'HEADSHOT','Headshots'),assist:P(50,'ASSIST','Assists'),
    quick:P(50,'QUICK KILLS','Quick kills'),streak:P(50,'KILLS IN A ROW','Kills in a row'),revenge:P(50,'REVENGE','Revenge'),
    plant:P(150,'CHARGE PLANTED','Charges planted'),defuse:P(200,'CHARGE MADE SAFE','Charges made safe'),
    clutch:P(150,'LAST ONE, ROUND SAVED','Rounds saved alone'),round:P(50,'ROUND WON','Rounds won'),
    carry:P(200,'CASE BROUGHT HOME','Cases brought home'),carried:P(50,'TEAM BROUGHT IT HOME','Cases your team brought home'),
    hold:P(10,'HOLDING THE POINT','Seconds on the point'),hunted:P(50,'HUNTED BROUGHT DOWN','Hunted brought down'),
    target:P(150,'TARGET DONE','Targets done'),helped:P(75,'TARGET DONE','Targets done together'),
    wave:P(50,'WAVE BEATEN','Waves beaten'),back:P(75,'TEAMMATES BACK UP','Teammates brought back'),
    finish:P(40,'','Match played'),win:P(200,'','Victory'),draw:P(100,'','Draw'),mission:P(500,'','Mission complete'),best:P(100,'','New best wave')
  });
  const HOLD_EVERY=5,ASSIST_MS=10000,SAME_MS=1000;

  /* ---- levels ---- */
  /** XP from this level to the next. */
  const need=level=>Math.min(5000,500+250*level);
  /** {level, into, need}: how far into which level. */
  function levelAt(xp){let level=1,into=Math.max(0,Math.floor(xp)||0);while(into>=need(level))into-=need(level++);return {level,into,need:need(level)};}
  const RANKS=Object.freeze([[1,'Recruit'],[3,'Private'],[6,'Lance corporal'],[10,'Corporal'],[15,'Sergeant'],[20,'Staff sergeant'],[26,'Sergeant major'],
    [32,'Lieutenant'],[38,'Captain'],[44,'Major'],[50,'Colonel'],[60,'Brigadier'],[75,'General']]);
  const rankOf=level=>RANKS.findLast(r=>r[0]<=level)[1];
  /** The steps of a bar that fills from one amount to another: [{level, from, to, up}], from and to between 0 and 1. */
  function climb(before,after){
    const a=levelAt(before),b=levelAt(after),out=[];
    for(let level=a.level;level<=b.level;level++)out.push({level,from:level===a.level?a.into/a.need:0,to:level===b.level?b.into/b.need:1,up:level<b.level});
    return out;
  }

  /* ---- what is kept ---- */
  const SUMS=['xp','matches','wins','kills','heads','secs'],BESTS=['kills','streak','shot','heads','score'],KEEP=100;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const fresh=()=>({v:1,...Object.fromEntries(SUMS.map(k=>[k,0])),best:Object.fromEntries(BESTS.map(k=>[k,0])),done:[]});
  const valid=p=>!!p&&typeof p==='object'&&SUMS.every(k=>count(p[k]))&&!!p.best&&BESTS.every(k=>count(p.best[k]))&&Array.isArray(p.done);
  const validReceipt=r=>!!r&&typeof r==='object'&&typeof r.id==='string'&&/^[\w-]{8,40}$/.test(r.id)&&SUMS.every(k=>count(r[k])&&r[k]<=200000)&&r.matches<=1&&r.wins<=1&&!!r.best&&BESTS.every(k=>count(r.best[k])&&r.best[k]<=200000);
  /** The progress after one more match. The same match never counts twice, so it can be sent again when in doubt. */
  function add(p,r){
    if(p.done.includes(r.id))return p;
    const out={...p,best:{...p.best},done:[...p.done,r.id].slice(-KEEP)};
    for(const k of SUMS)out[k]+=r[k];
    for(const k of BESTS)out.best[k]=Math.max(out.best[k],r.best[k]);
    return out;
  }
  /** Which personal bests a match has beaten. A first match has nothing to beat. */
  const records=(p,r)=>p.matches?BESTS.filter(k=>r.best[k]>p.best[k]):[];

  const COPY='ironhold.progress.v1',WAITING='ironhold.progress.waiting.v1';
  /* The page's side of it. local: localStorage or the like. ask(receipt or null): sends it to the app and
   * resolves to the progress there, or is left out when the page doesn't come from the app. */
  class Store{
    constructor({local,ask=null}){Object.assign(this,{local,ask});const p=this.read(COPY);this.kept=valid(p)?p:fresh();}
    read(key){try{return JSON.parse(this.local.getItem(key));}catch{return null;}}
    write(key,v){try{this.local.setItem(key,JSON.stringify(v));}catch{}}
    get waiting(){const w=this.read(WAITING);return Array.isArray(w)?w.filter(validReceipt):[];}
    get progress(){return this.waiting.reduce(add,this.kept);}
    keep(p){if(valid(p)){this.kept=p;this.write(COPY,p);}}
    /** Reads the app's file, after sending what it has not had yet. */
    async load(){
      if(!this.ask)return this.progress;
      try{this.keep(await this.ask(null));for(const r of this.waiting)await this.send(r);}catch{}
      return this.progress;
    }
    async send(r){
      const p=await this.ask(r);if(!valid(p)||!p.done.includes(r.id))return;
      this.keep(p);this.write(WAITING,this.waiting.filter(w=>w.id!==r.id));
    }
    /** One more match. What it changed is known at once: {before, after, records}. */
    add(r){
      const before=this.progress,after=add(before,r);
      if(this.ask){this.write(WAITING,[...this.waiting,r].slice(-KEEP));this.send(r).catch(()=>{});}else this.keep(after);
      return {before,after,records:records(before,r)};
    }
  }

  /* ---- what the modes give points for, seen from how the match was a moment ago ---- */
  /* seen: {rules, play, survival, ids, teams, players, missionDone}. Returns [{id, key, n}]: who did what, and how many times. */
  class Watch{
    constructor(Modes){this.Modes=Modes;this.was=null;this.held={};this.alone={};}
    step(seen){
      const was=this.was,out=[],give=(id,key,n=1)=>{if(id)out.push({id,key,n});};
      const now=this.was=JSON.parse(JSON.stringify({play:seen.play||null,survival:seen.survival||null,up:seen.ids.filter(id=>seen.players?.[id]?.alive)}));
      const {ids,teams,rules}=seen,side=t=>ids.filter(id=>teams?.[id]===t),s=now.play,p=was?.play;
      if(rules==='charge'&&s?.won){
        if(p?.r!==s.r)this.alone={};
        if(s.ph!=='rest')for(const t of [0,1]){
          const up=side(t).filter(id=>!s.out.includes(id));
          if(up.length===1&&side(t).length>1&&side(1-t).some(id=>!s.out.includes(id)))this.alone[t]=up[0];
        }
        if(p?.ph==='fight'&&s.ph==='set'&&p.r===s.r)give(p.do?.[0],'plant');
        if(p&&p.ph!=='rest'&&s.ph==='rest'&&s.last){
          const [t,how]=s.last;if(how==='safe')give(p.do?.[0],'defuse');
          for(const id of side(t))give(id,'round');
          give(this.alone[t],'clutch');
        }
      }else if(rules==='case'&&p?.won)for(const t of [0,1]){
        if(s.won[t]>p.won[t])for(const id of side(t))give(id,id===s.last?'carry':'carried');
      }else if(rules==='hold'&&p?.t){
        const ticks=s.who===0||s.who===1?Math.max(0,Math.min(60,s.t[s.who]-p.t[s.who])):0;
        if(ticks)for(const id of side(s.who))if(now.up.includes(id)&&this.Modes.inside(seen.players[id],{x:s.at[0],y:0,z:s.at[1]},3)){
          this.held[id]=(this.held[id]||0)+ticks;
          if(this.held[id]>=HOLD_EVERY*60){this.held[id]-=HOLD_EVERY*60;give(id,'hold',HOLD_EVERY);}
        }
      }else if(rules==='hunted'&&p?.hunted&&s.hunted&&s.hunted!==p.hunted&&s.points[s.hunted]>(p.points[s.hunted]||0))give(s.hunted,'hunted');
      else if(s?.c&&p?.c)s.c.forEach((done,i)=>{if(done&&!p.c[i])for(const id of ids)give(id,p.do?p.do[0]===id?'target':'helped':'target');});
      const w=now.survival,v=was?.survival;
      if(rules==='survival'&&w?.next&&v&&!v.next&&v.wave===w.wave&&w.wave>0)for(const id of was.up){give(id,'wave',Math.min(4,Math.ceil(w.wave/3)));give(id,was.up.length<ids.length?'back':'');}
      return out.filter(e=>e.key);
    }
  }

  /* ---- one match ---- */
  /* me: this player's id. said(list): what was just earned, [{key, points, text}], to show beside the crosshair. */
  class Tally{
    constructor({me,said=()=>{}}){Object.assign(this,{me,said,rows:{},total:0,people:{},hits:{},fell:{},run:0,best:0,over:false});}
    person(id){return this.people[id]??={id,points:0,kills:0,heads:0,far:0};}
    /** Only this player's own are shown and kept. */
    give(key,{n=1,points=FOR[key].points*n,text=FOR[key].pop}={}){
      const row=this.rows[key]??={key,n:0,points:0};row.n+=n;row.points+=points;this.total+=points;
      if(text)this.said([{key,points,text}]);
    }
    /** This player hurt someone, who may fall to somebody else. */
    hit(target,now){this.hits[target]=now;}
    /** kind: 'kill' for a person, or 'bot' or 'soldier'. far: metres, when a bullet did it. call: what callouts.js made of it. */
    kill({by,target,kind='kill',head=false,far=0,call=null,now}){
      if(now-(this.fell[target]??-Infinity)<SAME_MS)return; // told twice
      this.fell[target]=now;const mine=by===this.me,helped=now-(this.hits[target]??-Infinity)<=ASSIST_MS;
      this.died(target);if(!by||by===target)return;
      const p=this.person(by);p.kills++;p.points+=FOR[kind].points+(head?FOR.head.points:0);if(head)p.heads++;p.far=Math.max(p.far,Math.round(far));
      const worth=kind==='kill'?1:.5; // the computer's side falls more easily
    if(!mine){if(helped)this.give('assist',{points:FOR.assist.points*worth});return;}
      this.best=Math.max(this.best,++this.run);
      this.give(kind);if(head)this.give('head');
      if(call?.quick)this.give('quick',{points:Math.min(4,call.quick-1)*FOR.quick.points*worth,text:call.title});
      if(call?.run)this.give('streak',{points:FOR.streak.points*(call.run>=5?2:1)*worth,text:call.run+' KILLS IN A ROW'});
    }
    died(id){delete this.hits[id];if(id===this.me)this.run=0;}
    /** What Watch saw. */
    did(list){for(const {id,key,n} of list){this.person(id).points+=FOR[key].points*n;if(id===this.me)this.give(key,{n});}}
    /** The match is over. rivals: whether there was a person on another side; mission: a whole mission, done; best: a best wave. */
    finish({win=false,draw=false,secs=0,rivals=false,mission=0,best=false}){
      if(this.over)return;this.over=true;secs=Math.max(0,secs||0);this.secs=Math.round(secs);this.won=win;
      // A match that ended as soon as it began is worth less, however it ended.
      const k=Math.min(1,secs/60),five=v=>Math.round(v/5)*5,more=(key,points)=>{if(points>0)this.give(key,{points,text:''});};
      more('finish',five(Math.min(300,secs/60*FOR.finish.points)));
      if(mission)more('mission',win?mission:0);else if(best)more('best',FOR.best.points);
      else if(draw)more('draw',five(FOR.draw.points*k*(rivals?1:.5)));else if(win)more('win',five(FOR.win.points*k*(rivals?1:.5)));
    }
    /** The lines of the breakdown, the ones about the match itself last: [{key, label, n, points}]. n is 0 where it says nothing. */
    breakdown(){return Object.keys(FOR).filter(k=>this.rows[k]).map(k=>({key:k,label:FOR[k].row,n:['finish','win','draw','mission','best'].includes(k)?0:this.rows[k].n,points:this.rows[k].points}));}
    /** What goes into the progress. */
    receipt(id){
      const p=this.person(this.me);
      return {id,xp:this.total,matches:this.over?1:0,wins:this.over&&this.won?1:0,kills:p.kills,heads:p.heads,secs:this.secs||0,
        best:{kills:p.kills,streak:this.best,shot:p.far,heads:p.heads,score:this.total}};
    }
    /** {best, far, heads}: who did best at each, or null when nobody did. Assists aren't in it, as each PC only knows its own. */
    awards(ids){
      const top=f=>ids.map(id=>this.person(id)).reduce((a,b)=>f(b)>(a?f(a):0)?b:a,null);
      return {best:top(p=>p.points),far:top(p=>p.far),heads:top(p=>p.heads)};
    }
  }
  return Object.freeze({FOR,RANKS,need,levelAt,rankOf,climb,fresh,valid,validReceipt,add,records,Store,Watch,Tally});
});
