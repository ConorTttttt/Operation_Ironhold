/* Showing one player's shots on the other player's screen. Presentation only:
 * the host has already decided what each shot hit.
 *
 * A shot is described by where it left from, its aim and its spread, plus how far
 * each bullet got if it struck someone. The other page works out the same bullets
 * with pelletDirections() and finds the walls they hit itself. The description
 * rides in every snapshot for a fifth of a second, so a lost packet costs nothing.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdRemoteShots=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const KEEP_TICKS=12,MAX_SENT=4,STALE_TICKS=30;
  /** Host: one fired shot, from the hit check's answer. */
  function describe({tick,seq,weapon,from,aim,spread,pellets}){
    return {tick,seq,weapon,from:{x:from.x,y:from.y,z:from.z},aim:{x:aim.x,y:aim.y,z:aim.z},spread,
      // Distance to the body each bullet struck, 0 for none. Only guns with one bullet go through
      // someone, so any more distances are the people behind, hit by that same bullet.
      hits:pellets.map(p=>p.status==='hit'?p.distance:0).concat(pellets.length===1?(pellets[0].beyond||[]).map(b=>b.distance):[])};
  }
  /** Host: the shots each snapshot should still carry. */
  class Recent{
    constructor(){this.clear();}
    clear(){this.list=[];}
    add(shot){this.list.push(shot);if(this.list.length>MAX_SENT)this.list.shift();}
    at(tick){this.list=this.list.filter(s=>tick-s.tick<KEEP_TICKS);return this.list;}
  }
  /* Page: holds each shot until the other player is drawn at the moment they fired,
   * so it leaves the gun rather than a spot they have not reached on screen. */
  class Pending{
    constructor(){this.clear();}
    clear(){this.lastSeq=this.lastTick=-1;this.queue=[];}
    /** Takes in a list that may repeat earlier shots. Returns the new ones. A lower number on
     *  a later tick is new too: a bot took over from the player, or gave the place back. */
    add(shots){
      const fresh=shots.filter(s=>{
        if(s.seq<=this.lastSeq&&s.tick<=this.lastTick)return false;
        this.lastSeq=s.seq;this.lastTick=Math.max(this.lastTick,s.tick);return true;});
      this.queue.push(...fresh);
      return fresh;
    }
    /** Shots to draw now, given the host tick on screen. Long overdue ones are dropped. */
    due(view){
      const out=[];
      while(this.queue.length&&this.queue[0].tick<=view){
        const s=this.queue.shift();if(view-s.tick<=STALE_TICKS)out.push(s);}
      return out;
    }
  }
  return Object.freeze({describe,Recent,Pending,KEEP_TICKS,MAX_SENT,STALE_TICKS});
});
