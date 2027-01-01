/* Survival: not built yet. See MODES.md. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes);
  if(node)module.exports=logic;else Modes.define('survival',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes){
  'use strict';
  return {points:()=>0};
});
