/* Operation Ironhold: transport-only snapshot quantization.
 * The authoritative host must NEVER use these rounded values to simulate hits,
 * movement, collisions, health or damage. The output is presentation state.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdNetSnapshot=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  const SCALE=1000; // sub-centimeter position resolution, ~0.057 deg angles
  // The joining player replays its own movement from this state. Rounding it can
  // leave it a fraction of a millimetre inside a wall, where collision takes a
  // different path from the host's and the view jumps, so these stay exact.
  const MOTION=['x','y','z','vx','vy','vz'];
  /* With more than four players a snapshot has no room for everything about everyone. What can't
   * be seen on them, or hardly ever changes, then comes for a few at a time, and the page
   * remembers the rest. A player sent in brief is one without an inventory. */
  const SLOW=['inventory','mag','reserve','guns','kit','skins','own','gear','grenades','medkits','wind','jumpsLeft','prevJump','reloadWeapon'],FULL_UP_TO=4;
  /** Takes out of a snapshot what is known already of everyone for whom full(id) is false. */
  function brief(snapshot,full){
    return {...snapshot,players:Object.fromEntries(Object.entries(snapshot.players).map(([id,p])=>{
      if(full(id))return [id,p];
      const out={...p};for(const k of SLOW)delete out[k];return [id,out];}))};
  }
  /** Puts it back. */
  class Whole{
    constructor(){this.clear();}
    clear(){this.known={};this.revision=null;}
    /** The whole snapshot, or null while something about someone is still to come. */
    add(s){
      if(s.matchRevision!==this.revision){this.clear();this.revision=s.matchRevision;}
      const players={};let all=true;
      for(const id in s.players){const p=s.players[id];
        if(p.inventory)this.known[id]=Object.fromEntries(SLOW.filter(k=>k in p).map(k=>[k,p[k]]));
        if(!this.known[id])all=false;
        players[id]=p.inventory?p:{...p,...this.known[id]};}
      return all?{...s,players}:null;
    }
  }
  function compact(snapshot,{exactPlayer=null}={}){
    if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw Error('invalid snapshot');
    const encoded=JSON.stringify(snapshot,(_k,value)=>{
      if(typeof value==='number'){
        if(!Number.isFinite(value))throw Error('non-finite snapshot value');
        return Number.isInteger(value)?value:Math.round(value*SCALE)/SCALE;
      }
      return value;
    });
    if(!encoded||encoded.length>32_768)throw Error('snapshot too large to compact');
    const out=JSON.parse(encoded),exact=exactPlayer&&snapshot.players?.[exactPlayer];
    // A climb follows its own fixed path, and its extra fields need the packet room.
    if(exact&&!exact.mantleT)for(const k of MOTION)out.players[exactPlayer][k]=exact[k];
    return out;
  }
  return Object.freeze({compact,brief,Whole,FULL_UP_TO,SCALE});
});
