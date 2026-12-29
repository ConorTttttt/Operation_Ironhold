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
  return Object.freeze({compact,SCALE});
});
