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
  function compact(snapshot){
    if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw Error('invalid snapshot');
    const encoded=JSON.stringify(snapshot,(_k,value)=>{
      if(typeof value==='number'){
        if(!Number.isFinite(value))throw Error('non-finite snapshot value');
        return Number.isInteger(value)?value:Math.round(value*SCALE)/SCALE;
      }
      return value;
    });
    if(!encoded||encoded.length>32_768)throw Error('snapshot too large to compact');
    return JSON.parse(encoded);
  }
  return Object.freeze({compact,SCALE});
});
