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
  /* Where a match is played: two sites well apart, where the attackers start, and where the defenders may. Good
   * places are as far for the attackers to one site as to the other, and out of sight of both and of the
   * defenders, who get to either site first. Small maps don't have it all, so each of these only counts against
   * a choice. Distances are in metres on foot. */
  const WISH=Object.freeze({apart:32,far:44,lead:12,clear:24,offSite:5,sight:30,few:25});
  const planned=new WeakMap();
  /** sites: those of a match that is under way, for a new host. It works out to the same for everyone. */
  function plan(core,sites=null){
    const done=planned.get(core);if(done&&(!sites||String(done.sites)===String(sites)))return done;
    let zones=core.zones||[];const points=core.spawnPoints||[];
    if(sites)zones=sites.map(([x,z])=>zones.find(o=>o.x===x&&o.z===z)||{x,y:0,z});
    const walk=new Map(zones.map(z=>[z,new Map(points.map(p=>[p,Modes.walk(z,p)]))])),seen=new Map();
    // Each look is a ray through the whole map, so only those that matter are taken, and once.
    const sees=(a,b)=>{let m=seen.get(a);if(!m)seen.set(a,m=new Map());if(!m.has(b))m.set(b,core.canSee(a,b));return m.get(b);};
    const pairs=[];
    for(let i=0;i<zones.length;i++)for(let j=i+1;j<zones.length;j++){
      const a=zones[i],b=zones[j],A=walk.get(a),B=walk.get(b),apart=Modes.walk(a,b);
      for(const from of points){const p=A.get(from),q=B.get(from);pairs.push({a,b,A,B,from,score:Math.min(p,q,WISH.far)-Math.abs(p-q)-Math.abs(apart-WISH.apart)});}
    }
    let best=null,most=-Infinity;
    for(const t of pairs.sort((x,y)=>y.score-x.score)){
      if(t.score<=most)break; // the rest can only be worse
      const {a,b,A,B,from}=t,soon=Math.min(A.get(from),B.get(from));
      let score=t.score-WISH.sight*(sees(from,a)+sees(from,b));if(score<=most)continue;
      const near=points.filter(p=>p!==from&&Modes.flat(p,from)>WISH.clear&&Modes.flat(p,a)>WISH.offSite&&Modes.flat(p,b)>WISH.offSite&&Math.max(A.get(p),B.get(p))<=soon-WISH.lead)
        .sort((p,q)=>Math.max(A.get(p),B.get(p))-Math.max(A.get(q),B.get(q))),hold=[];
      for(const p of near){if(!sees(from,p))hold.push(p);if(hold.length===3)break;}
      score-=WISH.few*(3-hold.length);if(score>most){most=score;best={a,b,A,B,from,hold};}
    }
    if(!best){const [a,b]=zones.length>1?zones:[{x:-8,z:0},{x:8,z:0}];return {sites:sites||[[a.x,a.z],[b.x,b.z]],attack:null,defend:null};}
    const {a,b,A,B,from}=best,size=t=>core.ids.filter(id=>core.teams[id]===t).length,n=Math.max(size(0),size(1));
    let hold=best.hold;
    if(hold.length<2){ // nowhere better: the nearest to both sites that the attackers don't start at
      const reach=p=>Math.max(A.get(p),B.get(p))+(sees(from,p)?WISH.sight:0);
      hold=points.filter(p=>p!==from&&Modes.flat(p,from)>9).sort((p,q)=>reach(p)-reach(q)).slice(0,3);
    }
    // Beside the first attacker, the places that see least come first.
    const open=p=>sees(p,a)+sees(p,b)+hold.reduce((k,q)=>k+sees(p,q),0);
    const attack=squad(core,from,n>2?n*2:n).map(p=>[p,open(p)]).sort((p,q)=>p[1]-q[1]).slice(0,n).map(p=>p[0]),all=hold.flatMap(p=>squad(core,p,Math.ceil(n/2))),hidden=all.filter(p=>!attack.some(q=>sees(q,p)));
    const made={sites:[[a.x,a.z],[b.x,b.z]],attack,defend:hidden.length>=n?hidden:all};planned.set(core,made);return made;
  }
  /** n places to stand side by side around one, where there is floor to walk to. */
  function squad(core,p,n){
    const out=[p],{move,ground}=core.env;
    for(const r of [2.3,4.6])for(let i=0;i<8&&out.length<n;i++){
      const a=p.yaw+Math.PI/2*(i%4)+(i>3?Math.PI/4:0),x=Math.cos(a)*r,z=-Math.sin(a)*r;let at={x:p.x,z:p.z};
      for(let k=0;k<20;k++)at=move({x:at.x,y:p.y||0,z:at.z},x/20,z/20,1.72);
      const floor=ground(at.x,at.z,.5);
      if(Modes.flat(at,{x:p.x+x,z:p.z+z})<.05&&Math.abs(floor||0)<.05&&out.every(o=>Modes.flat(o,at)>2))out.push({...p,x:at.x,z:at.z});
    }
    return out;
  }
  /** Where each side starts a round. */
  function starts(core,team){const s=core.play,{attack,defend}=plan(core,s.sites);return team===s.atk?attack:defend;}
  function round(core){
    const s=core.play;s.r++;s.ph='fight';s.aim=core.random()<.5?0:1;s.atk=(s.r-1)%2;s.out=[];delete s.bomb;delete s.on;delete s.do;
    core.matchTicks=FIGHT;core.drops=[];
    for(const id of core.ids)core.players[id].alive=false; // so that nobody's old place counts as taken
    for(const id of core.ids)if(!core.away.has(id))core.respawn(id);
  }
  function end(core,team,how){const s=core.play;s.won[team]++;s.last=[team,how];s.ph='rest';delete s.do;core.matchTicks=REST;}
  return {
    begin(core){Object.assign(core.play,{r:0,won:[0,0],sites:plan(core).sites});round(core);},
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
