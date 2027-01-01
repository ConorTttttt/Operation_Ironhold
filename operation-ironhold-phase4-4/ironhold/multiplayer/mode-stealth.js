/* The stealth mission, as the list of modes sees it: put a charge on three targets, in any order,
 * and get everyone to the gate. The guards are in stealth.js and the STEALTH block of index.html.
 *
 * Being caught is not the end. An alarm brings every guard, and more, until nobody has seen anyone for a
 * while. If nobody is left standing, everyone starts again from the last charge.
 *
 * play: c, which charges are set; cp, the target last done, or -1; do, [player, ticks so far] while someone
 * sets one; al, the tick the alarm went off, or 0; n, alarms so far; r, times started again; g, a digit for each guard
 * (see level in stealth.js, and 4 while he hunts); h, when the last one fell, or 0; end, when they got out.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,logic=factory(Modes,node?require('./stealth.js'):root.IronholdStealth);
  if(node)module.exports=logic;else Modes.define('stealth',logic);
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes,Stealth){
  'use strict';
  const {MISSION}=Stealth,{targets,exit}=MISSION,SET=150,AGAIN=210,BACK=1800,LEAVE=300;
  const place=(t,y=0)=>({x:t.at[0],y,z:t.at[1]}),done=s=>s.c.every(Boolean);
  const places=s=>s.cp<0?MISSION.starts:targets[s.cp].back.map(([x,z])=>({x,y:0,z,yaw:Stealth.towards({x,z},{x:0,z:0})}));
  /** The target this player stands at and that still needs a charge, or -1. */
  const near=(s,p)=>targets.findIndex((t,i)=>!s.c[i]&&Modes.inside(p,place(t),MISSION.radius));
  const still=core=>core.ids.filter(id=>core.players[id].alive);
  function everyone(core){
    for(const id of core.ids)core.players[id].alive=false; // so that nobody's old place counts as taken
    for(const id of core.ids)if(!core.away.has(id))core.respawn(id);
  }
  return {
    begin(core){Object.assign(core.play,{c:[0,0,0],cp:-1,al:0,n:0,r:0,g:'0000000000',h:0,end:0});everyone(core);},
    spawned(core,id){core.ration(core.players[id]);},
    places:core=>places(core.play),
    /** With friends still standing, whoever falls is back at the last checkpoint after a while. */
    killed(core,id){core.players[id].respawnAt=core.tick+BACK;delete core.play.do;},
    harm:(core,id,damage)=>core.play.end?0:damage,
    /** Nobody is standing: that isn't the end, but a new try. */
    allDown(core){core.play.h=core.play.h||core.tick;return true;},
    /** A guard has called it in. */
    raise(core){const s=core.play;if(s.al||s.end||s.h)return false;s.al=core.tick;s.n++;return true;},
    calm(core){core.play.al=0;},
    step(core){
      const s=core.play;if(s.end)return;
      if(s.h){
        for(const id of core.ids)core.players[id].respawnAt=0;
        if(core.tick-s.h>=AGAIN){s.h=s.al=0;s.r++;core.fallen.clear();core.drops=[];everyone(core);}
        return;
      }
      const able=id=>{const p=core.players[id];return core.using(id)&&p.grounded&&Math.hypot(p.vx,p.vz)<1.2&&near(s,p)>=0;};
      const who=s.do&&able(s.do[0])?s.do[0]:core.ids.find(able);
      if(!who)delete s.do;
      else{
        s.do=[who,s.do?.[0]===who?s.do[1]+1:1];
        const p=core.players[who];p.reloadUntil=0;p.reloadWeapon=-1;p.switchUntil=Math.max(p.switchUntil,core.tick+12); // both hands are busy
        if(s.do[1]>=SET){const i=near(s,p);s.c[i]=1;s.cp=i;delete s.do;core.waveCleared();}
      }
      const up=still(core);
      if(done(s)&&up.length&&up.every(id=>Modes.inside(core.players[id],place(exit),exit.radius)))s.end=core.tick;
    },
    over:core=>core.play.end&&core.tick-core.play.end>=LEAVE?'escaped':null,
    hud(s,{players,me,name}){
      const marks=[],rings=[],objects=[],out={marks,rings,objects},p=players[me];
      targets.forEach((t,i)=>{
        if(s.c[i])objects.push({key:'charge'+i,kind:'charge',x:t.charge[0],y:t.charge[1],z:t.charge[2],yaw:0,on:true,left:9999});
        else{rings.push({...place(t),r:MISSION.radius,tone:'both'});marks.push({key:'target'+i,...place(t),up:1.8,icon:t.name,tone:'both'});}
      });
      if(done(s)&&!s.end){rings.push({...place(exit),r:exit.radius,tone:'us'});marks.push({key:'exit',...place(exit),up:2,icon:'➤',tone:'us'});}
      [...s.g].forEach((l,i)=>{if(l>'0'&&l<'4')marks.push({key:'guard'+i,player:'ai-'+i,up:2.35,icon:l==='3'?'!':'?',
        label:[,'NOTICED SOMETHING','COMING TO LOOK','CALLING IT IN'][l],tone:l==='3'?'them':l==='2'?'both':'',pulse:l==='3'});});
      const n=s.c.filter(Boolean).length;
      out.tone=s.al?'them':s.end?'us':'';
      out.line=s.end?'YOU MADE IT OUT':s.al?'ALARM — GET OUT OF SIGHT UNTIL THEY GIVE UP':done(s)?'GET '+(Object.keys(players).length>1?'EVERYONE ':'')+'TO THE GATE WITHOUT BEING SEEN':`SET A CHARGE ON EACH TARGET · ${n} OF 3`;
      if(s.do)out.bar={k:s.do[1]/SET,text:(s.do[0]===me?'':name(s.do[0])+' IS ')+'SETTING THE CHARGE'};
      else if(p?.alive&&near(s,p)>=0)out.use='SET THE CHARGE';
      if(p&&!p.alive)out.life=s.h?['THEY GOT YOU','Starting again from '+(s.cp<0?'the beginning':'the last charge')+'.']:['YOU ARE DOWN','You come back in half a minute, or when a charge is set.'];
      return out;
    },
    news(was,now){
      if(!was)return [{text:'STAY OUT OF SIGHT',detail:'SET THREE CHARGES, THEN GET TO THE GATE'}];
      const out=[];
      now.c.forEach((c,i)=>{if(c&&!was.c[i])out.push({text:'CHARGE SET ON '+targets[i].what,detail:done(now)?'NOW GET TO THE GATE':'CHECKPOINT',sound:'set'});});
      if(now.al&&!was.al)out.push({text:'ALARM',detail:'THEY KNOW YOU ARE HERE',bad:true,sound:'siren'});
      if(!now.al&&was.al&&!now.h&&now.r===was.r)out.push({text:'THEY HAVE GIVEN UP',detail:'THE GUARDS ARE BACK ON THEIR ROUNDS',sound:'calm'});
      if(now.h&&!was.h)out.push({text:'CAUGHT',detail:now.cp<0?'STARTING AGAIN':'BACK TO THE LAST CHARGE',bad:true});
      if(now.end&&!was.end){out.push({text:'EVERYONE IS OUT',detail:'SETTING THEM OFF',sound:'round'});for(const t of targets)out.push({text:'MISSION COMPLETE',sound:'boom',at:t.charge});}
      return out;
    }
  };
});
