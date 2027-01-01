/* What a player has to do for each skin. It is worked out from their match record, which counts
 * only matches that every player in them confirmed: see get_record in holochain/README.md. Practice against bots is never in it.
 *
 * The game does not reach those records by itself. Whoever runs it (Game Hub) sets
 *   window.ironholdRecords = async () => record
 * before this page's scripts run, where record is what get_record answers. Without it, every
 * skin is open. Skins are looks only: friends can agree on made-up results, and a changed copy
 * of the game can show anything on its own PC, so never hang a prize on this.
 *
 * Count things that make for good matches: finishing, winning and trying every mode.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdAchievements=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* What each skin needs is not decided yet: the list below is a draft. While this is false every skin is
   * open, even with match records, and the skins screen says nothing about unlocking. */
  const DECIDED=false;
  const MODES=['duel','gun_game','teams','free_for_all','coop'];
  const EMPTY=Object.freeze({won:0,drew:0,lost:0,finished:0,kills:0});
  /** One mode's numbers. The record leaves out modes that were never played. */
  const of=(record,mode)=>({...EMPTY,...(record.modes||[]).find(m=>m.mode===mode)});
  const finished=m=>m.won+m.drew+m.lost+m.finished, // finished: in modes that nobody wins, such as Survival
    sum=(record,modes,f)=>modes.reduce((n,mode)=>n+f(of(record,mode)),0);
  const wins=(...modes)=>record=>sum(record,modes,m=>m.won);
  /* skin: its id in gun-skins.js. done: how far along, out of `need`. */
  const ACHIEVEMENTS=[
    {skin:'thicket',name:'First boots down',task:'Finish 1 match',need:1,done:r=>sum(r,MODES,finished)},
    {skin:'dune',name:'Regular',task:'Finish 10 matches',need:10,done:r=>sum(r,MODES,finished)},
    {skin:'shard',name:'One on one',task:'Win 5 duels',need:5,done:wins('duel')},
    {skin:'whiteout',name:'Cold front',task:'Clear 3 co-op missions',need:3,done:wins('coop')},
    {skin:'hazard',name:'Every man out',task:'Win 3 free-for-alls',need:3,done:wins('free_for_all')},
    {skin:'hive',name:'Hive mind',task:'Win 5 team matches',need:5,done:wins('teams')},
    {skin:'tempered',name:'Through the fire',task:'Win 5 gun games',need:5,done:wins('gun_game')},
    {skin:'ridgeline',name:'Whole map',task:'Finish all 5 modes',need:5,done:r=>MODES.filter(mode=>finished(of(r,mode))>0).length},
    {skin:'ember',name:'Hot hands',task:'Get 150 kills in duels',need:150,done:r=>of(r,'duel').kills},
    {skin:'gilt',name:'Gold standard',task:'Win 50 matches',need:50,done:wins(...MODES)}
  ];
  const forSkin=id=>ACHIEVEMENTS.find(a=>a.skin===id)||null;
  /** {done, need, open} for a skin. No record, or a skin nobody has to earn: open. */
  function progress(id,record){
    const a=forSkin(id);
    if(!a)return {done:0,need:0,open:true};
    if(!record)return {done:0,need:a.need,open:true};
    const done=Math.min(a.need,a.done(record));return {done,need:a.need,open:done>=a.need};
  }
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  // Newer modes than this list knows are fine: they count for no skin yet.
  const validRecord=r=>!!r&&Array.isArray(r.modes)&&r.modes.length<=64&&new Set(r.modes.map(m=>m&&`${m.mode} ${m.kind||''}`)).size===r.modes.length&&
    r.modes.every(m=>m&&/^[a-z0-9_-]{1,24}$/.test(m.mode)&&['won','drew','lost','kills'].every(k=>count(m[k]))&&(m.finished===undefined||count(m.finished)));
  /* Keeps the latest record, as the page needs answers at once. A match counts only when every player's
   * report has arrived, so after one the record is read again for about a minute.
   *   read   the function that fetches the record, or nothing
   *   store  where the last one is kept, so that a slow start doesn't lock what was earned
   *   change(newly)  called with the ids of skins that have just opened, after each new record */
  class Progress{
    constructor({read=null,store=null,change=()=>{},wait=(f,ms)=>setTimeout(f,ms)}={}){
      Object.assign(this,{read,store,change,wait,record:null,known:false,round:0});
      if(!read)return;
      try{const r=JSON.parse(store?.getItem('ironhold.record.v1'));if(validRecord(r)){this.record=r;this.known=true;}}catch{}
      this.record=this.record||{modes:[]};
    }
    /** Whether skins have to be earned here at all. */
    get locks(){return !!this.read;}
    of(id){return progress(id,this.record);}
    async refresh(){
      if(!this.read)return false;
      let r;try{r=await this.read();}catch{return false;}
      if(!validRecord(r))return false;
      const before=this.record,first=!this.known,newly=ACHIEVEMENTS.map(a=>a.skin).filter(id=>!progress(id,before).open&&progress(id,r).open);
      this.record=r;this.known=true;
      try{this.store?.setItem('ironhold.record.v1',JSON.stringify(r));}catch{}
      this.change(first?[]:newly);return true;
    }
    /** After a match: now, then a few more times while the other players' reports come in. */
    afterMatch(){
      if(!this.read)return;
      const round=++this.round,next=n=>{if(round!==this.round)return;this.refresh();if(n<7)this.wait(()=>next(n+1),3000*1.4**n);};
      next(0);
    }
  }
  return Object.freeze({DECIDED,ACHIEVEMENTS,MODES,forSkin,progress,validRecord,Progress});
});
