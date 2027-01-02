/* The missions of the campaign, as the list of modes sees them: do what each step asks for, and get out.
 * What a mission asks for is in missions.js. The guards are in stealth.js and the MISSIONS block of index.html.
 *
 * Being caught is not the end. In a quiet mission an alarm brings every guard, and more, until nobody has seen
 * anyone for a while. In the others it lasts. If nobody is left standing, everyone starts again from the last target done.
 *
 * play: c, which targets are done; cp, the one done last, or -1; do, [player, ticks so far] while someone is busy with
 * one; hd, ticks a place has been held; al, the tick the alarm went off, or 0; n, alarms so far; r, times started again;
 * g, a digit for each guard (see level in stealth.js, and 4 while he hunts); h, when the last one fell, or 0; end, when
 * it was won. Only in missions that use them: dn, a 1 for each guard now on the field who is dead; rd, how many of the
 * radio's lines have been said, and rt, when the next may be; hs, the hostages (see hostages.js).
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports,Modes=node?require('./modes.js'):root.IronholdModes,Missions=node?require('./missions.js'):root.IronholdMissions;
  const logic=factory(Modes,Missions,node?require('./stealth.js'):root.IronholdStealth);
  for(const m of Missions.LIST)Modes.define(m.id,logic(m));
  if(node)module.exports=Object.fromEntries(Missions.LIST.map(m=>[m.id,Modes.logic(m.id)]));
})(typeof globalThis!=='undefined'?globalThis:this,function(Modes,Missions,Stealth){
  'use strict';
  const BUSY={set:150,take:90,use:120},HELP=150,AGAIN=210,BACK=1800,LEAVE=300;
  const DO={set:{use:'SET THE CHARGE',bar:'SETTING THE CHARGE',done:'CHARGE SET ON '},take:{use:'TAKE IT',bar:'TAKING IT',done:'YOU HAVE '},hold:{done:'YOU HELD '},use:{use:'USE IT',bar:'WORKING ON IT',done:'DONE: '},kill:{done:'YOU TOOK OUT '},reach:{done:'YOU REACHED '}};
  const WORK=new Set(['set','take','use']),and=list=>list.join(', ').replace(/, ([^,]*)$/,' AND $1');
  const ORDER={set:t=>'SET A CHARGE ON '+t.what,take:t=>'TAKE '+t.what,use:t=>t.what,kill:t=>'TAKE OUT '+t.what,reach:t=>'GET TO '+t.what};
  return mission=>{
  const {targets,exit,quiet,radio=[],hostages=[]}=mission,last=Math.max(...targets.map(t=>t.step));
  const place=t=>({x:t.at[0],y:t.y||0,z:t.at[1]}),done=s=>s.c.every(Boolean),clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  const places=s=>s.cp<0?mission.starts:targets[s.cp].back.map(([x,z])=>({x,y:targets[s.cp].backY||0,z,yaw:mission.face??Stealth.towards({x,z},{x:0,z:0})}));
  /** The step everyone is at: the first with something left to do. */
  const step=s=>targets.reduce((n,t,i)=>s.c[i]?n:Math.min(n,t.step),last+1);
  const open=s=>{const n=step(s);return targets.map((t,i)=>i).filter(i=>!s.c[i]&&targets[i].step===n);};
  /** The target this player stands at and that someone still has to see to, or -1. */
  const near=(s,p)=>open(s).find(i=>WORK.has(targets[i].do)&&Modes.inside(p,place(targets[i]),targets[i].r))??-1;
  const holding=s=>open(s).find(i=>targets[i].do==='hold')??-1;
  const words=(i,k)=>targets[i].words?.[k]??DO[targets[i].do][k],busy=i=>targets[i].ticks||BUSY[targets[i].do];
  const order=i=>targets[i].words?.task||ORDER[targets[i].do](targets[i]);
  /** The hostage lying near this player who can be helped up, or -1. */
  const fallen=(s,p)=>(s.hs||[]).findIndex(h=>h[4]===2&&Modes.inside(p,{x:h[0]/100,z:h[1]/100,y:h[2]/100},2));
  const freed=s=>targets.every((t,i)=>!t.frees||s.c[i]);
  /** Are the hostages with them at this place? */
  const allHere=(s,at,r)=>(s.hs||[]).every(h=>h[4]===1&&Math.hypot(h[0]/100-at.x,h[1]/100-at.z)<=r+1.5);
  /** A charge on a gate goes off once its own later target is done. */
  const blown=(s,t)=>!!s.c[t.gate];
  /** The radio: one line after another, each once its moment has come. One whose moment has passed is left out. */
  function speak(core,s){
    const ready=l=>(l.after===undefined||s.c[l.after])&&(l.north===undefined||core.ids.some(id=>core.players[id].alive&&core.players[id].z<l.north));
    if(s.rd>=radio.length||core.tick<s.rt||s.h)return;
    if(ready(radio[s.rd])){s.rt=core.tick+110+radio[s.rd].say.length*3;s.rd++;}
    else if(radio.slice(s.rd+1).some(l=>l.after!==undefined&&ready(l))){(s.sk||=[]).push(s.rd);s.rd++;}
  }
  const still=core=>core.ids.filter(id=>core.players[id].alive);
  /** Nothing ends the alarm any more. */
  const loud=s=>targets.some((t,i)=>t.alarm&&s.c[i])||holding(s)>=0;
  function everyone(core){
    for(const id of core.ids)core.players[id].alive=false; // so that nobody's old place counts as taken
    for(const id of core.ids)if(!core.away.has(id))core.respawn(id);
  }
  const own={
    begin(core){Object.assign(core.play,{c:targets.map(()=>0),cp:-1,hd:0,al:0,n:0,r:0,g:'0000000000',h:0,end:0,...(radio.length&&{rd:0,rt:core.tick+90}),...(hostages.length&&{hs:hostages.map(h=>[h.at[0]*100,h.at[1]*100,0,h.face||0,0,100])})});everyone(core);},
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
      if(radio.length)speak(core,s);
      const able=id=>{const p=core.players[id];return core.using(id)&&p.grounded&&Math.hypot(p.vx,p.vz)<1.2&&(fallen(s,p)>=0||near(s,p)>=0);};
      const finish=i=>{s.c[i]=1;s.cp=i;s.hd=0;delete s.do;core.waveCleared();};
      const who=s.do&&able(s.do[0])?s.do[0]:core.ids.find(able),up=still(core);
      if(!who)delete s.do;
      else{
        s.do=[who,s.do?.[0]===who?s.do[1]+1:1];
        const p=core.players[who],down=fallen(s,p),i=near(s,p);p.reloadUntil=0;p.reloadWeapon=-1;p.switchUntil=Math.max(p.switchUntil,core.tick+12); // both hands are busy
        if(down>=0){if(s.do[1]>=HELP){s.hs[down][4]=1;s.hs[down][5]=100;delete s.do;}}
        else if(s.do[1]>=busy(i))finish(i);
      }
      for(const i of open(s)){const t=targets[i];
        if(t.do==='kill'&&s.dn&&t.who.every(k=>s.dn[k]==='1'))finish(i);
        if(t.do==='reach'&&up.length&&up.every(id=>Modes.inside(core.players[id],place(t),t.r))&&(!t.together||allHere(s,place(t),t.r)))finish(i);}
      const at=holding(s);
      if(at>=0&&up.some(id=>Modes.inside(core.players[id],place(targets[at]),targets[at].r))&&++s.hd>=targets[at].secs*60)finish(at);
      if(done(s)&&(!exit||up.length&&up.every(id=>Modes.inside(core.players[id],place(exit),exit.radius))&&allHere(s,place(exit),exit.radius)))s.end=core.tick;
    },
    over:core=>core.play.end&&core.tick-core.play.end>=LEAVE?'escaped':null,
    hud(s,{players,me,name}){
      const marks=[],rings=[],objects=[],out={marks,rings,objects},p=players[me],now=open(s),n=step(s),at=holding(s);
      targets.forEach((t,i)=>{
        const thing=t.charge&&{x:t.charge[0],y:t.charge[1],z:t.charge[2],yaw:0};
        if(t.do==='set'&&s.c[i]&&thing&&!(t.gate&&blown(s,t)))objects.push({key:'charge'+i,kind:'charge',...thing,on:true,left:9999});
        if(t.do==='take'&&!s.c[i]&&thing)objects.push({key:'case'+i,kind:'case',...thing});
        if(now.includes(i)&&t.do==='kill')for(const k of t.who){if(s.dn?.[k]!=='1')marks.push({key:'foe'+k,player:'ai-'+k,up:2.6,icon:'◆',tone:'them'});}
        else if(now.includes(i)){const tone=t.do==='hold'||t.do==='reach'?'us':'both';rings.push({...place(t),r:t.r,tone});marks.push({key:'target'+i,...place(t),up:1.8,icon:t.name,tone});}
      });
      if(done(s)&&exit&&!s.end){rings.push({...place(exit),r:exit.radius,tone:'us'});marks.push({key:'exit',...place(exit),up:2,icon:'➤',tone:'us'});}
      [...s.g].forEach((l,i)=>{if(l>'0'&&l<'4')marks.push({key:'guard'+i,player:'ai-'+i,up:2.35,icon:l==='3'?'!':'?',
        label:[,'NOTICED SOMETHING','COMING TO LOOK','CALLING IT IN'][l],tone:l==='3'?'them':l==='2'?'both':'',pulse:l==='3'});});
      const task=()=>{
        if(done(s))return exit?'GET '+(Object.keys(players).length>1?'EVERYONE ':'')+mission.out:'';
        if(at>=0){const t=targets[at];return p?.alive&&!Modes.inside(p,place(t),t.r)&&!s.hd?'GET TO '+t.what:'HOLD '+t.what;}
        const all=targets.filter(t=>t.step===n),c=all.length-now.length,kind=targets[now[0]].do;
        if(all.length===1)return order(now[0]);
        return (now.every(i=>targets[i].do===kind&&!targets[i].words?.task)?ORDER[kind]({what:and(now.map(i=>targets[i].what))}):and(now.map(order)))+` · ${c} OF ${all.length}`;
      };
      out.tone=s.end?'us':s.al&&quiet&&!loud(s)?'them':'';
      out.line=s.end?'YOU MADE IT':s.al&&quiet&&!loud(s)?'ALARM — GET OUT OF SIGHT UNTIL THEY GIVE UP':task();
      const mine=p?near(s,p):-1,down=p?fallen(s,p):-1;
      (s.hs||[]).forEach((h,i)=>{if(freed(s)&&!s.end)marks.push({key:'hostage'+i,x:h[0]/100,y:h[2]/100,z:h[1]/100,up:h[4]===2?1:2.05,icon:h[4]===2?'✚':'●',label:h[4]===2?'DOWN':hostages[i].name,tone:h[4]===2?'them':'us',pulse:h[4]===2});});
      if(s.do){const q=players[s.do[0]],i=q?near(s,q):-1,help=q&&fallen(s,q)>=0,what=help?'HELPING THEM UP':words(i<0?now[0]:i,'bar');if(what)out.bar={k:s.do[1]/(help?HELP:busy(i<0?now[0]:i)),text:(s.do[0]===me?'':name(s.do[0])+' IS ')+what};}
      else if(p?.alive&&down>=0)out.use='HELP THEM UP';
      else if(p?.alive&&mine>=0)out.use=words(mine,'use');
      else if(at>=0&&s.hd&&!s.h)out.bar={k:s.hd/(targets[at].secs*60),text:targets[at].what+' · '+clock(Math.ceil(targets[at].secs-s.hd/60))};
      if(p&&!p.alive)out.life=s.h?['THEY GOT YOU','Starting again from '+(s.cp<0?'the beginning':'the last checkpoint')+'.']:['YOU ARE DOWN','You come back in half a minute, or at the next checkpoint.'];
      return out;
    },
    news(was,now){
      const first=()=>{const s=step(now),t=targets.find(t=>t.step===s);return t.do==='hold'?'NOW HOLD '+t.what:'NOW '+and(targets.flatMap((t,i)=>t.step===s?[t.words?.task||(radio.length?order(i):t.what)]:[]));};
      if(!was)return [{text:mission.title,detail:mission.opening||(quiet?'STAY OUT OF SIGHT':'THE FIRST SHOT WAKES THEM ALL')}];
      const out=[];
      now.c.forEach((c,i)=>{if(c&&!was.c[i]){const t=targets[i];out.push({text:t.words?.done||DO[t.do].done+t.what,detail:done(now)?exit?'NOW GET '+mission.out:'YOUR WAY OUT IS HERE':step(now)!==step(was)?first():'CHECKPOINT',sound:'set'});
        if(t.alarm)out.push({text:'THEY ARE ALL AWAKE',detail:'FIGHT YOUR WAY OUT',bad:true,sound:'siren'});}});
      if(now.n>was.n)out.push({text:'ALARM',detail:'THEY KNOW YOU ARE HERE',bad:true,sound:'siren'});
      if(!now.al&&was.al&&!now.h&&now.r===was.r)out.push({text:'THEY HAVE GIVEN UP',detail:'THE GUARDS ARE BACK ON THEIR ROUNDS',sound:'calm'});
      if(now.h&&!was.h)out.push({text:quiet&&!loud(now)?'CAUGHT':'EVERYONE IS DOWN',detail:now.cp<0?'STARTING AGAIN':'BACK TO THE LAST CHECKPOINT',bad:true});
      for(let i=was.rd||0;i<(now.rd||0);i++)if(radio[i].say&&!(now.sk||[]).includes(i))out.push({radio:radio[i].say,from:radio[i].from||'COMMAND'});
      (now.hs||[]).forEach((h,i)=>{if(h[4]===2&&was.hs?.[i][4]!==2)out.push({text:hostages[i].name+' IS DOWN',detail:'HELP THEM UP',bad:true});});
      for(const t of targets)if(t.gate&&t.charge&&blown(now,t)&&!blown(was,t))out.push({sound:'boom',at:t.charge});
      if(now.end&&!was.end){out.push({text:exit?'EVERYONE IS OUT':'YOUR WAY OUT IS HERE',detail:hostages.length?'EVERYONE IS GOING HOME':'SETTING THEM OFF',sound:'round'});for(const t of targets)if(t.do==='set'&&t.charge&&!t.gate)out.push({text:'MISSION COMPLETE',sound:'boom',at:t.charge});}
      return out;
    }
  };
  return own;
  };
});
