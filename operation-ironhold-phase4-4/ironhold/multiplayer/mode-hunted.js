/* Hunted: everyone for themselves, and one player is the hunted. They are much harder to
 * kill, but everyone else always sees where they are. Whoever kills them becomes the
 * hunted. Only kills by the hunted, or of them, score.
 *
 * Nobody is hunted at first, or after the hunted blows themselves up or leaves. Then the
 * next kill, whoever makes it, scores and decides. play: {hunted: id or null, points}.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes);
  if(node)module.exports=logic;else Modes.define('hunted',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const HEALTH=200,ARMOR=100;  // anyone else has 100 and 50
  const PER_KILL=50;           // health the hunted gets back for a kill
  const STEP=4;                // metres; the bots set out again when the hunted has moved about this far
  function crown(core,id){
    const p=core.players[id];if(!p.alive)return null; // a grenade thrown before dying
    core.setTraits(id,{most:HEALTH});p.hp=HEALTH;p.armor=ARMOR;return id;
  }
  return {
    begin(core){core.play.hunted=null;core.play.points=Object.fromEntries(core.ids.map(id=>[id,0]));},
    killed(core,victim,killer){
      const {play}=core,was=play.hunted;
      if(!killer){if(victim===was)play.hunted=null;return;}
      if(was&&was!==victim&&was!==killer)return; // one hunter killed another
      play.points[killer]++;
      if(killer===was){const p=core.players[killer];if(p.alive)p.hp=Math.min(HEALTH,p.hp+PER_KILL);}
      else play.hunted=crown(core,killer);
    },
    away(core,id,gone){if(gone&&core.play.hunted===id)core.play.hunted=null;},
    points:(play,id)=>play.points[id]||0,
    botTask(play,me,{players}){
      const p=players[play.hunted];if(!p?.alive||play.hunted===me)return null;
      const at=v=>Math.round(v/STEP)*STEP;
      return {foe:play.hunted,go:{x:at(p.x),y:p.y,z:at(p.z)},near:STEP,roam:true};
    },
    hud({hunted},{me,name}){
      if(!hunted)return {line:'THE NEXT KILL MAKES SOMEONE THE HUNTED',tone:'both'};
      if(hunted===me)return {line:'YOU ARE THE HUNTED — EVERYONE SEES YOU',tone:'us'};
      return {line:'KILL '+name(hunted)+' TO BECOME THE HUNTED',tone:'them',
        marks:[{key:'hunted',player:hunted,up:2.3,icon:'◎',tone:'them',pulse:true}]};
    },
    news(before,now,{me,name}){
      if(!before||before.hunted===now.hunted)return [];
      if(now.hunted===me)return [{text:'YOU ARE THE HUNTED',detail:'DOUBLE HEALTH, BUT EVERYONE SEES YOU',sound:'round'}];
      if(now.hunted)return [{text:name(now.hunted)+' IS THE HUNTED',detail:'FOLLOW THE MARKER',bad:true,sound:'round'}];
      return [{text:'NOBODY IS HUNTED',detail:'THE NEXT KILL DECIDES'}];
    }
  };
});
