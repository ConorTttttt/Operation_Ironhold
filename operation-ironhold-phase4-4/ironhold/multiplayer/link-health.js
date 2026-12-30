/* Operation Ironhold: carry on after a short connection dropout.
 *
 * This decides when to wait for the other player and when to give up. It knows
 * nothing about MoQ, sockets or the page, so the connection can be replaced: the
 * game only needs a channel with
 *   postMessage(message)   send one game message; may drop it while disconnected
 *   onmessage({data})      a message from the other player
 *   onstatus({state})      optional: 'ready' when usable, 'error' when it is not
 *   onclose()              optional: the channel will not come back
 * A channel that reconnects by itself needs to do nothing else. Both games send
 * small messages while waiting, and carry on from the same moment when one arrives.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdLink=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  const LINK=Object.freeze({quietMs:700,graceMs:20000,matchGraceMs:60000,pingMs:250});
  class LinkHealth{
    constructor(options={}){this.cfg={...LINK,...options};this.clear();}
    clear(){this.state='up';this.waitedMs=0;this.totalMs=0;}
    get waiting(){return this.state==='waiting';}
    /** Time left before this dropout ends the match. */
    get leftMs(){return Math.max(0,Math.min(this.cfg.graceMs-this.waitedMs,this.cfg.matchGraceMs-this.totalMs));}
    /** Call every frame. Returns 'lost', 'resumed', or '' when nothing changed. */
    update({active,quietMs,frameMs}){
      if(!active||quietMs<=this.cfg.quietMs){
        const back=active&&this.state!=='up';this.state='up';this.waitedMs=0;
        return back?'resumed':'';
      }
      if(this.state==='lost')return '';
      this.state='waiting';
      // Count time this game was running, so waking a sleeping tab doesn't end the match.
      const step=Math.min(Math.max(0,frameMs),250);this.waitedMs+=step;this.totalMs+=step;
      if(this.leftMs>0)return '';
      this.state='lost';return 'lost';
    }
  }
  return Object.freeze({LinkHealth,LINK});
});
