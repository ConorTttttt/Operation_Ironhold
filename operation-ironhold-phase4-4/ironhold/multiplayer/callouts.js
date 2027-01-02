/* What is called out during a match: two kills with one bullet, kills in quick succession, kills in a row without dying,
 * being the last one standing, and who there is to get back at. It only counts what each PC is told anyway. Words, no voices.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdCallouts=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const QUICK_MS=4000,QUICK={2:'DOUBLE KILL',3:'TRIPLE KILL',4:'QUAD KILL'};
  /** Soldiers of the computer fall much more easily than players, so it takes more of them. */
  const marks=(run,soldiers)=>soldiers?run%10===0:run===3||run%5===0;
  class Runs{
    constructor(){this.clear();}
    clear(){this.by={};}
    /** `by` killed `target`, at `now` ms. by: null for the computer. Says what there is to call out, or null:
     *  {run, quick, one, title, detail}. run is set when it is a round number, quick when it is worth saying,
     *  one when a bullet killed more than one, wall when it came through cover. shot: the number of the shot,
     *  if its bullet can go through people. */
    kill(by,target,now,soldiers=false,shot=null,wall=false){
      this.died(target);
      if(!by||by===target)return null;
      const s=this.by[by]??={run:0,quick:0,at:-Infinity,shot:null,one:0};
      s.quick=now-s.at<=QUICK_MS?s.quick+1:1;s.at=now;s.run++;
      s.one=shot!==null&&shot===s.shot?s.one+1:1;s.shot=shot;const one=s.one>1?s.one:0;
      const run=marks(s.run,soldiers)?s.run:0,quick=s.quick>=(soldiers?3:2)?s.quick:0;
      if(!run&&!quick&&!one&&!wall)return null;
      const row=run?run+' KILLS IN A ROW':'',fast=quick?QUICK[quick]||quick+' QUICK KILLS':'';
      const all=[one?'COLLATERAL'+(one>2?' x'+one:''):'',quick>one?fast:'',row,wall?'THROUGH COVER':''].filter(Boolean);
      return {run,quick,one,wall,title:all[0],detail:all.slice(1).join(' · ')};
    }
    died(id){delete this.by[id];}
    /** How many `id` has killed in quick succession, as of their last kill. */
    quick(id){return this.by[id]?.quick||1;}
  }
  /** Watches how many of each side are still up, where the dead stay dead for a while. */
  class Standing{
    constructor(){this.clear();}
    clear(){this.round=null;this.us=this.foes=0;}
    /** round: changes when everyone is back. us, foes: the ids still up; foes is null against the computer.
     *  Returns {last: id} when one of `us` is the only one left, {foe: id} for the other side, or null. */
    update(round,us,foes=null){
      if(round!==this.round){this.round=round;this.us=us.length;this.foes=foes?foes.length:0;return null;}
      const mine=us.length===1&&this.us>1,theirs=foes?.length===1&&this.foes>1&&us.length>0;
      this.us=us.length;this.foes=foes?foes.length:0;
      if(foes&&!foes.length)return null; // the round is won
      return mine?{last:us[0]}:theirs?{foe:foes[0]}:null;
    }
  }
  /** Whoever last killed this player, until this player gets them back. id: theirs, or null. */
  class Rival{
    constructor(){this.clear();}
    clear(){this.id=null;}
    kill(me,by,target,isFriend){
      if(target===me){if(by&&by!==me&&!isFriend(by))this.id=by;}
      else if(by===me&&target===this.id)this.id=null;
    }
  }
  return Object.freeze({QUICK_MS,Runs,Standing,Rival});
});
