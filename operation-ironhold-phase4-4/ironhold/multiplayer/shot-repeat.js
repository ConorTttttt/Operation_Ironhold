/* Operation Ironhold: a lost packet should not cost a shot or a step.
 * A shot is still sent once on the reliable track, which resends it after a loss
 * but only a round trip or more later. The next few input packets carry a copy
 * too, so it normally arrives a tick or two late instead. They also carry the last
 * inputs, so the host plays what was pressed rather than guessing at a gap.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdRepeat=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  const REPEAT=Object.freeze({inputs:2,shotPackets:4,maxShots:4});
  /** Joining player: what each input packet should repeat. */
  class Outbox{
    constructor(){this.clear();}
    clear(){this.inputs=[];this.shots=[];}
    fired(shot){this.shots.push({shot,left:REPEAT.shotPackets});
      if(this.shots.length>REPEAT.maxShots)this.shots.shift();}
    /** The message body for this input. */
    packet(input){
      const out={input};
      if(this.inputs.length)out.prev=this.inputs.slice();
      if(this.shots.length)out.shots=this.shots.map(s=>s.shot);
      for(const s of this.shots)s.left--;
      this.shots=this.shots.filter(s=>s.left>0);
      this.inputs.push(input);if(this.inputs.length>REPEAT.inputs)this.inputs.shift();
      return out;
    }
  }
  /** Host: lets each shot through once, whichever copy arrives first. */
  class Inbox{
    constructor(){this.clear();}
    clear(){this.seen=new Set();}
    isNew(seq){
      if(!Number.isSafeInteger(seq)||seq<0||this.seen.has(seq))return false;
      this.seen.add(seq);
      if(this.seen.size>256)this.seen.delete(this.seen.values().next().value);
      return true;
    }
  }
  return Object.freeze({Outbox,Inbox,REPEAT});
});
