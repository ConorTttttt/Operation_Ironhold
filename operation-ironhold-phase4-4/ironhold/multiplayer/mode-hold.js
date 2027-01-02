/* Hold the point. One circle on the map scores a point a second for a team that has it to
 * itself, and every minute it moves somewhere else. See MODES.md for what each part does.
 *
 * play: at [x, z] of the circle; until, the tick it moves; who has it, a team, 2 when both are
 * in it or -1 when nobody is; t, the ticks each team has held it.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes);
  if(node)module.exports=logic;else Modes.define('hold',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes){
  'use strict';
  const RADIUS=3,STAY=3600,SECOND=60;
  const where=s=>({x:s.at[0],y:0,z:s.at[1]}),held=(s,team)=>Math.floor(s.t[team]/SECOND);
  function move(core,to){const s=core.play;s.at=[to.x,to.z];s.until=core.tick+STAY;s.who=-1;}
  return {
    begin(core){core.play.t=[0,0];move(core,core.zones?.[0]||{x:0,z:0});},
    step(core){
      const s=core.play;
      if(core.tick>=s.until){
        const others=(core.zones||[]).filter(z=>z.x!==s.at[0]||z.z!==s.at[1]);
        if(others.length)move(core,core.pickFrom(others));else s.until=core.tick+STAY;
      }
      const here=new Set(core.ids.filter(id=>core.players[id].alive&&Modes.inside(core.players[id],where(s),RADIUS)).map(id=>core.teams[id]));
      s.who=here.size===2?2:here.size?[...here][0]:-1;
      if(s.who===0||s.who===1)s.t[s.who]++;
    },
    /** Coming back beside a teammate doesn't mean coming back on the point. */
    keepOut:core=>[{...where(core.play),r:8}],
    points:(s,id,{teams})=>s.t?held(s,teams[id]):0,
    botTask:s=>({go:where(s),near:RADIUS-.7}),
    hud(s,{mine,tick}){
      const tone=s.who===2?'both':s.who===-1?'':s.who===mine?'us':'them',left=Math.max(0,Math.ceil((s.until-tick)/60));
      return {tone,line:{'':'NOBODY HAS THE POINT',us:'YOUR TEAM HAS THE POINT',them:'THE ENEMY HAS THE POINT',both:'BOTH TEAMS ARE ON THE POINT'}[tone]+` · MOVES IN ${left}`,
        rings:[{...where(s),r:RADIUS,tone}],marks:[{key:'point',...where(s),up:2.4,icon:'◎',tone}]};
    },
    news(was,now,{mine}){
      if(!was||was.at.join()!==now.at.join())return [{text:was?'THE POINT HAS MOVED':'HOLD THE POINT',detail:'FOLLOW THE MARKER'}];
      if(was.who===now.who)return [];
      if(now.who===mine)return [{text:'YOU HAVE THE POINT'}];
      return now.who===1-mine?[{text:'THE ENEMY HAS THE POINT',bad:true}]:[];
    }
  };
});
