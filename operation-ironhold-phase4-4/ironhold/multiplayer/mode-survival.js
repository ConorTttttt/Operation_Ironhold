/* Survival, as the list of modes sees it. The waves, the soldiers and the best wave are in
 * survival.js, and the soldiers themselves live in the page: see SURVIVAL in index.html.
 * The side's points are the kills, as usual, and the match ends when nobody is left standing.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes);
  if(node)module.exports=logic;else Modes.define('survival',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes){
  'use strict';
  return {
    begin(core){for(const id of core.ids)core.ration(core.players[id]);},
    spawned(core,id){core.ration(core.players[id]);},
    hud:()=>({life:['YOU ARE DOWN','You come back when this wave is beaten, if someone is still standing.']})
  };
});
