/* A bot: a practice opponent, or a stand-in for an empty place in a match of three or
 * four. It stands in for the connection to a
 * joining player: the match sends it the same snapshots and it answers with the same
 * inputs and shots, so it moves, reloads, aims and dies by the rules everyone else does.
 * It can only miss, wait or look the wrong way, never cheat on speed, ammo or damage.
 */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./items.js'):root.IronholdItems,typeof module==='object'&&module.exports?require('./modes.js'):root.IronholdModes,typeof module==='object'&&module.exports?require('./melee.js'):root.IronholdMelee);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdBot=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Items,Modes,Melee){
  'use strict';
  const TICK=1/60,PI=Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const turn=(to,from)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

  /* react: seconds from seeing someone to shooting. lag: ticks its aim trails a moving
   * target. error: how far off its aim wanders, in radians. settle: seconds on target
   * until that has halved. burst and rest: rounds and seconds. head: share of fights
   * where it goes for the head, and aimAt how far below the top of it it aims otherwise:
   * the chest, or for the easy bot the belly, where a sniper round doesn't kill. sprint: whether it runs between fights.
   * items: how often it throws a grenade after someone who got away; 0 means it uses none.
   * slide: how often it slides when it meets someone at a run, and when it is hit while running.
   * knife: how often it stabs someone within reach while its gun still works: seldom,
   * as one stab kills, and never before it has had its time to react. */
  const SKILLS=Object.freeze({
    easy:Object.freeze({react:.75,lag:15,error:.06,settle:2.4,turnRate:3.2,burst:[2,4],rest:[.6,1.1],tap:.42,head:0,aimAt:.66,strafe:.45,sprint:false,slide:0,items:0,knife:.08}),
    regular:Object.freeze({react:.42,lag:10,error:.048,settle:1.3,turnRate:5.5,burst:[3,6],rest:[.3,.6],tap:.27,head:.12,aimAt:.44,strafe:.8,sprint:true,slide:.3,items:.35,knife:.22}),
    hard:Object.freeze({react:.24,lag:6,error:.028,settle:.7,turnRate:9,burst:[5,10],rest:[.14,.32],tap:.19,head:.35,aimAt:.44,strafe:1,sprint:true,slide:.5,items:.6,knife:.45})
  });
  /* How it likes to use each gun: the distance it tries to keep, and how often it picks it. */
  const KINDS=['rifle','shotgun','pistol','sniper']; // what is on each of the four keys
  const GUNS=Object.freeze({rifle:{range:14,pick:5},shotgun:{range:5,pick:2},pistol:{range:11,pick:2},sniper:{range:26,pick:1}});
  const NEARER=Object.freeze({mp5:9,uzi:6}); // submachine guns are on the rifle's key, but want to be closer

  /* ---- finding its way ---------------------------------------------------- */
  const STEP=.5,RISE=.62,DROP=5;
  const AROUND=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  /** Every half metre of floor that can be walked to, up the ramp included. */
  class Paths{
    constructor(world,{radius,standHeight},from={x:0,z:24}){
      Object.assign(this,{world,radius:radius+.05,tall:standHeight-.05});
      this.nodes=[];this.cells=new Map();
      const EDGE=(world.half||30)-2,SIDE=this.side=Math.round(EDGE*2/STEP)+1; // 2 m short of the map's ends
      const cell=v=>Math.round((v+EDGE)/STEP),at=i=>i*STEP-EDGE;
      this.cell=cell;
      const add=(i,j,y)=>{
        const key=j*SIDE+i,list=this.cells.get(key)||[];
        let n=list.find(n=>Math.abs(n.y-y)<.3);
        if(!n){n={id:this.nodes.length,i,j,x:at(i),y,z:at(j),next:[]};list.push(n);this.cells.set(key,list);this.nodes.push(n);}
        return n;
      };
      // One height lookup for each square and storey, as those are the slow part.
      const floors=new Map(),floor=(i,j,y)=>{
        const key=(j*SIDE+i)*64+Math.round(y*4);
        if(!floors.has(key))floors.set(key,world.groundAt(at(i),at(j),y+RISE)??0);
        return floors.get(key);
      };
      if(this.fits(from.x,0,from.z))add(cell(from.x),cell(from.z),0);
      for(let h=0;h<this.nodes.length;h++){
        const n=this.nodes[h],open=[];
        for(const [di,dj] of AROUND){
          const i=n.i+di,j=n.j+dj;
          if(i<0||j<0||i>=SIDE||j>=SIDE)continue;
          if(di&&dj&&!(open.includes(di+',0')&&open.includes('0,'+dj)))continue; // no cutting corners
          if(!this.fits(at(i),n.y,at(j)))continue;
          const y=floor(i,j,n.y);
          if(n.y-y>DROP||!this.fits(at(i),y,at(j)))continue;
          open.push(di+','+dj);
          n.next.push(add(i,j,y));
        }
      }
    }
    fits(x,y,z){return !this.world.blocked(x,z,y+.3,y+this.tall,this.radius);}
    nearest(p){
      const SIDE=this.side,ci=this.cell(p.x),cj=this.cell(p.z);let best=null,least=Infinity;
      for(let r=0;r<=12&&(!best||r<2);r++)for(let i=ci-r;i<=ci+r;i++)for(let j=cj-r;j<=cj+r;j++){
        if(Math.max(Math.abs(i-ci),Math.abs(j-cj))!==r||i<0||j<0||i>=SIDE||j>=SIDE)continue;
        for(const n of this.cells.get(j*SIDE+i)||[]){
          const d=Math.hypot(n.x-p.x,n.z-p.z)+Math.abs(n.y-p.y)*3;if(d<least){least=d;best=n;}
        }
      }
      return best;
    }
    /** Squares to walk through, nearest first, or [] when there is no way. Leans towards
     *  the goal, which is much quicker to work out and rarely longer. */
    route(from,to){
      const a=this.nearest(from),b=this.nearest(to);if(!a||!b)return [];
      const cost=new Map([[a.id,0]]),came=new Map(),done=new Set(),heap=[[0,a]];
      const push=e=>{let i=heap.push(e)-1;for(;i;){const up=(i-1)>>1;if(heap[up][0]<=e[0])break;heap[i]=heap[up];i=up;}heap[i]=e;};
      const pop=()=>{const top=heap[0],e=heap.pop();if(heap.length){let i=0;
        for(;;){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=e[0])break;heap[i]=heap[c];i=c;}heap[i]=e;}return top;};
      while(heap.length){
        const n=pop()[1];if(done.has(n.id))continue;done.add(n.id);
        if(n===b){const out=[];for(let c=b;c;c=came.get(c.id))out.push(c);return out.reverse();}
        for(const m of n.next){
          const c=cost.get(n.id)+Math.hypot(m.x-n.x,m.z-n.z)+Math.abs(m.y-n.y);
          if(c<(cost.get(m.id)??Infinity)){cost.set(m.id,c);came.set(m.id,n);push([c+1.4*Math.hypot(m.x-b.x,m.z-b.z),m]);}
        }
      }
      return [];
    }
    /** Can it walk straight from a to b? Only asked on the level. */
    straight(a,b){
      if(Math.abs(a.y-b.y)>.1)return false;
      const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.25);
      for(let i=1;i<=n;i++){
        const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n;
        // Upstairs, a straight line may also run off the edge.
        if(!this.fits(x,a.y,z)||(a.y>.5&&!(this.cells.get(this.cell(z)*this.side+this.cell(x))||[]).some(n=>Math.abs(n.y-a.y)<.3)))return false;
      }
      return true;
    }
  }

  /* ---- deciding what to do ------------------------------------------------ */
  class Brain{
    constructor({world,body,weapons,skill='regular',random=Math.random,paths=null,turnOf=0}){
      // turnOf: 0 to 3. Looking around is the slow part, so several bots take turns at it.
      // It uses the standard guns, those of the player whose place it takes, or other guns than yours when you practise alone.
      Object.assign(this,{world,all:weapons,weapons:weapons.slice(0,4),random,turnOf,skill:SKILLS[skill]||SKILLS.regular});
      this.paths=paths||new Paths(world,body);
      this.foeId=null;this.pickAt=0;this.lifeId=null;this.seq=0;this.shots=0;this.reload=0;this.jump=0;this.toss=0;this.stabs=0;this.smoke=[];this.newLife(null);
    }
    between([a,b]){return a+(b-a)*this.random();}
    newLife(p){
      this.lifeId=p?p.lifeId:null;this.yaw=p?.shield?.yaw??p?.yaw??0;this.pitch=0;this.hp=p?p.hp+p.armor:0;
      this.sees=false;this.onTarget=0;this.unseen=Infinity;this.known=null;this.way=[];this.goal=null;this.thinkAt=0;
      this.trail=[];this.off={x:0,y:0,goalX:0,goalY:0,until:0};
      this.side=this.random()<.5?1:-1;this.sideFor=0;this.pause=0;this.left=0;this.nextShot=0;this.stuck=0;this.was=null;this.stale=0;this.foeHealth=0;this.duck=false;this.slideFor=0;this.ran=false;this.saw=false;this.wishFor=0;this.heal=false;this.tossUntil=0;this.stabAt=0;
      if(p)this.weapons=(p.guns||[0,1,2,3]).map(n=>this.all[n]);
      const guns=this.weapons.map((w,i)=>[i,GUNS[KINDS[i]].pick]);
      let n=this.random()*guns.reduce((t,g)=>t+g[1],0);
      this.gun=(guns.find(g=>(n-=g[1])<0)||[0])[0];
      this.heardShot=-1;this.faceUntil=0;this.high=this.random()<this.skill.head;
    }
    /** In gun game the guns change within a life. */
    noteGuns(p){const own=p.guns||[0,1,2,3];if(own.some((n,i)=>this.weapons[i]!==this.all[n]))this.weapons=own.map(n=>this.all[n]);}
    eye(p){return {x:p.x,y:p.y+(p.crouch?1.08:1.72)*.92,z:p.z};}
    clear(from,to){
      const d={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},n=Math.hypot(d.x,d.y,d.z);
      return n<.1||!Items.hidden(from,to,this.smoke)&&this.world.worldRayDistance(from,{x:d.x/n,y:d.y/n,z:d.z/n},n)>=n-.05;
    }
    /** Starts on another enemy knowing nothing about them, as if they had just come along. */
    face(id){
      if(id===this.foeId)return;
      Object.assign(this,{foeId:id,sees:false,headOnly:false,onTarget:0,unseen:Infinity,known:null,way:[],goal:null,thinkAt:0,
        trail:[],stale:0,foeHealth:0,duck:false,tossUntil:0,heardShot:-1});
    }
    /** Which of several enemies to fight: the nearest in sight, or else the nearest it can
     *  hear shooting. It stays with the one it has unless another is clearly nearer, and
     *  doesn't look away from a fight for someone it can't see. */
    choose({me,foes,tick,shots,task}){
      const ids=Object.keys(foes),now=foes[this.foeId];
      if(now?.alive&&tick<this.pickAt)return;
      if(ids.length<2){this.face(ids[0]);return;}
      this.pickAt=tick+12-(tick+this.turnOf)%12;
      const eye=this.eye(me);let best=null,least=Infinity;
      const away=id=>Math.hypot(foes[id].x-me.x,foes[id].y-me.y,foes[id].z-me.z)-(id===this.foeId?6:0)-(id===task?.foe?12:0);
      for(const id of ids.filter(id=>foes[id].alive).sort((a,b)=>away(a)-away(b))){
        const foe=foes[id],near=away(id),mine=id===this.foeId;
        if(near>=least)break; // even in plain sight it would come second
        const dist=near+(mine?6:0)+(id===task?.foe?12:0);
        const ahead=Math.abs(turn(Math.atan2(me.x-foe.x,me.z-foe.z),this.yaw))<.95;
        const seen=mine&&this.sees||dist<62&&ahead&&this.clear(eye,{x:foe.x,y:foe.y+(foe.crouch?1.08:1.72)*.63,z:foe.z});
        const heard=shots.some(s=>s.by===id&&tick-s.tick<20);
        const score=near+(seen?0:heard?40:80);
        if(score<least){least=score;best=id;}
      }
      if(best)this.face(best);else if(!now)this.face(ids[0]); // all down: wait near the one it has
    }
    /** Would a shot that way go into a friend who is nearer than the target? */
    friendInWay(eye,aim,dist,friends){
      return friends.some(f=>{
        if(!f.alive)return false;
        const x=f.x-eye.x,y=f.y+.95-eye.y,z=f.z-eye.z,along=x*aim.x+y*aim.y+z*aim.z;
        return along>0&&along<dist&&Math.hypot(x-aim.x*along,z-aim.z*along)<.55&&Math.abs(y-aim.y*along)<1.05;
      });
    }
    /** task: what the mode wants of it, or null (see botTask in MODES.md): {go:{x,y,z}, near, use, foe, rush}.
     *  One 60th of a second. me, foes and friends are players from the snapshot, foes by id;
     *  shots are everyone else's recent ones. Returns an input, and a shot when it fires. */
    think({me,foes,friends=[],tick,shots=[],items=[],task=null}){
      const s=this.skill;
      if(this.lifeId!==me.lifeId)this.newLife(me);
      if(me.alive)this.smoke=Items.clouds(items,tick);
      if(me.alive||!foes[this.foeId])this.choose({me,foes,tick,shots,task});
      const foe=foes[this.foeId];shots=shots.filter(x=>!x.by||x.by===this.foeId);
      const idle={seq:++this.seq,forward:0,strafe:0,yaw:this.yaw,pitch:this.pitch,sprint:false,crouch:false,
        jump:false,reload:false,weapon:this.gun,ads:false,jumpPress:this.jump,reloadPress:this.reload,throwPress:this.toss,knifePress:this.stabs,heal:false,use:false};
      if(!me.alive)return {input:idle};
      if(me.only!==undefined)this.gun=idle.weapon=me.only;
      // The match may choose the gun, as in a mode where it is earned.
      this.wishFor=me.weapon===this.gun?0:this.wishFor+1;if(this.wishFor>45){this.gun=idle.weapon=me.weapon;this.wishFor=0;}
      this.noteGuns(me);const gun=this.weapons[me.weapon],kind=KINDS[me.weapon],like=GUNS[kind];
      const eye=this.eye(me),dist=Math.hypot(foe.x-me.x,foe.y-me.y,foe.z-me.z);
      this.trail.push({x:foe.x,y:foe.y,z:foe.z});if(this.trail.length>s.lag+1)this.trail.shift();
      this.notice({me,foe,eye,dist,tick,shots});
      const run=this.flee(me,items,tick),throwing=!run&&this.lob(me,eye,tick);this.mend(me,!!run||throwing);

      /* ---- looking ---- */
      const engaged=this.sees&&this.onTarget>=s.react;
      // A fight that is getting nowhere is one to move in on.
      const health=foe.hp+foe.armor;this.stale=engaged&&health>=this.foeHealth?this.stale+TICK:0;this.foeHealth=health;
      const keep=me.blade?1.1:this.stale>4?2:NEARER[gun.id]||like.range; // with only a knife left, right up to them
      let lookYaw=this.yaw,lookPitch=0,aimed=false;
      if(this.sees){
        const at=this.trail[0],up=(foe.crouch?1.08:1.72)-(this.high||this.headOnly?.13:s.aimAt);
        const dx=at.x-eye.x,dy=at.y+up-eye.y,dz=at.z-eye.z,flat=Math.max(.3,Math.hypot(dx,dz));
        this.wander(tick,s.error/(1+Math.max(0,this.onTarget-s.react)/s.settle));
        lookYaw=Math.atan2(-dx,-dz)+this.off.x;lookPitch=Math.atan2(dy,flat)+this.off.y;
        // It believes it is on target when its aim is as steady as it gets.
        aimed=Math.abs(turn(lookYaw,this.yaw))<.06&&Math.abs(lookPitch-this.pitch)<.06;
      }

      /* ---- moving ---- */
      const at=task?.go&&Math.hypot(task.go.x-me.x,task.go.z-me.z)<=(task.near||1.5)&&Math.abs((task.go.y||0)-me.y)<1.5;
      // Busy with the mode's own action, it only stops for someone who is already shooting at it.
      const using=!!(task?.use&&at&&me.grounded&&!throwing&&!run&&(!this.sees||task.rush)&&tick>=this.faceUntil);
      if(task?.go&&!this.sees&&!at&&this.known&&!task.hunt&&this.unseen>1.5)this.known=null; // it has somewhere to be
      let forward=0,strafe=0,sprint=false,walk=null;
      if(using){this.way=[];this.goal=null;
      }else if(engaged&&this.stale<7&&!(task?.rush&&!at)){
        this.way=[];this.goal=null;
        if(--this.sideFor<=0){
          this.sideFor=Math.round(this.between([.35,1.3])/TICK);
          this.side=this.random()<s.strafe?(this.random()<.7?-this.side||1:this.side||1):0;
          this.duck=this.skill!==SKILLS.easy&&!me.blade&&dist>12&&this.random()<.2;
        }
        const steady=kind==='sniper'&&tick>=this.nextShot-12;     // stands still to take the shot
        forward=me.blade?+(dist>keep):steady||Math.abs(dist-keep)<2.5?0:Math.sign(dist-keep);
        strafe=steady||me.blade&&dist<4?0:this.side;sprint=!!me.blade&&s.sprint&&dist>4&&!strafe;
        if(!this.open(me,forward,strafe)){
          if(this.open(me,0,-strafe)&&strafe){this.side=strafe=-strafe;forward=0;}
          else if(this.open(me,forward,0))strafe=0;
          else forward=strafe=0;
        }
      }else if(this.heal||throwing){             // stands still for it
      }else if(at&&!this.sees&&!this.known&&!task.roam){ // there: keep watch, turning now and then
        this.way=[];this.goal=null;
        if(tick>=(this.watchUntil||0)){this.watchUntil=tick+this.between([50,130]);this.watch=this.yaw+this.between([-2.2,2.2]);}
        lookYaw=this.watch;
      }else if(!this.sees||dist>keep||task?.rush){
        walk=this.travel(me,foe,tick,task);
        if(walk&&!this.sees){lookYaw=walk.yaw;
          // Hit, or nearly there, it looks at where the player should be, not where it is going.
          if(this.known&&(tick<this.faceUntil||(this.unseen<6&&Math.hypot(this.known.x-me.x,this.known.z-me.z)<9)))lookYaw=Math.atan2(me.x-this.known.x,me.z-this.known.z);
        }
      }
      if(throwing){lookYaw=throwing.yaw;lookPitch=throwing.pitch;}
      const most=s.turnRate*TICK*(this.sees?1:.7),dy=turn(lookYaw,this.yaw);
      this.yaw+=clamp(dy*.22,-most,most);
      this.pitch=clamp(this.pitch+clamp((lookPitch-this.pitch)*.22,-most,most),-1.5,1.5);
      if(walk){ // walk where the path goes, whichever way it is looking
        const a=turn(walk.yaw,this.yaw);forward=Math.cos(a);strafe=-Math.sin(a);
        sprint=s.sprint&&walk.far&&forward>.9&&!this.sees;
      }

      if(run){const a=turn(run.yaw,this.yaw);forward=Math.cos(a);strafe=-Math.sin(a);sprint=forward>.9;}

      /* Running, and now someone is there, not far off, or shooting: sometimes down into a slide, straight on. */
      const news=(this.sees&&!this.saw)||this.faceUntil===tick+45;this.saw=this.sees;
      if(news&&this.ran&&me.sprint&&!me.slide&&this.slideFor<=0&&dist>5&&dist<16&&(tick*37+this.turnOf*23)%100<s.slide*100&&this.open(me,1,0))this.slideFor=6;
      const slide=this.slideFor>0&&!using&&!throwing;if(this.slideFor>0)this.slideFor--;
      if(slide){forward=1;strafe=0;sprint=true;}
      this.ran=sprint;

      /* ---- the gun ---- */
      const busy=throwing||this.heal||me.healT>0||me.reloadUntil>tick||tick<me.switchUntil||me.weapon!==this.gun;
      if(!busy&&me.reserve>0&&(me.mag===0||(this.unseen>1.5&&me.mag<gun.magSize*.5)))this.reload++;
      if(me.mag===0&&me.reserve===0&&!busy)this.gun=this.weapons.findIndex((w,i)=>me.inventory?.[i]&&me.inventory[i].mag+me.inventory[i].reserve>0);
      if(this.gun<0)this.gun=me.weapon;
      this.stab({me,foe,dist,tick,out:!!me.blade||me.mag===0||me.reloadUntil>tick});
      const ads=this.sees&&!busy&&!me.blade&&(kind==='sniper'||(kind!=='shotgun'&&dist>9));
      const input={...idle,forward,strafe,sprint,yaw:this.yaw,pitch:this.pitch,crouch:slide||engaged&&this.duck&&!forward,ads:ads&&!slide,
        weapon:this.gun,reloadPress:this.reload,jumpPress:this.jump,throwPress:this.toss,knifePress:this.stabs,heal:this.heal&&!using,use:using};
      let shot=null;
      if(engaged&&aimed&&!busy&&!using&&!me.blade&&me.mag>0&&!foe.shield&&foe.alive&&tick>=this.nextShot&&dist<gun.range*.8){
        const aim={x:-Math.sin(this.yaw)*Math.cos(this.pitch),y:Math.sin(this.pitch),z:-Math.cos(this.yaw)*Math.cos(this.pitch)};
        if(this.friendInWay(eye,aim,dist,friends)){if(!this.side)this.sideFor=0;return {input,shot};}
        shot={seq:++this.shots,after:input.seq,weapon:gun.id,view:tick,aim};
        if(gun.auto){
          if(this.left<=0)this.left=Math.round(this.between(s.burst));
          this.nextShot=tick+(--this.left>0?Math.ceil(3600/gun.rpm):this.between(s.rest)/TICK);
        }else this.nextShot=tick+Math.max(60/gun.rpm,(gun.pumpTime||gun.boltTime||0)+s.tap*(.8+this.random()*.5))/TICK;
      }
      return {input,shot};
    }
    /** What it has seen, heard and felt. It never acts on anything else but a rough guess. */
    notice({me,foe,eye,dist,tick,shots}){
      const total=me.hp+me.armor,hurt=total<this.hp-.01;this.hp=total;
      if(tick>=this.thinkAt){
        this.thinkAt=tick+4-(tick+this.turnOf)%4;
        const bearing=Math.abs(turn(Math.atan2(me.x-foe.x,me.z-foe.z),this.yaw));
        const inView=bearing<(this.unseen<4?1.4:.95),head=foe.crouch?1.08:1.72;
        const was=this.sees;
        const near=foe.alive&&dist<62&&inView,chest=near&&this.clear(eye,{x:foe.x,y:foe.y+head*.63,z:foe.z});
        this.headOnly=near&&!chest&&this.clear(eye,{x:foe.x,y:foe.y+head-.12,z:foe.z});
        this.sees=chest||this.headOnly;
        // Out of sight for now: a frag may bring them out.
        if(was&&!this.sees&&foe.alive&&me.grenades&&this.random()<this.skill.items)this.tossUntil=tick+90;
        if(this.sees&&!was&&this.unseen>1.2){this.onTarget=0;this.high=this.random()<this.skill.head;}
      }
      if(this.sees){this.onTarget+=TICK;this.unseen=0;this.known={x:foe.x,y:foe.y,z:foe.z};return;}
      this.unseen+=TICK;
      if(this.unseen>1.2)this.onTarget=0;
      if(!foe.alive){this.known=null;return;}
      const latest=shots.at(-1),heard=!!latest&&latest.seq>this.heardShot&&tick-latest.tick<20;if(heard)this.heardShot=latest.seq;
      const steps=dist<13&&foe.grounded&&!foe.crouch&&Math.hypot(foe.vx,foe.vz)>4&&tick%30===0;
      if(hurt||heard||steps){
        const blur=hurt?.5:clamp(dist*.12,1,5);
        this.known={x:foe.x+(this.random()*2-1)*blur,y:foe.y,z:foe.z+(this.random()*2-1)*blur};
        // Set off again only if this is news, not for every step it hears.
        if(!this.goal?.known||Math.hypot(this.goal.x-this.known.x,this.goal.z-this.known.z)>4)this.goal=null;
        this.unseen=Math.min(this.unseen,3);
        if(hurt)this.faceUntil=tick+45;
      }
    }
    /** Stabs someone within reach: at once when the gun is no use (out), otherwise now and then. */
    stab({me,foe,dist,tick,out}){
      if(!this.sees||!foe.alive||foe.shield||this.onTarget<this.skill.react||tick<this.stabAt||tick<me.switchUntil||me.throwAt||me.knifeAt)return;
      if(dist>Melee.KNIFE.reach-.25||Math.abs(foe.y-me.y)>1||Melee.off(this.yaw,me,foe)>.5)return;
      this.stabAt=tick+(out?12:40);
      if(out||this.random()<this.skill.knife)this.stabs++;
    }
    /** Uses its medical kit once it is hurt and nobody is in sight. */
    mend(me,busy){
      const safe=!this.sees&&!busy&&me.medkits>0&&me.hp<100;
      this.heal=!!this.skill.items&&safe&&(this.heal||me.hp<=55&&this.unseen>1.2);
    }
    /** Which way to aim a grenade at where the player was last seen, or null when it won't throw. */
    lob(me,eye,tick){
      if(me.throwAt)return this.aim||null;
      const k=this.known;this.aim=null;
      if(tick>=this.tossUntil||!me.grenades||this.sees||!k||me.reloadUntil>tick||tick<me.switchUntil)return null;
      const d=Math.hypot(k.x-me.x,k.z-me.z),yaw=Math.atan2(me.x-k.x,me.z-k.z),pitch=clamp((d-13)*.035,-.3,.4);
      const out={x:eye.x-Math.sin(yaw)*3.5,y:eye.y+pitch*3.5,z:eye.z-Math.cos(yaw)*3.5};
      if(d<8||d>24||!this.clear(eye,out)){this.tossUntil=0;return null;} // too near, or it would come back
      if(Math.abs(turn(yaw,this.yaw))<.05&&Math.abs(pitch-this.pitch)<.05){this.toss++;this.tossUntil=0;}
      return this.aim={yaw,pitch};
    }
    /** Away from a frag at its feet, once it has had time to notice it. */
    flee(me,items,tick){
      if(!this.skill.items)return null;
      const near=items.find(i=>i.kind===Items.FRAG&&!i.off&&i.at-tick<Items.BLAST.fuse-25&&Math.hypot(i.x-me.x,i.y-me.y,i.z-me.z)<Items.BLAST.reach);
      if(!near)return null;
      const away=Math.atan2(near.x-me.x,near.z-me.z);
      for(const a of [0,.6,-.6,1.2,-1.2,1.8,-1.8]){
        const yaw=away+a,to={x:me.x-Math.sin(yaw)*1.2,y:me.y,z:me.z-Math.cos(yaw)*1.2};
        if(this.paths.straight({x:me.x,y:me.y,z:me.z},to))return {yaw};
      }
      return null;
    }
    /** Its aim drifts around the target like a hand does, rather than jumping about. */
    wander(tick,size){
      const o=this.off;
      if(tick>=o.until){const a=this.random()*2*PI,r=.35+this.random()*.9;
        o.goalX=Math.cos(a)*r;o.goalY=Math.sin(a)*r*.6;o.until=tick+this.between([14,34]);}
      o.x+=(o.goalX*size-o.x)*.09;o.y+=(o.goalY*size-o.y)*.09;
    }
    /** Is there floor to step onto that way? */
    open(me,forward,strafe){
      const sy=Math.sin(this.yaw),cy=Math.cos(this.yaw),x=-sy*forward+cy*strafe,z=-cy*forward-sy*strafe,n=Math.hypot(x,z);
      return !n||this.paths.straight({x:me.x,y:me.y,z:me.z},{x:me.x+x/n*.9,y:me.y,z:me.z+z/n*.9});
    }
    /** Which way to walk: to where it last knew of the player, or to look around. */
    travel(me,foe,tick,task=null){
      const here=g=>g&&Math.hypot(g.x-me.x,g.z-me.z)<1.2&&Math.abs(g.y-me.y)<1;
      if(here(this.goal)){if(this.goal.known)this.known=null;this.goal=null;}
      const go=task?.go;
      // Set out again when the mode's place has moved, or there was none before.
      if(go&&this.goal&&(task.rush||!this.goal.known)&&(!this.goal.task||Math.hypot(this.goal.task.x-go.x,this.goal.task.z-go.z)>Math.max(1.5,(task.near||0)*.75)))this.goal=null;
      if(!this.goal){
        this.goal=go&&(task.rush||!this.known)?this.toward(go,task.near||0):this.known?{...this.known,known:true}:this.guess(me,foe);
        this.way=this.goal?this.paths.route(me,this.goal):[];
        if(!this.way.length){this.goal=null;this.known=null;return null;}
        const end=this.way.at(-1);Object.assign(this.goal,{x:end.x,y:end.y,z:end.z});
      }
      // Speed says nothing here: a player pushing at a wall still has it.
      if(++this.stuck>=45){
        const moved=this.was?Math.hypot(me.x-this.was.x,me.z-this.was.z):1;this.was={x:me.x,z:me.z};this.stuck=0;
        if(moved<.4){this.jump++;this.goal=null;this.known=null;return null;}
      }
      // Drop squares already passed, then cut across to the furthest one in a straight line.
      while(this.way.length>1&&Math.hypot(this.way[0].x-me.x,this.way[0].z-me.z)<.45)this.way.shift();
      if((tick+this.turnOf)%6===0)for(let i=Math.min(14,this.way.length-1);i>0;i--)
        if(this.paths.straight(me,this.way[i])){this.way.splice(0,i);break;}
      const to=this.way[0];
      return {yaw:Math.atan2(me.x-to.x,me.z-to.z),far:this.way.length>4};
    }
    /** A spot in the mode's place, not always the same one. */
    toward(go,near){
      const a=this.random()*2*PI,r=Math.sqrt(this.random())*near*.6;
      return {x:go.x+Math.cos(a)*r,y:go.y||0,z:go.z+Math.sin(a)*r,task:{x:go.x,z:go.z}};
    }
    /** Somewhere to look next. Loosely near the player, so that hiding doesn't end the
     *  practice, but never so exactly that hiding is pointless. */
    guess(me,foe){
      const all=this.paths.nodes;if(!all.length)return null;
      let best=null,least=Infinity;
      for(let i=0;i<12;i++){
        const n=all[Math.floor(this.random()*all.length)],away=Math.hypot(n.x-foe.x,n.z-foe.z);
        const score=Math.abs(away-9)+(Math.hypot(n.x-me.x,n.z-me.z)<6?20:0)+this.random()*10;
        if(score<least){least=score;best=n;}
      }
      return {x:best.x,y:best.y,z:best.z};
    }
  }

  /* ---- posing as a connection --------------------------------------------- */
  /** The same shape as the real connections: see link-health.js. me: which player it is. */
  function connect({room,mode='pvp',rules='duel',me='p2',...options}){
    const brain=new Brain(options),logic=Modes.logic(rules);let matchId=null;
    const send=(type,data)=>channel.onmessage?.({data:{type,role:'client',mode,room,...data}});
    const channel={onmessage:null,close(){channel.onmessage=null;},
      /** Tells the match this side is still here, after the player has paused it. */
      nudge(){send('ping',{nonce:1});},
      postMessage(m){
        if(m.type==='ack'&&m.matchId!==matchId){matchId=m.matchId;brain.newLife(null);send('ready',{matchId,revision:1});}
        else if(m.type==='ping'){send('pong',{nonce:m.nonce});channel.nudge();}
        else if(m.type==='snapshot'&&m.snapshot.state==='playing'&&m.snapshot.matchId===matchId){
          const {players,teams,tick,shots,items,play,remainingTicks:left}=m.snapshot,foes={},friends=[];
          for(const id in players)if(id!==me){if(teams&&teams[id]===teams[me])friends.push(players[id]);else foes[id]=players[id];}
          const task=play&&logic?.botTask?.(play,me,{players,teams,tick,left,ids:Object.keys(players)})||null;
          const {input,shot}=brain.think({me:players[me],foes,friends,tick,shots,items,task});
          send('input',{matchId,input});if(shot)send('shot',{matchId,...shot});
        }
      }};
    return channel;
  }
  /** Puts bots in some places of a match of three or four. `net` is the connection to the
   *  real players, which already says who each message is to and from, or null when there
   *  are none. Messages for a bot never reach it. What bots say is marked with `bot`.
   *  standIn(id,yes) has a bot play for one of those players for a while, without cutting
   *  them off: messages for them go to both. */
  function fill(net,{ids,...options}){
    const all=net||{onmessage:null,postMessage(){},close(){}},paths=new Paths(options.world,options.body);
    const bots=Object.fromEntries(ids.map((id,i)=>[id,connect({...options,paths,me:id,turnOf:i})]));
    const send=all.postMessage.bind(all),close=all.close.bind(all);
    const standing={},listen=(id,bot)=>{bot.onmessage=({data})=>all.onmessage?.({data,from:id,bot:true});return bot;};
    for(const id of ids)listen(id,bots[id]);
    all.postMessage=(m,to)=>{if(bots[to])bots[to].postMessage(m);else{send(m,to);standing[to]?.postMessage(m);}};
    all.standIn=(id,yes)=>{
      standing[id]?.close();delete standing[id];
      if(yes)standing[id]=listen(id,connect({...options,paths,me:id,turnOf:id.slice(1)%4}));
    };
    all.nudge=()=>{for(const id of ids)bots[id].nudge();};
    all.close=()=>{for(const bot of [...Object.values(bots),...Object.values(standing)])bot.close();close();};
    return all;
  }
  return Object.freeze({connect,fill,Brain,Paths,SKILLS});
});
