/* Steal the case. One briefcase starts in the middle, and a team scores by carrying it home.
 * Whoever has it is slower, can only use their pistol, and drops it where they die.
 *
 * play: mid, [x, z] where it starts; base, [x, z] of each team's base; at, [x, y, z] where it is
 * lying, or missing while someone has it; who, the player carrying it; lie, the tick it goes back to
 * the middle, or 0 when it is there; back, the tick it appears again after a team scored; seen,
 * [x, y, z] where the carrier was every few seconds, which is all the other team is shown; won.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes);
  if(node)module.exports=logic;else Modes.define('case',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes){
  'use strict';
  const LIMIT=Modes.get('case').play.limit,RADIUS=3,REACH=1.5,PISTOL=2,PACE=.8,LIE=1200,BACK=240,SEEN=180;
  const spot=([x,z])=>({x,y:0,z}),point=([x,y,z])=>({x,y,z});
  /** A middle and two bases as far from it as each other, on foot. Which base is whose is a toss-up. */
  function layout(core){
    const zones=core.zones||[];let best=null,most=-Infinity;
    for(const mid of zones)for(let i=0;i<zones.length;i++)for(let j=i+1;j<zones.length;j++){
      const a=zones[i],b=zones[j];if(a===mid||b===mid)continue;
      const p=Modes.walk(mid,a),q=Modes.walk(mid,b),score=Math.min(p,q,38)-3*Math.abs(p-q)+Math.min(Modes.walk(a,b),60)*.4-Modes.flat(mid,zones[0])*.7;
      if(score>most){most=score;best={mid,base:[a,b]};}
    }
    best||={mid:{x:0,z:0},base:[{x:0,z:-20},{x:0,z:20}]};
    if(core.random()<.5)best.base.reverse();
    return best;
  }
  const seat=s=>{s.at=[s.mid[0],0,s.mid[1]];s.lie=0;};
  /** It falls where its carrier was. */
  function drop(core,id){
    const s=core.play,p=core.players[id];if(s.who!==id)return;
    const floor=core.env.ground(p.x,p.z,p.y+.3);
    delete s.who;delete s.seen;s.at=[p.x,Number.isFinite(floor)?floor:0,p.z].map(Modes.cm);s.lie=core.tick+LIE;
  }
  return {
    begin(core){
      const {mid,base}=layout(core);Object.assign(core.play,{mid:[mid.x,mid.z],base:base.map(b=>[b.x,b.z]),won:[0,0]});seat(core.play);
      // The first of a team goes to their base, and the rest beside them.
      for(const id of core.ids)core.players[id].alive=false;
      for(const id of core.ids)if(!core.away.has(id))core.respawn(id,core.besideTeam(id)||undefined);
    },
    /** Around their own base, but not where the case is just around the corner. */
    places(core,id){
      const s=core.play,zone=q=>(core.zones||[]).find(z=>z.x===q[0]&&z.z===q[1])||spot(q),base=zone(s.base[core.teams[id]]),mid=zone(s.mid);
      const far=Modes.walk(mid,base)*.7,ok=core.spawnPoints?.filter(p=>Modes.walk(mid,p)>=far);
      return ok?.sort((p,q)=>Modes.walk(base,p)-Modes.walk(base,q)).slice(0,3);
    },
    /** Nor beside a teammate who is about to take it, or at the enemy's base. */
    keepOut:(core,id)=>{const s=core.play;return [{...spot(s.base[1-core.teams[id]]),r:14},...(s.at?[{...point(s.at),r:12}]:[])];},
    killed:(core,id)=>drop(core,id),
    away:(core,id,gone)=>{if(gone)drop(core,id);},
    step(core){
      const s=core.play;
      if(s.back){if(core.tick<s.back)return;delete s.back;seat(s);}
      if(s.who){
        const p=core.players[s.who],team=core.teams[s.who];
        if(Modes.inside(p,spot(s.base[team]),RADIUS)){s.won[team]++;s.last=s.who;core.setTraits(s.who);delete s.who;delete s.seen;s.back=core.tick+BACK;}
        else if((core.tick-s.took)%SEEN===0)s.seen=[p.x,p.y,p.z].map(Modes.cm);
        return;
      }
      if(s.lie&&core.tick>=s.lie)seat(s);
      let best=null,least=REACH; // the nearest to it gets it
      for(const id of core.ids){const p=core.players[id],d=Modes.flat(p,point(s.at));if(p.alive&&!p.throwAt&&Math.abs(p.y-s.at[1])<1.2&&d<least){least=d;best=id;}}
      if(!best)return;
      const p=core.players[best];core.endProtection(best);core.setTraits(best,{only:PISTOL,pace:PACE});
      s.who=best;s.took=core.tick;s.seen=[p.x,p.y,p.z].map(Modes.cm);delete s.at;s.lie=0;
    },
    points:(s,id,{teams})=>s.won?s.won[teams[id]]:0,
    botTask(s,me,{players,teams}){
      if(s.who===me)return {go:spot(s.base[teams[me]]),near:1.5,rush:true};
      if(s.who&&teams[s.who]===teams[me]){const p=players[s.who];return {go:{x:p.x,y:p.y,z:p.z},near:5};}
      if(s.who)return {go:point(s.seen),near:4,foe:s.who};
      return {go:s.at?point(s.at):spot(s.mid),near:s.at?.8:5,rush:!!s.at&&Modes.flat(players[me],point(s.at))<7};
    },
    hud(s,{mine,me,tick,teams,name}){
      const marks=[],rings=[],objects=[],home=spot(s.base[mine]),ours=s.who&&teams[s.who]===mine;
      rings.push({...home,r:RADIUS,tone:'us'},{...spot(s.base[1-mine]),r:RADIUS,tone:'them'});
      if(ours)marks.push({key:'base',...home,up:2.4,icon:'⌂',tone:'us',pulse:s.who===me});
      if(s.at){objects.push({key:'case',kind:'case',...point(s.at)});marks.push({key:'case',...point(s.at),up:.9,icon:'▣',tone:''});}
      else if(s.who&&s.who!==me)marks.push(ours?{key:'case',player:s.who,up:2.35,icon:'▣',tone:'us'}:{key:'case',...point(s.seen),up:1.6,icon:'▣',tone:'them'});
      return {marks,rings,objects,carrier:s.who||null,tone:ours?'us':s.who?'them':'',line:s.back?'A NEW CASE IN '+Math.max(0,Math.ceil((s.back-tick)/60))
        :s.who===me?'TAKE THE CASE TO YOUR BASE · PISTOL ONLY':ours?name(s.who)+' HAS THE CASE · PROTECT THEM':s.who?'THE ENEMY HAS THE CASE · STOP THEM'
        :s.lie?'THE CASE IS ON THE GROUND · GOES BACK IN '+Math.max(0,Math.ceil((s.lie-tick)/60)):'GET THE CASE'};
    },
    news(was,now,{mine,me,teams,name}){
      if(!was)return [{text:'GET THE CASE',detail:'AND CARRY IT TO YOUR BASE'}];
      if(now.won[mine]>was.won[mine])return [{text:'YOUR TEAM BROUGHT IT HOME',detail:`${now.won[mine]} OF ${LIMIT}`,sound:'round'}];
      if(now.won[1-mine]>was.won[1-mine])return [{text:'THE ENEMY BROUGHT IT HOME',detail:`${now.won[1-mine]} OF ${LIMIT}`,bad:true,sound:'round'}];
      if(now.who&&now.who!==was.who)return [now.who===me?{text:'YOU HAVE THE CASE',detail:'PISTOL ONLY — TAKE IT HOME'}:teams[now.who]===mine?{text:name(now.who)+' HAS THE CASE'}:{text:'THE ENEMY HAS THE CASE',bad:true}];
      if(was.who&&!now.who&&!now.back)return [{text:'THE CASE WAS DROPPED'}];
      return [];
    }
  };
});
