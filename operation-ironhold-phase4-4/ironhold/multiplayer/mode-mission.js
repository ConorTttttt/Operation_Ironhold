/* The missions of the campaign, as the list of modes sees them: do what each step asks for, and get out.
 * What a mission asks for is in missions.js. The guards are in stealth.js and the MISSIONS block of index.html.
 *
 * Being caught is not the end. In a quiet mission an alarm brings every guard, and more, until nobody has seen
 * anyone for a while. In the others it lasts. If nobody is left standing, everyone starts again from the last target done.
 *
 * play: c, which targets are done; cp, the one done last, or -1; do, [player, ticks so far] while someone is busy with
 * one; hd, ticks a place has been held; al, the tick the alarm went off, or 0; n, alarms so far; r, times started again;
 * g, a digit for each guard (see level in stealth.js, and 4 while he hunts); h, when the last one fell, or 0; end, when
 * it was won.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,Missions=node?require('./missions.js'):root.IronholdMissions;
  const logic=factory(Modes,Missions,node?require('./stealth.js'):root.IronholdStealth);
  for(const m of Missions.LIST)Modes.define(m.id,logic(m));
  if(node)module.exports=Object.fromEntries(Missions.LIST.map(m=>[m.id,Modes.logic(m.id)]));
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes,Missions,Stealth){
  'use strict';
  const BUSY={set:150,take:90},AGAIN=210,BACK=1800,LEAVE=300;
  const DO={set:{use:'SET THE CHARGE',bar:'SETTING THE CHARGE',done:'CHARGE SET ON '},take:{use:'TAKE IT',bar:'TAKING IT',done:'YOU HAVE '},hold:{done:'YOU HELD '}};
  return mission=>{
  const {targets,exit,quiet}=mission,last=Math.max(...targets.map(t=>t.step));
  const place=t=>({x:t.at[0],y:t.y||0,z:t.at[1]}),done=s=>s.c.every(Boolean),clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  const places=s=>s.cp<0?mission.starts:targets[s.cp].back.map(([x,z])=>({x,y:targets[s.cp].backY||0,z,yaw:Stealth.towards({x,z},{x:0,z:0})}));
  /** The step everyone is at: the first with something left to do. */
  const step=s=>targets.reduce((n,t,i)=>s.c[i]?n:Math.min(n,t.step),last+1);
  const open=s=>{const n=step(s);return targets.map((t,i)=>i).filter(i=>!s.c[i]&&targets[i].step===n);};
  /** The target this player stands at and that someone still has to see to, or -1. */
  const near=(s,p)=>open(s).find(i=>targets[i].do!=='hold'&&Modes.inside(p,place(targets[i]),targets[i].r))??-1;
  const holding=s=>open(s).find(i=>targets[i].do==='hold')??-1;
  const still=core=>core.ids.filter(id=>core.players[id].alive);
  /** Nothing ends the alarm any more. */
  const loud=s=>targets.some((t,i)=>t.alarm&&s.c[i])||holding(s)>=0;
  function everyone(core){
    for(const id of core.ids)core.players[id].alive=false; // so that nobody's old place counts as taken
    for(const id of core.ids)if(!core.away.has(id))core.respawn(id);
  }
  const own={
    begin(core){Object.assign(core.play,{c:targets.map(()=>0),cp:-1,hd:0,al:0,n:0,r:0,g:'0000000000',h:0,end:0});everyone(core);},
    spawned(core,id){core.ration(core.players[id]);},
    places:core=>places(core.play),
    /** With friends still standing, whoever falls is back at the last checkpoint after a while. */
    killed(core,id){core.players[id].respawnAt=core.tick+BACK;delete core.play.do;},
    harm:(core,id,damage)=>core.play.end?0:damage,
    /** Nobody is standing: that isn't the end, but a new try. */
    allDown(core){core.play.h=core.play.h||core.tick;return true;},
    /** A guard has called it in, or the mission itself woke them. */
    raise(core){const s=core.play;if(s.al||s.end||s.h)return false;s.al=core.tick;s.n++;return true;},
    calm(core){if(quiet&&!loud(core.play))core.play.al=0;},
    loud:core=>!quiet||loud(core.play),
    /** Is a place being held? Then they come faster. */
    held:core=>holding(core.play)>=0,
    step(core){
      const s=core.play;if(s.end)return;
      if(s.h){
        for(const id of core.ids)core.players[id].respawnAt=0;
        if(core.tick-s.h>=AGAIN){s.h=s.al=s.hd=0;s.r++;core.fallen.clear();core.drops=[];everyone(core);}
        return;
      }
      if(loud(s)&&!s.al)s.al=core.tick; // the mission's own doing, so not one of the alarms that count
      const able=id=>{const p=core.players[id];return core.using(id)&&p.grounded&&Math.hypot(p.vx,p.vz)<1.2&&near(s,p)>=0;};
      const finish=i=>{s.c[i]=1;s.cp=i;s.hd=0;delete s.do;core.waveCleared();};
      const who=s.do&&able(s.do[0])?s.do[0]:core.ids.find(able),up=still(core);
      if(!who)delete s.do;
      else{
        s.do=[who,s.do?.[0]===who?s.do[1]+1:1];
        const p=core.players[who],i=near(s,p);p.reloadUntil=0;p.reloadWeapon=-1;p.switchUntil=Math.max(p.switchUntil,core.tick+12); // both hands are busy
        if(s.do[1]>=BUSY[targets[i].do])finish(i);
      }
      const at=holding(s);
      if(at>=0&&up.some(id=>Modes.inside(core.players[id],place(targets[at]),targets[at].r))&&++s.hd>=targets[at].secs*60)finish(at);
      if(done(s)&&(!exit||up.length&&up.every(id=>Modes.inside(core.players[id],place(exit),exit.radius))))s.end=core.tick;
    },
    over:core=>core.play.end&&core.tick-core.play.end>=LEAVE?'escaped':null,
    hud(s,{players,me,name}){
      const marks=[],rings=[],objects=[],out={marks,rings,objects},p=players[me],now=open(s),n=step(s),at=holding(s);
      targets.forEach((t,i)=>{
        const thing=t.charge&&{x:t.charge[0],y:t.charge[1],z:t.charge[2],yaw:0};
        if(t.do==='set'&&s.c[i])objects.push({key:'charge'+i,kind:'charge',...thing,on:true,left:9999});
        if(t.do==='take'&&!s.c[i])objects.push({key:'case'+i,kind:'case',...thing});
        if(now.includes(i)){const tone=t.do==='hold'?'us':'both';rings.push({...place(t),r:t.r,tone});marks.push({key:'target'+i,...place(t),up:1.8,icon:t.name,tone});}
      });
      if(done(s)&&exit&&!s.end){rings.push({...place(exit),r:exit.radius,tone:'us'});marks.push({key:'exit',...place(exit),up:2,icon:'➤',tone:'us'});}
      [...s.g].forEach((l,i)=>{if(l>'0'&&l<'4')marks.push({key:'guard'+i,player:'ai-'+i,up:2.35,icon:l==='3'?'!':'?',
        label:[,'NOTICED SOMETHING','COMING TO LOOK','CALLING IT IN'][l],tone:l==='3'?'them':l==='2'?'both':'',pulse:l==='3'});});
      const task=()=>{
        if(done(s))return exit?'GET '+(Object.keys(players).length>1?'EVERYONE ':'')+mission.out:'';
        if(at>=0){const t=targets[at];return p?.alive&&!Modes.inside(p,place(t),t.r)&&!s.hd?'GET TO '+t.what:'HOLD '+t.what;}
        const all=targets.filter(t=>t.step===n),c=all.length-now.length;
        if(all.length===1)return (all[0].do==='take'?'TAKE ':'SET A CHARGE ON ')+all[0].what;
        return (all.every(t=>t.do==='take')?'TAKE ':'SET A CHARGE ON ')+now.map(i=>targets[i].what).join(', ').replace(/, ([^,]*)$/,' AND $1')+` · ${c} OF ${all.length}`;
      };
      out.tone=s.end?'us':s.al&&quiet&&!loud(s)?'them':'';
      out.line=s.end?'YOU MADE IT':s.al&&quiet&&!loud(s)?'ALARM — GET OUT OF SIGHT UNTIL THEY GIVE UP':task();
      const mine=p?near(s,p):-1;
      if(s.do){const q=players[s.do[0]],i=q?near(s,q):-1,kind=targets[i<0?now[0]:i].do;if(DO[kind].bar)out.bar={k:s.do[1]/BUSY[kind],text:(s.do[0]===me?'':name(s.do[0])+' IS ')+DO[kind].bar};}
      else if(p?.alive&&mine>=0)out.use=DO[targets[mine].do].use;
      else if(at>=0&&s.hd&&!s.h)out.bar={k:s.hd/(targets[at].secs*60),text:targets[at].what+' · '+clock(Math.ceil(targets[at].secs-s.hd/60))};
      if(p&&!p.alive)out.life=s.h?['THEY GOT YOU','Starting again from '+(s.cp<0?'the beginning':'the last checkpoint')+'.']:['YOU ARE DOWN','You come back in half a minute, or at the next checkpoint.'];
      return out;
    },
    news(was,now){
      const first=()=>{const s=step(now),t=targets.find(t=>t.step===s);return t.do==='hold'?'NOW HOLD '+t.what:'NOW '+targets.filter(t=>t.step===s).map(t=>t.what).join(', ').replace(/, ([^,]*)$/,' AND $1');};
      if(!was)return [{text:mission.title,detail:quiet?'STAY OUT OF SIGHT':'THE FIRST SHOT WAKES THEM ALL'}];
      const out=[];
      now.c.forEach((c,i)=>{if(c&&!was.c[i]){const t=targets[i];out.push({text:DO[t.do].done+t.what,detail:done(now)?exit?'NOW GET TO THE GATE':'YOUR WAY OUT IS HERE':step(now)!==step(was)?first():'CHECKPOINT',sound:'set'});
        if(t.alarm)out.push({text:'THEY ARE ALL AWAKE',detail:'FIGHT YOUR WAY OUT',bad:true,sound:'siren'});}});
      if(now.n>was.n)out.push({text:'ALARM',detail:'THEY KNOW YOU ARE HERE',bad:true,sound:'siren'});
      if(!now.al&&was.al&&!now.h&&now.r===was.r)out.push({text:'THEY HAVE GIVEN UP',detail:'THE GUARDS ARE BACK ON THEIR ROUNDS',sound:'calm'});
      if(now.h&&!was.h)out.push({text:quiet&&!loud(now)?'CAUGHT':'EVERYONE IS DOWN',detail:now.cp<0?'STARTING AGAIN':'BACK TO THE LAST CHECKPOINT',bad:true});
      if(now.end&&!was.end){out.push({text:exit?'EVERYONE IS OUT':'YOUR WAY OUT IS HERE',detail:'SETTING THEM OFF',sound:'round'});for(const t of targets)if(t.do==='set')out.push({text:'MISSION COMPLETE',sound:'boom',at:t.charge});}
      return out;
    }
  };
  return own;
  };
});
