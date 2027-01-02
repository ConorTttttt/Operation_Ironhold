/* Plant the charge. One team attacks: it plants a charge at A or B and keeps it safe until it
 * goes off. The other stops them, or makes it safe. One life each round, and then they swap.
 * The match clock is the round's: time to plant, then the fuse, then a short rest.
 *
 * play: r, the round; atk, the attacking team; sites, [x, z] of A and B; ph, 'fight', 'set' once it
 * is planted, or 'rest'; bomb, [x, y, z]; on, the site it was planted at; do, [player, ticks so far]
 * while someone plants or makes it safe; out, who has died this round; won, rounds for each team; last, [team, how] of the last
 * round; aim, the site the attacking bots go for.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes);
  if(node)module.exports=logic;else Modes.define('charge',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes){
  'use strict';
  const RADIUS=3,PLANT=180,DEFUSE=300,FIGHT=6000,FUSE=2100,REST=300,REACH=1.8,BLAST=7,NAMES=['A','B'];
  const site=(s,i)=>({x:s.sites[i][0],y:0,z:s.sites[i][1]}),bomb=s=>({x:s.bomb[0],y:s.bomb[1],z:s.bomb[2]});
  const standing=(core,team)=>core.ids.filter(id=>core.teams[id]===team&&!core.play.out.includes(id));
  /** Two sites well apart, and a start for the attackers far from both, on foot. */
  function layout(core){
    const zones=core.zones||[],places=core.spawnPoints||zones;let best=null,most=-Infinity;
    for(let i=0;i<zones.length;i++)for(let j=i+1;j<zones.length;j++){
      const a=zones[i],b=zones[j],apart=Modes.walk(a,b);
      for(const from of places){
        const p=Modes.walk(a,from),q=Modes.walk(b,from),score=Math.min(p,q,42)-Math.abs(p-q)-Math.abs(apart-32);
        if(score>most){most=score;best=[a,b];}
      }
    }
    return best||[{x:-8,z:0},{x:8,z:0}];
  }
  /** Where each side starts a round: the attackers far away, the others near both sites. A place for everyone,
   *  and for the defenders one more, so that they aren't always the same. */
  function starts(core,team){
    const size=t=>core.ids.filter(id=>core.teams[id]===t).length;
    const s=core.play,all=core.spawnPoints;if(!all)return null;
    // A new host has only where the sites are, so their zones are looked up again.
    const [a,b]=[0,1].map(i=>(core.zones||[]).find(z=>z.x===s.sites[i][0]&&z.z===s.sites[i][1])||site(s,i));
    const from=p=>{const x=Modes.walk(a,p),y=Modes.walk(b,p);return Math.min(x,y,42)-Math.abs(x-y);};
    // Side by side, and not one of them behind a wall with twice as far to go.
    const first=[...all].sort((p,q)=>from(q)-from(p))[0],off=p=>Modes.flat(p,first)+Math.abs(from(p)-from(first));
    const attack=[...all].sort((p,q)=>off(p)-off(q)).slice(0,size(s.atk));
    if(team===s.atk)return attack;
    const reach=p=>Math.max(Modes.walk(a,p),Modes.walk(b,p));
    return all.filter(p=>!attack.includes(p)).sort((p,q)=>reach(p)-reach(q)).slice(0,size(team)+1);
  }
  function round(core){
    const s=core.play;s.r++;s.ph='fight';s.aim=core.random()<.5?0:1;s.atk=(s.r-1)%2;s.out=[];delete s.bomb;delete s.on;delete s.do;
    core.matchTicks=FIGHT;core.drops=[];
    for(const id of core.ids)core.players[id].alive=false; // so that nobody's old place counts as taken
    for(const id of core.ids)if(!core.away.has(id))core.respawn(id);
  }
  function end(core,team,how){const s=core.play;s.won[team]++;s.last=[team,how];s.ph='rest';delete s.do;core.matchTicks=REST;}
  return {
    begin(core){Object.assign(core.play,{r:0,won:[0,0],sites:layout(core).map(z=>[z.x,z.z])});round(core);},
    killed:(core,id)=>{core.play.out.push(id);},
    /** Losing contact isn't dying: whoever is back, or the bot in their place, still has their life. */
    away:(core,id,gone)=>{if(!gone&&!core.play.out.includes(id))core.respawn(id);},
    places:(core,id)=>starts(core,core.teams[id]),
    /** Nobody is hurt once the round is decided. */
    harm:(core,id,damage)=>core.play.ph==='rest'?0:damage,
    step(core){
      const s=core.play;if(s.ph==='rest')return;
      const fight=s.ph==='fight',able=id=>{
        const p=core.players[id];
        return core.using(id)&&p.grounded&&Math.hypot(p.vx,p.vz)<1.2&&core.teams[id]===(fight?s.atk:1-s.atk)&&
          (fight?[0,1].some(i=>Modes.inside(p,site(s,i),RADIUS)):Modes.inside(p,bomb(s),REACH));
      };
      const who=s.do&&able(s.do[0])?s.do[0]:core.ids.find(able);
      if(!who)delete s.do;
      else{
        s.do=[who,s.do?.[0]===who?s.do[1]+1:1];
        const p=core.players[who];p.reloadUntil=0;p.reloadWeapon=-1;p.switchUntil=Math.max(p.switchUntil,core.tick+12);core.endProtection(who); // both hands are busy
        if(fight&&s.do[1]>=PLANT){
          s.ph='set';s.bomb=[p.x-Math.sin(p.yaw)*.5,p.y,p.z-Math.cos(p.yaw)*.5].map(Modes.cm);s.on=Modes.inside(p,site(s,0),RADIUS)?0:1;delete s.do;core.matchTicks=FUSE;return;
        }
        if(!fight&&s.do[1]>=DEFUSE){end(core,1-s.atk,'safe');return;}
      }
      if(!standing(core,1-s.atk).length)end(core,s.atk,'down');
      else if(fight&&!standing(core,s.atk).length)end(core,1-s.atk,'down');
    },
    timeUp(core){
      const s=core.play;
      if(s.ph==='fight')end(core,1-s.atk,'time');
      else if(s.ph==='set'){
        for(const id of core.ids){const p=core.players[id],d=Math.hypot(p.x-s.bomb[0],p.y-s.bomb[1],p.z-s.bomb[2]);if(p.alive&&d<BLAST)core.damage(id,Math.round(260*(1-d/BLAST)),'charge');}
        end(core,s.atk,'boom');
      }else round(core);
      return true;
    },
    points:(s,id,{teams})=>s.won?s.won[teams[id]]:0,
    botTask(s,me,{players,teams,ids,left}){
      if(s.ph==='rest')return null;
      const attack=teams[me]===s.atk,free=!s.do||s.do[0]===me;
      if(s.ph==='fight'){
        if(attack)return {go:site(s,s.aim),near:RADIUS-.8,use:free,rush:left<1500};
        // One looks after each site, and both come when they hear someone planting.
        const busy=s.do&&s.do[1]>45&&players[s.do[0]];
        if(busy)return {go:{x:busy.x,y:busy.y,z:busy.z},near:1.5,rush:true};
        return {go:site(s,ids.filter(id=>teams[id]===teams[me]).indexOf(me)%2),near:5};
      }
      return attack?{go:bomb(s),near:6}:{go:bomb(s),near:1.3,use:free,rush:left<1300};
    },
    hud(s,{mine,me,players,left,name}){
      const attack=mine===s.atk,marks=[],rings=[],objects=[],out={marks,rings,objects,clock:s.ph==='set'?'bad':''};
      if(s.ph==='set'||s.bomb&&s.ph==='rest'&&s.last[1]!=='boom')objects.push({key:'charge'+s.r,kind:'charge',...bomb(s),yaw:0,on:s.ph==='set',left});
      if(s.ph==='fight')for(const i of [0,1]){rings.push({...site(s,i),r:RADIUS,tone:attack?'us':'them'});marks.push({key:'site'+i,...site(s,i),up:2.4,icon:NAMES[i],tone:attack?'us':'them'});}
      if(s.ph==='set')marks.push({key:'bomb',...bomb(s),up:1.1,icon:'✸',tone:attack?'us':'them',pulse:true});
      out.tone=attack?'us':'them';
      out.line=s.ph==='rest'?'NEXT ROUND IN '+Math.ceil(left/60):s.ph==='set'?(attack?'KEEP THE CHARGE SAFE AT ':'MAKE THE CHARGE SAFE AT ')+NAMES[s.on]
        :`ROUND ${s.r} · `+(attack?'PLANT THE CHARGE AT A OR B':'STOP THEM PLANTING AT A OR B');
      const p=players[me];
      if(s.do)out.bar={k:s.do[1]/(s.ph==='fight'?PLANT:DEFUSE),text:(s.do[0]===me?'':name(s.do[0])+' IS ')+(s.ph==='fight'?'PLANTING':'MAKING IT SAFE'),show:s.do[0]===me||mine===(s.ph==='fight'?s.atk:1-s.atk)};
      if(p?.alive&&s.do?.[0]!==me){
        if(s.ph==='fight'&&attack&&[0,1].some(i=>Modes.inside(p,site(s,i),RADIUS)))out.use='PLANT THE CHARGE';
        if(s.ph==='set'&&!attack&&Modes.inside(p,bomb(s),REACH))out.use='MAKE IT SAFE';
      }
      if(p&&!p.alive&&s.ph!=='rest')out.life=['YOU ARE OUT','You are back next round.'];
      return out;
    },
    news(was,now,{mine}){
      const attack=mine===now.atk;
      if(!was||was.r!==now.r)return [{text:attack?'YOU ARE ATTACKING':'YOU ARE DEFENDING',detail:attack?'PLANT THE CHARGE AT A OR B':'KEEP THEM AWAY FROM A AND B'}];
      if(was.ph===now.ph)return [];
      if(now.ph==='set')return [{text:'THE CHARGE IS SET AT '+NAMES[now.on],detail:attack?'KEEP THEM AWAY FROM IT':'YOU HAVE 35 SECONDS',bad:!attack,sound:'set'}];
      const [team,how]=now.last,won=team===mine;
      return [{text:won?'ROUND WON':'ROUND LOST',bad:!won,sound:how==='boom'?'boom':'round',at:now.bomb,
        detail:{boom:'THE CHARGE WENT OFF',safe:'THE CHARGE WAS MADE SAFE',time:'TIME RAN OUT',down:won?'THE ENEMY TEAM IS DOWN':'YOUR TEAM IS DOWN'}[how]}];
    }
  };
});
