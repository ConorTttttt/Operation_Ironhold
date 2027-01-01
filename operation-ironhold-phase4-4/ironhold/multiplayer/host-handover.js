/* Three or four players: who hosts, and who takes over when the host is gone.
 *
 * Everyone has a connection to everyone else and says a few times a second whom
 * they can hear and whom they take for the host. When the host has been silent for
 * a moment, the first player in the agreed order (the best connected, measured in
 * the lobby) who can still hear more than half of those on the field takes over.
 * A smaller group waits instead, so there is never a second match. Each takeover
 * has a higher number (epoch) than the last. Whoever hears a higher one follows it,
 * also a host who comes back, and then plays on as an ordinary player.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdHandover=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* everyMs: between messages. quietMs: when another player counts as gone. hostMs: the
   * same for the host; longer, as a change costs everyone a moment. firstMs: for a host
   * nobody has heard yet, whose game may still be loading. */
  const HANDOVER=Object.freeze({everyMs:250,quietMs:1200,hostMs:2500,firstMs:25000,gapMs:1500});
  class Council{
    constructor({ids,me,order=ids,host=order[0],epoch=0,now=0,cfg}){
      Object.assign(this,{ids,me,order,host,epoch,startedAt:now,updatedAt:now,cfg:{...HANDOVER,...cfg}});
      this.at={};this.said={};
    }
    /** Anything at all came from this player. */
    heard(from,now){if(from!==this.me&&this.ids.includes(from))this.at[from]=now;}
    /** Their connection was closed, so there is no need to wait and see. */
    left(id){if(this.at[id]!==undefined)this.at[id]=-Infinity;}
    /** One of their messages: {host,epoch,hears}. */
    hear(from,m,now){this.heard(from,now);this.said[from]={host:m.host,epoch:m.epoch,hears:m.hears};}
    hears(id,now){
      if(this.at[id]===undefined)return id===this.host&&now-this.startedAt<this.cfg.firstMs;
      return now-this.at[id]<=(id===this.host?this.cfg.hostMs:this.cfg.quietMs);
    }
    message(now){return {host:this.host,epoch:this.epoch,hears:this.ids.filter(id=>id!==this.me&&this.hears(id,now))};}
    lead(epoch){this.host=this.me;this.epoch=epoch;}
    follow(host,epoch){this.host=host;this.epoch=epoch;}
    /** away: who was already off the field. Returns {follow:id,epoch}, {lead:true} or null. */
    update(now,away=[]){
      // This computer slept or hung: what the others sent meanwhile may still be on its way.
      const gap=now-this.updatedAt;this.updatedAt=now;
      if(gap>this.cfg.gapMs){for(const id in this.at)this.at[id]+=gap;this.startedAt+=gap;}
      const near=this.ids.filter(id=>id!==this.me&&this.at[id]!==undefined&&this.hears(id,now));
      const claims=near.filter(id=>this.said[id]?.host===id&&this.said[id].epoch>this.epoch).sort((a,b)=>this.said[b].epoch-this.said[a].epoch);
      if(claims.length){
        const [id]=claims,{epoch}=this.said[id];if(id===this.host){this.epoch=epoch;return null;}
        return {follow:id,epoch};
      }
      if(this.host===this.me||this.hears(this.host,now)||away.includes(this.me))return null;
      const voters=this.ids.filter(id=>id===this.host||!away.includes(id)),most=list=>(list.filter(id=>voters.includes(id)&&id!==this.host).length+1)*2>voters.length;
      const said=near.filter(id=>this.said[id]);
      // Somebody who still hears the host, or already follows another, knows better.
      if(!most(said)||said.some(id=>this.said[id].host!==this.host||this.said[id].hears.includes(this.host)))return null;
      const first=this.order.find(id=>id!==this.host&&voters.includes(id)&&(id===this.me||said.includes(id)&&most(this.said[id].hears)));
      return first===this.me?{lead:true}:null;
    }
  }
  return Object.freeze({Council,HANDOVER});
});
