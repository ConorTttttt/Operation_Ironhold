/* Operation Ironhold: how a soldier is drawn and moves.
 *
 * Drawing only. Hit areas, movement and damage are decided elsewhere and never
 * read anything from here. The body is built to stay on them: every frame the
 * head is put where the head's hit area is, and the rest hangs from it.
 *
 * Nothing is played back. Feet are planted in the world and stay there until the
 * next step, so a body can't slide at any speed or in any direction. Hands are
 * placed on the weapon, so they hold it in every pose.
 *
 * Model space: metres, feet at y 0, facing -Z, the soldier's right is +X.
 */
(function(){'use strict';
const V=THREE.Vector3,Q=THREE.Quaternion,M=THREE.Matrix4,PI=Math.PI,DEG=PI/180;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;
const damp=(a,b,k,dt)=>lerp(a,b,1-Math.exp(-k*dt));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
/** Piecewise straight line through [x,y] points. */
const curve=(pts,x)=>{for(let i=1;i<pts.length;i++)if(x<=pts[i][0]){const [a,b]=pts[i-1],[c,d]=pts[i];return lerp(b,d,clamp((x-a)/(c-a),0,1));}return pts[pts.length-1][1];};
const X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1);
const euler=new THREE.Euler();
const turn=(x,y,z,out=new Q())=>out.setFromEuler(euler.set(x,y,z,'YXZ'));

/* Where the drawn head belongs: the middle of the head's hit area. */
const HEAD_Y=1.66,CROUCH_DROP=.70;
/* Steps by speed in m/s: seconds for both feet to step, the share of that a foot
   spends on the ground, how high it lifts. From running and walking studies. */
const CYCLE=[[0,1.25],[1,1.12],[1.75,.98],[2.6,.82],[3.5,.74],[4.9,.68],[7.9,.50]];
const GROUND=[[0,.66],[1.75,.60],[2.6,.47],[3.5,.36],[4.9,.285],[7.9,.225]];
const LIFT=[[0,.05],[1.75,.075],[3.5,.17],[4.9,.24],[7.9,.36]];

/* An overarm throw by seconds: it goes at .25. off: how far the left hand is from the gun.
   turn: the chest. x, y, z: the hand, from the middle of the shoulders. */
const TOSS={off:[[0,0],[.10,1],[.42,1],[.62,0]],turn:[[0,0],[.18,.55],[.25,.45],[.36,-.45],[.62,0]],
  x:[[0,-.20],[.18,-.34],[.25,-.32],[.33,-.12],[.62,-.05]],y:[[0,-.15],[.18,.12],[.25,.24],[.33,.16],[.45,-.18],[.62,-.20]],z:[[0,-.25],[.18,.16],[.25,.05],[.33,-.46],[.45,-.46],[.62,-.35]]};
/* A stab with the left hand by seconds, laid out as TOSS: back, in at .13, and away. */
const STAB={off:[[0,0],[.06,1],[.34,1],[.56,0]],turn:[[0,0],[.06,.22],[.13,-.50],[.24,-.42],[.50,0]],
  x:[[0,-.16],[.06,-.27],[.13,.02],[.24,.04],[.50,-.14]],y:[[0,-.18],[.06,-.14],[.13,-.06],[.24,-.10],[.50,-.24]],z:[[0,-.28],[.06,-.06],[.13,-.52],[.24,-.48],[.50,-.30]]};
/* With only a knife left he keeps it up in front of him. */
const GUARD=[-.10,-.10,-.34];
/* Seconds to change guns, and how much of that is left when the new one is taken. */
const SWAP=.52,TAKEN=.30;

/* How much of a blow each part of him takes, by where it lands: d head, s shoulders, e elbows, w hands,
   h hips, k knees, a feet. WHOLE is for one that throws him. */
const STRUCK={chest:{d:.9,s:1.15,e:.8,w:.6,h:.45,k:0,a:0},belly:{d:.1,s:.35,e:.5,w:.6,h:1.35,k:.2,a:0},
  arms:{d:.5,s:.8,e:1.1,w:.8,h:.35,k:0,a:0},legs:{d:-.2,s:-.1,e:0,w:0,h:.6,k:2.1,a:2.3},back:{d:1,s:1.1,e:.7,w:.5,h:.7,k:0,a:0},
  head:{d:2,s:.8,e:.5,w:.4,h:.3,k:0,a:0}};
const WHOLE={d:.95,s:1.08,e:.9,w:.8,h:.95,k:.85,a:.75},FALL_STEP=1/120;

const CHAIN=['pelvis','spine_01','spine_02','spine_03','neck_01','head'];
const LIMBS=['clavicle','upperarm','lowerarm','lowerarm_twist','hand','thigh','calf','foot','ball'];
const FINGERS=['index','middle','ring','pinky'];

/* ---- the skeleton ------------------------------------------------------ */
/** Rest positions and directions, worked out once per model and shared. */
function measure(scene){
  scene.updateMatrixWorld(true);
  const bones={},inv=new M().copy(scene.matrixWorld).invert(),m=new M(),s=new V();
  scene.traverse(o=>{if(!o.isBone)return;
    const b=bones[o.name]={name:o.name,parent:o.parent.isBone?o.parent.name:null,pos:new V(),q:new Q(),local:o.position.clone(),localQ:o.quaternion.clone()};
    m.multiplyMatrices(inv,o.matrixWorld).decompose(b.pos,b.q,s);b.qi=b.q.clone().invert();});
  const at=n=>bones[n].pos,dir=(a,b)=>at(b).clone().sub(at(a)).normalize();
  const rest={bones,at,dir,len:(a,b)=>at(a).distanceTo(at(b)),hand:{},grip:{}};
  for(const sd of 'lr'){
    const f=dir('hand_'+sd,'middle_01_'+sd),k=at('index_01_'+sd).clone().sub(at('pinky_01_'+sd));
    rest.hand[sd]=new Q().setFromRotationMatrix(frame(f,k)).invert();
    // Which way fingers close: rest hands already sag a little towards the palm.
    const tip=dir('middle_01_'+sd,'middle_03_'+sd),axis=k.addScaledVector(f,-k.dot(f)).normalize();
    const sign=new V().crossVectors(axis,f).dot(tip)>0?1:-1;
    rest.grip[sd]={axis:axis.multiplyScalar(sign)};
  }
  return rest;
}
/** Axes from a main direction and a rough second one. */
const fa=new V(),fb=new V(),fc=new V();
function frame(a,b,out=new M()){
  fa.copy(a).normalize();fb.copy(b).addScaledVector(fa,-fa.dot(b)).normalize();fc.crossVectors(fa,fb);
  return out.makeBasis(fa,fb,fc);
}
/** Finger joints for a closed hand, as turns relative to the bone above. */
function closeHand(rest,sd,amount,index,thumb){
  const out={},{axis}=rest.grip[sd],q=new Q();
  const run=(names,turns,ax)=>{let total=0,above='hand_'+sd,was=new Q();
    names.forEach((n,i)=>{total+=turns[i];
      const now=q.setFromAxisAngle(ax,total).clone().multiply(rest.bones[n].q);
      const up=was.clone().multiply(rest.bones[above].q).invert();
      out[n]=up.multiply(now);was=new Q().setFromAxisAngle(ax,total);above=n;});};
  for(const g of FINGERS){const a=(g==='index'?index:amount)*DEG;run(['_01_','_02_','_03_'].map(j=>g+j+sd),[a*.8,a*1.15,a*.7],axis);}
  const palm=new V().crossVectors(axis,rest.dir('hand_'+sd,'middle_01_'+sd)).normalize();
  const across=rest.dir('index_01_'+sd,'pinky_01_'+sd),tx=new V().crossVectors(rest.dir('thumb_01_'+sd,'thumb_03_'+sd),across.addScaledVector(palm,.8)).normalize();
  run(['_01_','_02_','_03_'].map(j=>'thumb'+j+sd),[thumb*DEG*.4,thumb*DEG*.5,thumb*DEG*.6],tx);
  return out;
}

/* ---- weapons ----------------------------------------------------------- */
/* Where the hands go, in the weapon's own space (muzzle -Z, up +Y), and where the
   weapon sits when it is up: relative to the middle of the shoulders. */
/* The hollow between the vest's strap and the right arm, from the middle of the shoulders
   and turning with the chest. The butt of a gun with a stock sits here. */
const POCKET=[.138,.028,-.076],BLADE=.36;
const HOLDS={
  long:{right:[0,-.095,.088],left:[0,-.026,-.235],up:[.085,.075,-.315]},
  shotgun:{right:[0,-.082,.104],left:[0,-.044,-.285],up:[.085,.075,-.315]},
  sniper:{right:[0,-.088,.095],left:[0,-.036,-.245],up:[.085,.075,-.36]},
  pistol:{right:[0,-.050,.033],left:[-.012,-.058,.030],up:[.03,.10,-.50]}
};

/* ---- one soldier ------------------------------------------------------- */
const tmp=Array.from({length:12},()=>new V()),tq=Array.from({length:8},()=>new Q()),tm=new M(),tm2=new M(),magOut=new V(),chestAt=new V();
class Soldier{
  /** model: from Soldiers.add. weapon: {object, hold, muzzle} */
  constructor(model,{scene,ground=null,blocked=null,team=null}={}){
    this.model=model;this.rest=model.rest;this.scene=scene;this.ground=ground;this.blocked=blocked;
    this.root=new THREE.Group();this.root.name='soldier';this.bones={};this.lods=[];
    this.body=cloneBody(model.scene,this);if(team!==null)wearTeam(this,team);this.root.add(this.body);scene.add(this.root);
    this.wq={};this.wp={};for(const n in this.rest.bones){this.wq[n]=new Q();this.wp[n]=new V();}
    this.weapon=null;this.gunAt=new V();this.gunQ=new Q();
    this.feet={l:foot('l'),r:foot('r')};
    this.pos=new V();this.vel=new V();this.acc=new V();this.setLod(0);this.reset();
  }
  reset(){
    Object.assign(this,{fresh:true,dead:false,rag:null,phase:0,moving:false,speed:0,crouchK:0,slideK:0,aimK:1,sprintK:0,airK:0,airT:0,land:0,landV:0,
      hipYaw:0,yaw:0,pitch:0,kick:0,kickV:0,hurt:0,hurtV:0,hurtTurn:0,hurtSide:0,hurtBack:1,cycleT:-1,throwT:-1,stabT:-1,stabbing:false,bladeK:0,throwArmed:false,healK:0,healT:0,leanF:0,leanS:0,reloadT:-1,time:Math.random()*20,drawnY:0,vy:0,swapT:0});
    this.vel.set(0,0,0);this.acc.set(0,0,0);
    if(this.wanted&&this.wanted!==this.weapon)this.equip(this.wanted);
    if(this.weapon&&this.weapon.object.parent!==this.root)this.root.add(this.weapon.object);
    this.weapon?.parts?.show(false);this.holdKnife(false);
  }
  /** Takes another gun: the one in his hands goes down first, then the new one comes up. */
  setWeapon(w){
    if(this.wanted===w)return;
    this.wanted=w;
    if(!this.weapon||this.fresh||this.dead)this.equip(w);
    else{this.swapT=Math.max(this.swapT,SWAP);w.object.visible=false;this.root.add(w.object);w.object.position.copy(this.gunAt);w.object.quaternion.copy(this.gunQ);}
  }
  equip(w){
    if(this.weapon&&this.weapon!==w){this.weapon.object.visible=false;this.weapon.parts?.show(false);}
    this.weapon=w;this.cycleT=-1;w.object.visible=true;this.root.add(w.object);
    const c=w.close||(w.close={});
    for(const sd of 'lr')c[sd]=c[sd]||closeHand(this.rest,sd,sd==='r'?62:w.hold==='pistol'?58:48,sd==='r'?28:w.hold==='pistol'?58:42,sd==='r'?35:25);
    for(const sd of 'lr')for(const n in c[sd])this.bones[n].quaternion.copy(c[sd][n]);
  }
  /** The knife in his left hand, and a fist round it. */
  holdKnife(yes){
    if(!!this.fist===yes)return;this.fist=yes;
    if(!this.knife){this.knife=window.IronholdMelee.model(THREE);this.knife.traverse(o=>{o.castShadow=true;});this.root.add(this.knife);}
    this.knife.visible=yes;
    const c=yes?this.rest.fist||(this.rest.fist=closeHand(this.rest,'l',74,66,48)):this.weapon?.close?.l;
    for(const n in c)this.bones[n].quaternion.copy(c[n]);
  }
  /** A shot: the weapon jumps back into the shoulder, and then a pump or bolt is worked. */
  fire(strength=1){
    if(this.dead)return;
    if(this.wanted!==this.weapon){this.equip(this.wanted);this.swapT=0;}
    const c=this.weapon&&this.weapon.cycle;this.kickV+=(c?15:9)*strength;if(c)this.cycleT=0;
  }
  /** Hit but not killed: the shoulders are thrown round and back, while the head stays on its hit area.
      dir: which way the shot was going, in the world. hard: about 1 for a rifle shot. */
  hit(dir,hard=1){
    if(this.dead)return;
    const n=dir&&Math.hypot(dir.x,dir.z)||0,c=Math.cos(this.yaw),s=Math.sin(this.yaw),x=n?(c*dir.x-s*dir.z)/n:0,z=n?(s*dir.x+c*dir.z)/n:1;
    this.hurtV=Math.min(this.hurtV+11*clamp(hard,.4,1.5),15);this.hurtSide=x;this.hurtBack=z;this.hurtTurn=Math.random()<.5?-1:1;
  }
  setLod(i){i=Math.min(i,this.lods.length-1);if(i===this.lod)return;this.lod=i;this.lods.forEach((l,j)=>l.forEach(m=>{m.visible=j===i;}));this.shade.forEach(m=>{m.visible=i===0;});}
  dispose(){this.scene.remove(this.root);if(this.weapon)this.scene.remove(this.weapon.object);this.skeleton.dispose();}

  /** s: {x,y,z,yaw,pitch,crouch,grounded,aim,reloading,throwing,healing,stabbing,blade,sliding}. blade: a knife is all he has. Call once per drawn frame.
      reloading is also true while throwing or healing. */
  update(s,dt){
    if(dt<=0)return;
    if(this.dead){this.updateRagdoll(dt);return;}
    this.time+=dt;
    /* Motion comes from where the body is drawn, so the steps match it exactly. */
    const jump=this.fresh||Math.hypot(s.x-this.pos.x,s.z-this.pos.z)>1.6||Math.abs(s.y-this.pos.y)>2.5;
    if(!jump){
      const vx=(s.x-this.pos.x)/dt,vz=(s.z-this.pos.z)/dt,k=1-Math.exp(-22*dt),ox=this.vel.x,oz=this.vel.z;
      this.vel.x+=(vx-ox)*k;this.vel.z+=(vz-oz)*k;
      this.acc.x=damp(this.acc.x,(this.vel.x-ox)/dt,9,dt);this.acc.z=damp(this.acc.z,(this.vel.z-oz)/dt,9,dt);
      this.vy=damp(this.vy,(s.y-this.pos.y)/dt,25,dt);
    }
    this.pos.set(s.x,s.y,s.z);
    if(jump){this.vel.set(0,0,0);this.acc.set(0,0,0);this.vy=0;this.yaw=s.yaw;this.crouchK=s.crouch?1:0;}
    this.yaw=s.yaw;this.root.position.copy(this.pos);this.root.rotation.y=s.yaw;
    this.pitch=damp(this.pitch,clamp(s.pitch||0,-1.3,1.3),20,dt);
    const speed=this.speed=Math.hypot(this.vel.x,this.vel.z);
    this.crouchK=damp(this.crouchK,s.crouch?1:0,26,dt);
    this.slideK=damp(this.slideK,s.sliding?1:0,s.sliding?20:13,dt);
    this.sprintK=damp(this.sprintK,s.aim!==false&&speed<6.3||s.crouch||s.grounded===false?0:s.aim===false?1:clamp((speed-6.1)/.8,0,1),9,dt);
    this.aimK=damp(this.aimK,s.aim===false?0:1,8,dt);
    if(s.reloading&&!s.throwing&&!s.healing){if(this.reloadT<0)this.reloadT=0;this.reloadT+=dt/(s.reloadSeconds||2.15);}else this.reloadT=-1;
    if(this.swapT>0){this.swapT=Math.max(0,this.swapT-dt);if(this.swapT<=TAKEN&&this.wanted!==this.weapon)this.equip(this.wanted);}
    const cycle=this.weapon&&this.weapon.cycle;
    if(this.cycleT>=0&&(!cycle||(this.cycleT+=dt/cycle.time)>=1))this.cycleT=-1;
    /* the arm is back while the throw is on its way, and swings through when it goes */
    if(s.throwing){if(this.throwT<0||this.throwT>=.25)this.throwT=0;this.throwT=Math.min(this.throwT+dt,.249);this.throwArmed=true;}
    else if(this.throwT>=0){if(this.throwArmed){this.throwT=.25;this.throwArmed=false;}this.throwT+=dt;if(this.throwT>.62)this.throwT=-1;}
    if(s.stabbing&&!this.stabbing)this.stabT=0;else if(this.stabT>=0&&(this.stabT+=dt)>.56)this.stabT=-1;
    this.stabbing=!!s.stabbing;this.bladeK=this.fresh?+!!s.blade:damp(this.bladeK,s.blade?1:0,14,dt);
    if(this.weapon&&this.swapT<=0)this.weapon.object.visible=!s.blade;
    this.healK=damp(this.healK,s.healing?1:0,9,dt);this.healT=s.healing?this.healT+dt:0;
    /* in the air, and the give in the knees on landing */
    const air=s.grounded===false;
    if(air){this.airT+=dt;this.landV=Math.min(this.landV,this.vy);}
    else{if(this.airT>.12){this.land=clamp(-this.landV*.022,.03,.15);this.plantAll();}this.airT=0;this.landV=0;}
    this.airK=damp(this.airK,air&&this.airT>.05?1:0,air?16:22,dt);
    this.land=damp(this.land,0,7,dt);
    /* recoil: a stiff spring */
    for(let left=dt;left>1e-6;left-=1/60){const h=Math.min(left,1/60);
      this.kickV+=(-420*this.kick-30*this.kickV)*h;this.kick+=this.kickV*h;
      this.hurtV+=(-150*this.hurt-15*this.hurtV)*h;this.hurt+=this.hurtV*h;}

    /* which way he is going, seen from his own body */
    const c=Math.cos(s.yaw),sn=Math.sin(s.yaw),lx=c*this.vel.x-sn*this.vel.z,lz=sn*this.vel.x+c*this.vel.z;
    this.lx=lx;this.lz=lz;
    /* Hips turn part of the way into a sidestep, forwards or backwards. */
    let hip=0;
    if(speed>.5){const a=Math.atan2(-lx,-lz);hip=Math.abs(a)<1.85?a*.55:wrap(a-PI)*.5;hip*=clamp((speed-.5)/1.2,0,1);}
    else if(!this.fresh)hip=clamp((wrap(this.feet.l.yaw-s.yaw)+wrap(this.feet.r.yaw-s.yaw))*.25,-.5,.5);
    this.hipYaw=damp(this.hipYaw,hip,9,dt);
    this.stepFeet(dt,speed,air||!!s.sliding);
    this.pose(speed,dt);
    this.fresh=false;
  }

  /* ---- feet: where the balls of the feet are, in the world ---- */
  /** Where a foot rests, in model space, for the way he is standing. */
  neutral(f,speed,out){
    const side=f.sd==='l'?-1:1,go=clamp(speed/1.6,0,1),k=this.crouchK,w=lerp(lerp(.15,.17,k),lerp(.095,.13,k),go);
    const x=side*w,z=lerp(side*lerp(.13,.29,k),0,go)-.09+(this.hipZ||0)*lerp(.6,.9,go);
    const c=Math.cos(this.hipYaw),s=Math.sin(this.hipYaw);
    return out.set(c*x+s*z,0,-s*x+c*z);
  }
  toWorld(v){const c=Math.cos(this.yaw),s=Math.sin(this.yaw),x=c*v.x+s*v.z,z=-s*v.x+c*v.z;v.x=x+this.pos.x;v.z=z+this.pos.z;return v;}
  toModel(v){const c=Math.cos(this.yaw),s=Math.sin(this.yaw),x=v.x-this.pos.x,z=v.z-this.pos.z;v.x=c*x-s*z;v.z=s*x+c*z;return v;}
  plantAll(){for(const f of [this.feet.l,this.feet.r]){this.neutral(f,this.speed,f.at);this.toWorld(f.at);f.yaw=this.yaw+this.hipYaw;f.planted=true;f.lift=0;f.heel=0;f.u=0;}}
  stepFeet(dt,speed,air){
    const {l,r}=this.feet;
    if(this.fresh){this.plantAll();this.phase=0;}
    if(air){ // hanging legs, or a slide; see pose
      this.moving=false;for(const f of [l,r]){this.neutral(f,2,f.at);this.toWorld(f.at);f.yaw=this.yaw+this.hipYaw*.5;f.planted=false;f.lift=0;f.heel=damp(f.heel,.6,14,dt);f.u=0;}return;}
    const k=this.crouchK,go=speed>(this.moving?.22:.38);
    if(go){
      const T=lerp(curve(CYCLE,speed),.52,k*clamp(speed/1.5,0,1))*lerp(.82,1,clamp(-this.lz/speed,0,1)),duty=lerp(curve(GROUND,speed),.52,k),was=this.moving;
      this.T=T;this.duty=duty;
      if(!was){ // set off with the foot that is furthest behind
        const back=f=>(f.at.x-this.pos.x)*this.vel.x+(f.at.z-this.pos.z)*this.vel.z;
        this.phase=(back(l)<back(r)?0:.5)+duty;
      }
      this.moving=true;this.phase=(this.phase+dt/T)%1;
      for(const f of [l,r]){
        const p=(this.phase+(f===l?0:.5))%1,forward=-(Math.sin(this.hipYaw)*this.lx+Math.cos(this.hipYaw)*this.lz)/Math.max(speed,.1);
        const run=clamp((speed-2)/1.8,0,1);
        if(p<duty){
          if(!f.planted){f.planted=true;f.lift=0;}
          const q=p/duty,heel=smooth((q-.45)/.55)*lerp(.65,.95,run)*clamp(forward,0,1),toe=(1-smooth(q/.22))*(forward>0?-.20*(1-run*.6):.35);
          f.heel=damp(f.heel,heel+toe,45,dt);f.p=q;
        }else{
          const u=(p-duty)/(1-duty);
          if(f.planted){f.planted=false;f.from.copy(f.at);f.fromYaw=f.yaw;f.u0=u;}
          const w=clamp((u-f.u0)/Math.max(.05,1-f.u0),0,1),left=(1-u)*(1-duty)*T,ahead=left+duty*T*lerp(.46,.36,run);
          const t=this.neutral(f,speed,tmp[0]);this.toWorld(t);t.x+=this.vel.x*ahead;t.z+=this.vel.z*ahead;
          const e=smooth(Math.pow(w,lerp(1.05,1.15,run)));
          f.at.x=lerp(f.from.x,t.x,e);f.at.z=lerp(f.from.z,t.z,e);
          /* a lifted foot is pulled along by the leg, not left at full stretch */
          const hip=tmp[1].set(0,0,this.hipZ||0);this.toWorld(hip);const ox=f.at.x-hip.x,oz=f.at.z-hip.z,o=Math.hypot(ox,oz),most=lerp(.62,forward>0?.60:.45,smooth(w*3));
          if(o>most){f.at.x=hip.x+ox*most/o;f.at.z=hip.z+oz*most/o;}
          f.lift=Math.sin(PI*Math.pow(w,lerp(.8,.7,run)))*lerp(curve(LIFT,speed),.10,k)*lerp(.5,1,clamp(forward,0,1));
          f.yaw=f.fromYaw+wrap(this.yaw+this.hipYaw-f.fromYaw)*smooth(w*1.3);
          const heel=forward>0?lerp(lerp(.65,1.15,run)*(1-smooth((w-.25)/.6)),-.20*(1-run*.6),smooth((w-.6)/.4)):.35;
          f.heel=damp(f.heel,heel,26,dt);
        }
      }
      return;
    }
    /* standing: shuffle a foot only once it has been left behind */
    this.moving=false;
    for(const f of [l,r]){
      const other=f===l?r:l,t=this.neutral(f,0,tmp[0]);this.toWorld(t);
      if(f.planted){
        f.heel=damp(f.heel,0,14,dt);f.lift=0;
        const off=Math.hypot(t.x-f.at.x,t.z-f.at.z),turned=Math.abs(wrap(this.yaw-f.yaw));
        if(other.planted&&(off>.13||turned>.60)){f.planted=false;f.from.copy(f.at);f.fromYaw=f.yaw;f.u=0;f.u0=0;}
      }else{
        f.u=Math.min(1,f.u+dt/.24);const e=smooth(f.u);
        if(f.u===0||f.u0){f.from.copy(f.at);f.u0=0;}
        f.at.x=lerp(f.from.x,t.x,e);f.at.z=lerp(f.from.z,t.z,e);f.yaw=f.fromYaw+wrap(this.yaw-f.fromYaw)*e;
        f.lift=Math.max(damp(f.lift,0,12,dt),Math.sin(PI*f.u)*.05);f.heel=damp(f.heel,.25*(1-f.u),14,dt);
        if(f.u>=1){f.planted=true;f.lift=0;f.u=0;}
      }
    }
  }

  /* ---- the whole body from the feet, the head and the weapon ---- */
  set(n,d){this.wq[n].multiplyQuaternions(d,this.rest.bones[n].q);}
  follow(n){const b=this.rest.bones[n],p=b.parent;this.wp[n].copy(b.local).applyQuaternion(this.wq[p]).add(this.wp[p]);}
  /** Two bones from a to a target; the middle joint points along pole. */
  reach(a,b,c,target,pole,restPole){
    const R=this.rest,A=this.wp[a],l1=R.len(a,b),l2=R.len(b,c),u=tmp[6].copy(target).sub(A),far=u.length();
    const D=clamp(far,Math.abs(l1-l2)+.02,(l1+l2)*.9985);u.multiplyScalar(1/Math.max(far,1e-5));
    const p=tmp[7].copy(pole).addScaledVector(u,-u.dot(pole)).normalize(),ca=(l1*l1+D*D-l2*l2)/(2*l1*D);
    const knee=tmp[8].copy(A).addScaledVector(u,l1*ca).addScaledVector(p,l1*Math.sqrt(Math.max(0,1-ca*ca))),end=tmp[9].copy(A).addScaledVector(u,D);
    const n=tmp[10].crossVectors(p,u);
    this.aimBone(a,b,tmp[11].subVectors(knee,A),n,restPole);this.wp[b].copy(knee);
    this.aimBone(b,c,tmp[11].subVectors(end,knee),n,restPole);this.wp[c].copy(end);
  }
  aimBone(a,b,dir,n,restPole){
    const key=a+'>'+b,cache=this.rest.aims||(this.rest.aims={});
    let q=cache[key];
    if(!q){const d=this.rest.dir(a,b);q=cache[key]=new Q().setFromRotationMatrix(frame(d,new V().crossVectors(restPole,d))).invert();}
    const d=tq[7].setFromRotationMatrix(frame(dir,n,tm2)).multiply(q);this.set(a,d);
  }
  pose(speed,dt){
    const R=this.rest,k=this.crouchK,air=this.airK,wq=this.wq,wp=this.wp,ph=this.phase,duty=this.duty||.6,go=this.go=damp(this.go||0,this.moving?1:0,12,dt),lean=1-Math.exp(-17*dt);
    const mid=2*PI*(ph-duty/2),run=clamp((speed-2)/1.8,0,1)*go,breath=Math.sin(this.time*1.7);
    const fwd=clamp(-this.lz/4.9,-1,1.6),side=clamp(this.lx/4.9,-1.2,1.2);
    /* accelerating bodies lean into it */
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),ax=c*this.acc.x-s*this.acc.z,az=s*this.acc.x+c*this.acc.z;
    this.leanF=lerp(this.leanF,clamp(-az*.006,-.16,.20),lean);this.leanS=lerp(this.leanS,clamp(ax*.006,-.16,.16),lean);
    const leanF=(fwd>0?.08+.17*fwd:.02+.05*fwd)*clamp(speed/3,0,1)*(1-k*.5)+this.leanF+lerp(.055,0,go),leanS=side*.07+this.leanS;
    const swing=Math.cos(mid)*go; // +1 left foot under the body, -1 right
    const stride=Math.sin(mid)*go*clamp(speed/3.5,.3,1); // left foot going back
    /* Weapon up: shoulders bladed a little; the hips keep going where the legs go. */
    const stock=!!(this.weapon&&this.weapon.butt),up0=this.aimK*(1-this.sprintK),blade=stock?BLADE:.16,tuck=stock?up0*(1-this.healK):0;
    const hipYaw=this.hipYaw+lerp(stock?-.28:-.20,0,go)*(1-air),pelvis=turn(-(leanF*.45+k*lerp(.34,.62,go)+air*.05),hipYaw-stride*.12*fwd,-leanS*.5+swing*.045*(1-k*.5),new Q());
    const hands=1-this.healK,up=this.pitch*this.aimK*(1-this.sprintK)*hands;
    /* standing still he shifts his weight from one leg to the other, and never quite stops moving */
    const idle=(1-go)*(1-air),shift=Math.sin(this.time*.55)*.6+Math.sin(this.time*.23+1)*.4,toss=this.throwT>=0?curve(TOSS.turn,this.throwT):this.stabT>=0?curve(STAB.turn,this.stabT):0;
    pelvis.multiply(turn(0,shift*.035*idle,shift*.030*idle*(1-k),tq[0]));
    const hurt=this.hurt;
    const chest=turn(-(leanF+k*lerp(.58,.86,go)+air*.12+this.land*1.1)+up*.42+this.kick*.35+hurt*this.hurtBack*.55,-blade*up0+stride*(.07+.11*this.sprintK)+this.sprintK*.05+hurt*this.hurtTurn*.75+toss,-leanS-swing*.02+.02*this.kick-hurt*this.hurtSide*.55-shift*.018*idle,new Q());
    const look=turn(clamp(this.pitch*.9,-.8,.8)*hands-.45*this.healK-.03*this.aimK-leanF*.15+hurt*this.hurtBack*.25,stride*-.01,-.07*up0-.09*tuck,new Q());
    const at=(n,q)=>{if(n!=='pelvis')this.follow(n);this.set(n,q);};
    wp.pelvis.set(0,0,0);at('pelvis',pelvis);
    at('spine_01',tq[0].copy(pelvis).slerp(chest,.35));at('spine_02',tq[0].copy(pelvis).slerp(chest,.72));at('spine_03',chest);
    /* with a stock in his shoulder he brings his head over and down to the sights */
    at('neck_01',tq[0].copy(chest).slerp(look,.45).premultiply(turn(-.22*tuck,0,-.26*tuck,tq[1])));at('head',look);
    /* hang it all from the head */
    const bob=(lerp(.015,-.026,run)*Math.cos(2*mid))*go*(1-k*.6),hang=tmp[0].copy(this.model.headCentre).applyQuaternion(look).add(wp.head);
    const headY=HEAD_Y-CROUCH_DROP*k-.012*this.aimK-.032*run*(1-k)-.015*go*(1-k)-this.land*(1-k)+bob+breath*.0025;
    const root=tmp[1].set(side*.01-hang.x-swing*.012,headY-hang.y,-hang.z);
    for(const n of CHAIN)wp[n].add(root);
    this.hipZ=damp(this.hipZ||0,wp.pelvis.z,9,dt);

    /* legs */
    for(const sd of 'lr'){
      const f=this.feet[sd],sgn=sd==='l'?-1:1;at('thigh_'+sd,pelvis);
      const yaw=wrap(f.yaw-this.yaw),kneel=k*(1-go)*(sd==='r'?1:0),heel=f.heel+kneel*.95;
      const fq=turn(-heel,yaw,0,tq[1]),ball=tmp[2].copy(f.at);this.toModel(ball);ball.y=R.at('ball_'+sd).y+f.lift;
      if(air>.01){const rise=clamp(this.vy/7,-1,1);
        const hang=tmp[3].set(sgn*.13,wp['thigh_'+sd].y-lerp(.81,.68,clamp(rise*.5+.5,0,1))+(sd==='l'?.16:0),(sd==='l'?-.22:.20)*lerp(.6,1,clamp(rise*.5+.5,0,1)));ball.lerp(hang,air);}
      if(this.slideK>.01){ // the left leg out in front, the right one folded under him
        const v=Math.hypot(this.lx,this.lz)||1,far=sd==='l'?.62:.02,hip=wp['thigh_'+sd];
        ball.lerp(tmp[3].set(hip.x+this.lx/v*far+sgn*.03,R.at('ball_'+sd).y+(sd==='l'?.05:0),hip.z+this.lz/v*far),this.slideK);
        fq.slerp(turn(sd==='l'?.55:-.95,yaw,0,tq[3]),this.slideK);}
      const ankle=tmp[4].copy(R.at('foot_'+sd)).sub(R.at('ball_'+sd)).applyQuaternion(fq).add(ball);
      /* a knee goes the way its foot points, and outwards when low */
      const out=lerp(.10,lerp(.32,.55,go),k)*sgn,pole=tmp[5].set(-Math.sin(yaw)*.8-Math.sin(hipYaw)*.2+out,kneel*-.9+k*go*.7,-1);
      this.reach('thigh_'+sd,'calf_'+sd,'foot_'+sd,ankle,pole,tmp[3].set(0,0,-1));
      this.set('foot_'+sd,fq);this.follow('ball_'+sd);this.set('ball_'+sd,turn(-Math.min(heel,0)-(air>.5?.2:0),yaw,0,tq[2]));
    }

    /* the weapon: up in the shoulder, carried low, or across the chest at a sprint */
    const w=this.weapon,h=w&&HOLDS[w.hold]||HOLDS.long,cs=tmp[2].copy(wp.spine_03).add(tmp[3].copy(this.model.shoulders).applyQuaternion(chest));
    const reload=this.reloadT>=0?Math.sin(PI*clamp(this.reloadT,0,1))**.5:0;
    const stab=this.stabT>=0?curve(STAB.off,this.stabT):0,knife=Math.max(stab,this.bladeK);
    const free=Math.max(this.healK,this.throwT<0?0:curve(TOSS.off,this.throwT),knife); // the left hand is off the gun
    this.holdKnife(knife>.3&&this.throwT<0&&this.healK<.3);
    const g=this.gunAt,gq=this.gunQ,sp=this.sprintK*(1-free),low=Math.max(1-this.aimK,free*.9)*(1-sp);
    /* working the action: a pump goes back and forward, a bolt up, back, forward and down */
    const cy=this.cycleT,part=cy>=0&&w.cycle.part,pump=part==='pump'?smooth((cy-.12)/.26)*(1-smooth((cy-.48)/.28)):0;
    let bolt=0,lift=0,onBolt=0;
    const work=t=>{onBolt=smooth(t/.14)*(1-smooth((t-.86)/.14));lift=smooth((t-.14)/.10)*(1-smooth((t-.74)/.10));bolt=smooth((t-.24)/.14)*(1-smooth((t-.56)/.16));};
    if(part==='bolt')work(cy);else if(w&&w.cycle&&w.cycle.part==='bolt'&&this.reloadT>.62)work((clamp(this.reloadT,0,1)-.62)/.36);
    turn(up,0,-.06,gq);g.set(...h.up).applyQuaternion(gq);
    if(sp+low>.001){
      turn(-.62+stride*.10,.95+stride*.12,.35,tq[2]);gq.slerp(tq[2],sp);g.lerp(tmp[4].set(.055+stride*.035,-.20+Math.cos(2*mid)*.018*go,-.27),sp);
      turn(-.62,.32,.12,tq[2]);gq.slerp(tq[2],low/(sp+low||1)*(1-sp)*low+0);g.lerp(tmp[4].set(.09,-.15,-.30),low);
    }
    if(this.swapT>0){const q=this.swapT>TAKEN?smooth((SWAP-this.swapT)/(SWAP-TAKEN)):smooth(this.swapT/TAKEN);gq.multiply(turn(-.95*q,.25*q,.25*q,tq[2]));g.y-=.24*q;g.z+=.08*q;}
    gq.multiply(turn(pump*.05+onBolt*.03,0,-.10*onBolt,tq[2]));g.z+=pump*.018+bolt*.012;
    if(reload){gq.multiply(turn(.16*reload,.10*reload,-.30*reload,tq[2]));g.y-=.035*reload;}
    gq.multiply(turn(this.kick*.32-hurt*.6,hurt*this.hurtTurn*.35,0,tq[2]));tmp[4].set(0,0,this.kick*.16).applyQuaternion(gq);g.add(tmp[4]);
    /* It rides on the chest, but stays level in the hands. */
    g.applyQuaternion(tq[3].copy(chest).slerp(tq[4].identity(),.72));g.add(cs);
    g.y+=go*Math.sin(2*mid)*.006;g.x+=go*Math.sin(mid)*.008;
    /* The butt stays in the shoulder, so the gun turns about it whatever the chest and the aim do. */
    const seat=stock?(1-sp)*(1-smooth(this.swapT>TAKEN?(SWAP-this.swapT)/(SWAP-TAKEN):this.swapT/TAKEN)):0;
    if(seat>0){tmp[4].set(...POCKET).applyQuaternion(chest).add(cs);g.lerp(tmp[4].sub(tmp[3].set(0,w.butt[0],w.butt[1]-this.kick*.05).applyQuaternion(gq)),seat);}

    /* arms: shoulders, then hands on the weapon */
    let magMoves=false,magSeen=true;chestAt.copy(cs);
    for(const sd of 'rl'){
      const sgn=sd==='l'?-1:1,cl=tmp[2].set(sgn,sd==='l'?-.12:-.14+.16*tuck,sd==='l'?-.42+.2*sp-.10*tuck:-.16);this.follow('clavicle_'+sd);
      const d=tq[2].setFromUnitVectors(tmp[3].copy(R.dir('clavicle_'+sd,'upperarm_'+sd)),cl.normalize());this.set('clavicle_'+sd,d.premultiply(chest));
      this.follow('upperarm_'+sd);
      const hand=sd==='r'?h.right:h.left,grip=tmp[4].set(...hand),fd=tmp[2],kd=tmp[3];
      if(sd==='l')grip.z+=pump*.088;
      if(sd==='r'){grip.x+=.030;grip.y-=.008;grip.z+=.072;fd.set(-.12,-.20,-1);kd.set(0,1,-.20);
        if(onBolt){grip.lerp(tmp[5].set(.085+lift*.005,-.005+lift*.050,.10+bolt*.090),onBolt);fd.lerp(tmp[5].set(-.55,.10,-1),onBolt);kd.lerp(tmp[5].set(-.55,1,-.1),onBolt);}}
      else if(w&&w.hold==='pistol'){grip.x-=.035;grip.y-=.03;grip.z+=.065;fd.set(.35,-.05,-1);kd.set(-.35,1,-.1);}
      else{grip.x-=.052;grip.y-=.050;grip.z+=.085;fd.set(.34,.16,-1);kd.set(-.34,1,.25);}
      grip.applyQuaternion(gq).add(g);
      if(sd==='l'&&reload){ // to the magazine, down to the pouches, and back
        const t=clamp(this.reloadT,0,1),tube=w&&w.parts&&w.cycle&&w.cycle.part==='pump'; // shells go in one by one
        const mag=tmp[5].set(-.03,tube?-.10:-.17,tube?-.05:.01).applyQuaternion(gq).add(g),pouch=tmp[8].set(-.13,-.32,-.20).applyQuaternion(chest).add(wp.spine_03);
        const a=smooth(t/.16)*(1-smooth((t-.80)/.16)),b=tube?(t<.84?.5-.5*Math.cos(2*PI*clamp((t-.08)/.76,0,1)*3):0):smooth((t-.24)/.16)*(1-smooth((t-.50)/.18));
        magOut.copy(pouch).sub(mag).multiplyScalar(b).applyQuaternion(tq[3].copy(gq).invert());magMoves=!tube&&t>.20&&t<.70;magSeen=t<.40||t>.46;
        grip.lerp(mag.lerp(pouch,b),a);
        fd.lerp(tmp[9].set(.45,.55,-.6),a);kd.lerp(tmp[9].set(-.5,.1,-1),a*.8);
      }
      fd.applyQuaternion(gq);kd.applyQuaternion(gq);
      if(sd==='l'&&free>.001){ // a throw overarm, or a dressing on the other arm
        const to=tmp[5],f2=tmp[8],k2=tmp[9];
        if(this.throwT>=0){to.set(curve(TOSS.x,this.throwT),curve(TOSS.y,this.throwT),curve(TOSS.z,this.throwT));f2.set(.1,1,-.35);k2.set(-.4,.35,1);}
        else if(knife>this.healK){
          to.set(...GUARD);if(this.stabT>=0){const t=this.stabT;to.lerp(tmp[7].set(curve(STAB.x,t),curve(STAB.y,t),curve(STAB.z,t)),this.bladeK>.5?stab:1);}
          f2.set(.28,-.55,-.80);k2.set(.10,.45,-.85);}
        else{to.set(.045+Math.sin(this.healT*5.2)*.035,-.13+Math.cos(this.healT*5.2)*.03,-.30);f2.set(1,.15,-.35);k2.set(-.2,.6,.8);}
        tq[3].copy(chest).slerp(tq[4].identity(),this.throwT>=0?.2:.5);
        grip.lerp(to.applyQuaternion(tq[3]).add(chestAt),free);fd.normalize().lerp(f2.applyQuaternion(tq[3]),free);kd.normalize().lerp(k2.applyQuaternion(tq[3]),free);
      }
      const pole=tmp[5].set(sd==='r'?lerp(.75,.95,k)-.1*sp:-.60,-1,sd==='r'?.35:.05);pole.applyQuaternion(tq[3].copy(chest).slerp(tq[4].identity(),.5));
      const hq=tq[5].setFromRotationMatrix(frame(fd,kd,tm)).multiply(R.hand[sd]);
      const restPole=R.pole||(R.pole={}),rp=restPole[sd]||(restPole[sd]=(()=>{const a=R.at('upperarm_'+sd),u=R.dir('upperarm_'+sd,'hand_'+sd),e=R.at('lowerarm_'+sd).clone().sub(a);return e.addScaledVector(u,-u.dot(e)).normalize();})());
      this.reach('upperarm_'+sd,'lowerarm_'+sd,'hand_'+sd,grip,pole,rp);
      this.set('hand_'+sd,hq);
      if(sd==='l'&&this.fist){ // along the knuckles and a little forwards, as a fist holds it
        frame(fd,kd,tm);const f=fa,t=fb,palm=fc,at=this.knife.position.copy(wp.hand_l).addScaledVector(f,.082).addScaledVector(palm,.030).addScaledVector(t,-.004);
        const z=tmp[2].copy(t).multiplyScalar(-.82).addScaledVector(f,-.57),y=tmp[3].copy(t).multiplyScalar(.57).addScaledVector(f,-.82),x=tmp[5].crossVectors(y,z);
        this.knife.quaternion.setFromRotationMatrix(tm2.makeBasis(x,y,z));}
      this.twist(sd);
    }
    if(w&&w.parts){
      const moving=magMoves||pump>.001||lift>.001||bolt>.001;w.parts.show(moving&&this.lod<2);
      if(moving){w.parts.move('mag',magMoves?magOut:magOut.set(0,0,0),0,!magMoves||magSeen);w.parts.move('pump',tmp[2].set(0,0,pump*.088));w.parts.move('bolt',tmp[2].set(0,0,Math.max(bolt*.092,pump*.07)),lift*1.05);}
    }
    this.write(true);
  }
  /** Spread the wrist's turn along the forearm, as the two bones there do. */
  twist(sd){
    const R=this.rest.bones,L='lowerarm_'+sd,H='hand_'+sd,t='lowerarm_twist_'+sd;
    const carried=tq[6].copy(this.wq[L]).multiply(R[L].qi),want=tq[4].copy(this.wq[H]).multiply(R[H].qi).multiply(tq[3].copy(carried).invert());
    const d=tmp[2].subVectors(this.wp[H],this.wp[L]).normalize();
    const a=wrap(2*Math.atan2(want.x*d.x+want.y*d.y+want.z*d.z,want.w));
    this.set(t,tq[3].setFromAxisAngle(d,clamp(a,-2.2,2.2)*.8).multiply(carried));
  }
  /** Model-space turns to the bones' own. */
  write(){
    const B=this.rest.bones,q=tq[0];
    for(const n of this.model.driven){const b=B[n],o=this.bones[n];
      if(b.parent&&b.parent!=='Root')o.quaternion.copy(q.copy(this.wq[b.parent]).invert().multiply(this.wq[n]));
      else{const r=B.Root;q.copy(r.qi);o.quaternion.copy(q).multiply(this.wq[n]);o.position.copy(this.wp[n]).sub(r.pos).applyQuaternion(r.qi);}
    }
    if(this.weapon&&!this.dead){this.weapon.object.position.copy(this.gunAt);this.weapon.object.quaternion.copy(this.gunQ);}
  }

  /* ---- falling -------------------------------------------------------- */
  /** blow: what struck him down, from IronholdFalls.blow(). Without one his legs just give way. */
  die(blow=null){
    if(this.dead)return;this.dead=true;
    if(this.wanted&&this.wanted!==this.weapon){this.equip(this.wanted);this.wanted.object.position.copy(this.gunAt);}this.holdKnife(false);this.weapon?.parts?.show(false);
    const p={},w=this.wp,cp=n=>w[n].clone(),mid=this.model.headCentre.clone().applyQuaternion(tq[0].copy(this.wq.head).multiply(this.rest.bones.head.qi)).add(w.head);
    const add=(k,at,r,m)=>{p[k]={at,was:at.clone(),ok:at.clone(),r,m:1/m};};
    add('hl',cp('thigh_l'),.12,6);add('hr',cp('thigh_r'),.12,6);add('sl',cp('upperarm_l'),.09,5);add('sr',cp('upperarm_r'),.09,5);add('hd',mid,.115,3);
    for(const s of 'lr'){add('k'+s,cp('calf_'+s),.06,2.5);add('a'+s,cp('foot_'+s),.075,1.5);add('e'+s,cp('lowerarm_'+s),.05,1.3);add('w'+s,cp('hand_'+s),.04,.9);}
    const R=this.rest,j=[],link=(a,b,l,k=1,min=false)=>j.push({a:p[a],b:p[b],l:l??p[a].at.distanceTo(p[b].at),k,min});
    const L=(a,b)=>R.len(a,b);
    link('hl','hr',L('thigh_l','thigh_r'));link('sl','sr',L('upperarm_l','upperarm_r')*.97);
    const side=Math.hypot(L('thigh_l','upperarm_l')),cross=L('thigh_l','upperarm_r');
    link('hl','sl',side,.6);link('hr','sr',side,.6);link('hl','sr',cross,.45);link('hr','sl',cross,.45);
    const neck=R.at('head').clone().add(this.model.headCentre).distanceTo(R.at('upperarm_l'));
    link('hd','sl',neck,.9);link('hd','sr',neck,.9);link('hd','hl',.62,.8,true);link('hd','hr',.62,.8,true);
    for(const s of 'lr'){link('h'+s,'k'+s,L('thigh_'+s,'calf_'+s));link('k'+s,'a'+s,L('calf_'+s,'foot_'+s));link('s'+s,'e'+s,L('upperarm_'+s,'lowerarm_'+s));link('e'+s,'w'+s,L('lowerarm_'+s,'hand_'+s));
      link('h'+s,'a'+s,.42,.5,true);link('s'+s,'k'+s,.84,.35,true);j.push({a:p['s'+s],b:p['a'+s],l:1.16,k:.05,min:true,late:true});link('s'+s,'w'+s,.26,.5,true);}
    link('kl','kr',.16,.6,true);link('al','ar',.14,.6,true);link('el','hl',.17,.5,true);link('er','hr',.17,.5,true);
    /* into model space, like everything else here */
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),into=(x,z)=>[c*x-s*z,s*x+c*z];
    const [vx,vz]=into(this.vel.x,this.vel.z),dt=FALL_STEP,carry=blow?.drop?.4:1; // one whose legs go at once doesn't run on
    for(const n in p){const o=p[n],foot=n[0]==='a'?.15:n[0]==='k'?.6:1;
      o.was.x-=vx*foot*carry*dt;o.was.z-=vz*foot*carry*dt;o.was.y-=(foot<1?0:Math.max(this.vy,0)*.8)*dt;
    }
    this.rag={p,j,t:0,acc:0,still:0,floorAt:0,floor:0,limp:.35,up:Math.max(this.vy,0),struck:false};
    if(this.weapon){const o=this.weapon.object;this.drop={v:new V(vx*.6+(Math.random()-.5),1.1,vz*.6-.4),w:new V((Math.random()-.5)*5,(Math.random()-.5)*5,(Math.random()-.5)*6),rest:false};o.position.copy(this.gunAt);o.quaternion.copy(this.gunQ);}
    if(blow)this.strike(blow);
    else{p.kl.was.z+=1.5*dt;p.kr.was.z+=1.1*dt;} /* the knees give first */
  }
  /** The blow itself, which may be known just after he began to fall. Only the first one counts. */
  strike({x,z,speed,lift=0,part='chest',drop=false}){
    const g=this.rag;if(!g||g.struck)return;g.struck=true;g.still=0;
    g.up+=lift;
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),px=c*x-s*z,pz=s*x+c*z,{p}=g,dt=FALL_STEP;
    const give=(n,vx,vy,vz)=>{const w=p[n].was;w.x-=vx*dt;w.y-=vy*dt;w.z-=vz*dt;};
    if(drop){ // straight down: the knees fold and nothing holds him up
      g.limp=.04;give('hd',px*speed*1.6,-.6,pz*speed*1.6);const tip=Math.random()*.7-.35;
      for(const n of ['sl','sr'])give(n,px*speed*.75-pz*tip,-1.6,pz*speed*.75+px*tip);
      for(const n of ['hl','hr'])give(n,-px*.35,-2.2,-pz*.35);
      give('kl',-.25,0,-2.6);give('kr',.25,0,-2.1);
      if(this.drop)this.drop.v.y=.2;
      return;
    }
    /* A light hit turns the part it lands on. A heavy one takes the whole body with it. */
    const whole=clamp((speed-1.2)/2.6,0,1),at=STRUCK[part]||STRUCK.chest,turn=(Math.random()<.5?-1:1)*lerp(.55,.28,whole)*(part==='arms'?1.7:1);
    for(const n in p){const o=n[0]==='h'&&n!=='hd'?'h':n==='hd'?'d':n[0],k=lerp(at[o],WHOLE[o],whole),t=(n==='sl'||n==='el'?1:n==='sr'||n==='er'?-1:0)*turn;
      give(n,px*speed*(k+t),lift*(o==='k'||o==='a'?.8:1),pz*speed*(k+t));}
    if(lift<1&&part!=='legs'){give('kl',0,0,-1.5);give('kr',0,0,-1.1);}
    if(this.drop){const v=this.drop.v;v.x+=px*speed*.55;v.z+=pz*speed*.55;v.y+=lift*.5;this.drop.w.multiplyScalar(1+whole);}
  }
  updateRagdoll(dt){
    const g=this.rag;if(!g)return;
    if(g.still>.5){return;}
    g.acc=Math.min(g.acc+dt,.1);
    while(g.acc>=FALL_STEP){g.acc-=FALL_STEP;this.fall(FALL_STEP);}
    this.poseRagdoll();this.dropWeapon(dt);
  }
  fall(h){
    const g=this.rag,{p,j}=g;g.t+=h;
    if(this.ground&&(g.floorAt-=h)<=0){g.floorAt=.1;const m=tmp[0].copy(p.hl.at).add(p.sr.at).multiplyScalar(.5);this.toWorld(m);
      const y=this.ground(m.x,m.z,this.pos.y+m.y+.3);if(y!==null&&y!==undefined)g.floor=clamp(y-this.pos.y,-20,1);}
    /* The joints push back when he lands folded up, and would throw him to his feet again. Nothing rises faster than he was thrown. */
    const rise=Math.max(.35,g.up+.5-9.81*g.t)*h;let fastest=0;const drag=g.t>1.6?.965:.9965,limp=clamp(g.t/g.limp,0,1);
    for(const n in p){const o=p[n],vx=(o.at.x-o.was.x)*drag,vy=Math.min((o.at.y-o.was.y)*drag,rise),vz=(o.at.z-o.was.z)*drag;
      o.was.copy(o.at);o.at.x+=vx;o.at.y+=vy-9.81*h*h*(n[0]==='h'||n[0]==='s'?lerp(.75,1,limp):1);o.at.z+=vz;fastest=Math.max(fastest,Math.abs(vx)+Math.abs(vy)+Math.abs(vz));}
    const d=tmp[1],f=tmp[2],r=tmp[3],u=tmp[4];
    for(let i=0;i<7;i++){
      for(const {a,b,l,k,min,late} of j){if(late&&g.t<.45)continue;d.subVectors(b.at,a.at);const n=d.length()||1e-4;if(min&&n>=l)continue;
        const e=(n-l)/n*k/(a.m+b.m);a.at.addScaledVector(d,e*a.m);b.at.addScaledVector(d,-e*b.m);
        if(late){a.was.addScaledVector(d,e*a.m);b.was.addScaledVector(d,-e*b.m);}} // he unfolds, but doesn't spring
      /* knees fold forwards and elbows back */
      r.subVectors(p.hr.at,p.hl.at);u.copy(p.sl.at).add(p.sr.at).sub(p.hl.at).sub(p.hr.at);f.crossVectors(u,r).normalize(); // forwards
      for(const s of 'lr'){this.hinge(p['h'+s],p['k'+s],p['a'+s],f,-.015,1);this.hinge(p['s'+s],p['e'+s],p['w'+s],f,-.015,-1);}
      for(const n in p){const o=p[n],y=g.floor+o.r;if(o.at.y<y){const deep=y-o.at.y;o.at.y=y;const grip=n[0]==='a'&&g.t<.5?.9:.35;
        o.was.x+=(o.at.x-o.was.x)*Math.min(1,grip*(.4+deep*30));o.was.z+=(o.at.z-o.was.z)*Math.min(1,grip*(.4+deep*30));if(o.was.y<y)o.was.y=lerp(o.was.y,y,.8);}}
    }
    if(this.blocked)for(const n of ['hd','sl','sr','hl','hr','kl','kr','al','ar']){const o=p[n],v=this.toWorld(tmp[1].copy(o.at)),y=this.pos.y+o.at.y;
      if(this.blocked(v.x,v.z,y-.05,y+.05,o.r)){o.at.x=o.was.x=o.ok.x;o.at.z=o.was.z=o.ok.z;}else o.ok.copy(o.at);}
    g.still=g.t>1.2&&fastest<.0011||g.t>4?g.still+h:0;
  }
  hinge(a,b,c,f,give,sign){
    const m=tmp[5].copy(a.at).add(c.at).multiplyScalar(.5),e=tmp[6].subVectors(b.at,m),x=e.dot(f)*sign;
    if(x<give){const push=(give-x)*.35*sign;b.at.addScaledVector(f,push);a.at.addScaledVector(f,-push*.3);c.at.addScaledVector(f,-push*.3);}
  }
  poseRagdoll(){
    const {p}=this.rag,wp=this.wp,R=this.rest,rx=tmp[0],up=tmp[1];
    const f=this.model.torso||(this.model.torso=(()=>{const A=R.at.bind(R),u=A('upperarm_l').clone().add(A('upperarm_r')).sub(A('thigh_l')).sub(A('thigh_r'));return new Q().setFromRotationMatrix(frame(X,u)).invert();})());
    up.copy(p.sl.at).add(p.sr.at).sub(p.hl.at).sub(p.hr.at);
    const pelvis=new Q().setFromRotationMatrix(frame(rx.subVectors(p.hr.at,p.hl.at),up,tm)).multiply(f);
    const chest=new Q().setFromRotationMatrix(frame(rx.subVectors(p.sr.at,p.sl.at),up,tm)).multiply(f);
    /* hips: midway between the leg joints */
    const m=tmp[2].copy(R.at('thigh_l')).add(R.at('thigh_r')).multiplyScalar(.5).sub(R.at('pelvis')).applyQuaternion(pelvis);
    wp.pelvis.copy(p.hl.at).add(p.hr.at).multiplyScalar(.5).sub(m);this.set('pelvis',pelvis);
    const at=(n,q)=>{this.follow(n);this.set(n,q);};
    at('spine_01',tq[0].copy(pelvis).slerp(chest,.35));at('spine_02',tq[0].copy(pelvis).slerp(chest,.7));at('spine_03',chest);
    this.follow('neck_01');
    const hd=tmp[3].subVectors(p.hd.at,wp.neck_01).normalize(),nk=tmp[4].copy(R.at('head')).add(this.model.headCentre).sub(R.at('neck_01')).normalize().applyQuaternion(chest);
    const bend=tq[1].setFromUnitVectors(nk,hd),head=tq[2].copy(bend).multiply(chest);
    at('neck_01',tq[3].copy(chest).slerp(head,.6));at('head',head);
    for(const s of 'lr'){
      at('thigh_'+s,pelvis);const fwd=tmp[5].set(0,0,-1).applyQuaternion(pelvis);
      const pole=(b,a,c,def)=>{const u=tmp[10].subVectors(c,a).normalize(),e=new V().subVectors(b,a);e.addScaledVector(u,-u.dot(e));if(e.length()<.03)e.addScaledVector(def,.05);return e.normalize();};
      this.reach('thigh_'+s,'calf_'+s,'foot_'+s,p['a'+s].at,pole(p['k'+s].at,p['h'+s].at,p['a'+s].at,fwd),new V(0,0,-1));
      const calf=tq[4].copy(this.wq['calf_'+s]).multiply(R.bones['calf_'+s].qi),floppy=tq[5].copy(calf).multiply(turn(-.55,0,0,tq[3]));
      this.set('foot_'+s,floppy);this.follow('ball_'+s);this.set('ball_'+s,floppy);
      this.follow('clavicle_'+s);const cd=tmp[2].copy(R.dir('clavicle_'+s,'upperarm_'+s)).applyQuaternion(chest),cw=tmp[3].subVectors(p['s'+s].at,wp['clavicle_'+s]).normalize();
      this.set('clavicle_'+s,tq[3].setFromUnitVectors(cd,cw).multiply(chest));this.follow('upperarm_'+s);
      this.reach('upperarm_'+s,'lowerarm_'+s,'hand_'+s,p['w'+s].at,pole(p['e'+s].at,p['s'+s].at,p['w'+s].at,tmp[4].copy(fwd).negate()),R.pole[s]);
      const fore=tq[4].copy(this.wq['lowerarm_'+s]).multiply(R.bones['lowerarm_'+s].qi);this.set('hand_'+s,fore);this.set('lowerarm_twist_'+s,fore);
    }
    this.write();
  }
  dropWeapon(dt){
    const d=this.drop;if(!d||!this.weapon||d.rest)return;const o=this.weapon.object,flat=.045+this.rag.floor;
    d.v.y-=9.81*dt;const was=tmp[2].copy(o.position);o.position.addScaledVector(d.v,dt);
    if(this.blocked){const v=this.toWorld(tmp[1].copy(o.position)),y=this.pos.y+o.position.y;
      if(this.blocked(v.x,v.z,y-.03,y+.03,.1)){o.position.x=was.x;o.position.z=was.z;d.v.x*=-.2;d.v.z*=-.2;}}
    const a=d.w.length();if(a>1e-3)o.quaternion.premultiply(tq[0].setFromAxisAngle(tmp[0].copy(d.w).multiplyScalar(1/a),a*dt));
    if(o.position.y<flat){o.position.y=flat;d.v.y*=-.25;d.v.x*=.6;d.v.z*=.6;
      /* it settles on its side */
      const side=tmp[0].set(1,0,0).applyQuaternion(o.quaternion),to=tmp[1].set(0,side.y<0?-1:1,0);
      o.quaternion.premultiply(tq[0].setFromUnitVectors(side,to).slerp(tq[1].identity(),1-Math.min(1,dt*14)));d.w.multiplyScalar(.6);
      if(this.rag.t>2)d.rest=true;}
  }
}
const foot=sd=>({sd,at:new V(),from:new V(),yaw:0,fromYaw:0,planted:true,lift:0,heel:0,u:0,u0:0,p:0});

/** A copy of the model with its own bones; shapes and materials are shared. */
const SHADE=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false,skinning:true});
function cloneBody(scene,out){
  const copy=scene.clone(true),bones={};copy.traverse(o=>{if(o.isBone)bones[o.name]=o;});
  let src=null;scene.traverse(o=>{if(o.isSkinnedMesh&&!src)src=o.skeleton;});
  out.skeleton=new THREE.Skeleton(src.bones.map(b=>bones[b.name]),src.boneInverses);out.bones=bones;
  copy.traverse(o=>{if(!o.isSkinnedMesh)return;o.bind(out.skeleton,o.bindMatrix);o.receiveShadow=true;
    const l=+(/LOD(\d)/.exec(o.name)||[0,0])[1];(out.lods[l]=out.lods[l]||[]).push(o);o.castShadow=l>0;});
  /* up close the next lighter body casts the shadow, unseen itself */
  out.shade=(out.lods[1]||[]).map(o=>{const c=o.clone();c.name='shade';c.material=SHADE;c.castShadow=true;c.receiveShadow=false;c.renderOrder=1e3;c.bind(out.skeleton,o.bindMatrix);o.parent.add(c);return c;});
  if(!out.shade.length)out.lods[0].forEach(o=>{o.castShadow=true;});
  return copy;
}
/** Team colours: a band round the helmet and one round each upper arm, painted by
    the uniform's own shader. No extra draws, and they fit every pose and level of detail.
    colour: a hex number. Soldiers of one model and team share a material. */
function wearTeam(soldier,colour){
  const {rest,teams}=soldier.model;
  for(const l of soldier.lods)for(const o of l){
    const key=o.material.uuid+colour;
    o.material=teams[key]||(teams[key]=teamMaterial(o.material,colour,rest));
  }
}
const teamShader=sh=>{
  sh.vertexShader='varying vec3 vRest;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n  vRest=position;');
  sh.fragmentShader='varying vec3 vRest;\nuniform vec3 teamColour,armTop[2],armBottom[2];\nuniform vec2 helmetBand;\n'+sh.fragmentShader
    .replace('#include <map_fragment>',`#include <map_fragment>
  float team=step(helmetBand.x,vRest.y)*step(vRest.y,helmetBand.y);
  for(int i=0;i<2;i++){
    vec3 arm=armBottom[i]-armTop[i],off=vRest-armTop[i];
    float along=dot(off,arm)/dot(arm,arm);
    team=max(team,step(.40,along)*step(along,.78)*step(length(off-arm*along),.13));
  }
  /* the cloth's own light and dark stays, so it looks worn and not pasted on */
  diffuseColor.rgb=mix(diffuseColor.rgb,teamColour*(.65+.8*dot(diffuseColor.rgb,vec3(.3333))),team);`)
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n  totalEmissiveRadiance+=teamColour*(.30*team);'); // still seen in shadow
};
function teamMaterial(from,colour,rest){
  const m=from.clone(),at=n=>({value:['l','r'].map(s=>rest.at(n+'_'+s))}),head=rest.at('head').y;
  const uniforms={teamColour:{value:new THREE.Color(colour).convertSRGBToLinear()},armTop:at('upperarm'),armBottom:at('lowerarm'),
    helmetBand:{value:new THREE.Vector2(head+.115,head+.150)}};
  m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,uniforms);teamShader(sh);};
  m.customProgramCacheKey=()=>'soldier-team';
  return m;
}
/** Prepares a loaded GLB for any number of soldiers. */
function prepare(gltf){
  const scene=gltf.scene,rest=measure(scene),driven=[];
  for(const n of CHAIN)driven.push(n);for(const n of LIMBS)for(const s of 'lr')driven.push(n+'_'+s);
  scene.traverse(o=>{if(!o.isSkinnedMesh)return;o.geometry.boundingSphere=new THREE.Sphere(new V(0,.8,0),2);});
  const sh=rest.at('upperarm_l').clone().add(rest.at('upperarm_r')).multiplyScalar(.5).sub(rest.at('spine_03'));
  return {scene,rest,driven,teams:{},headCentre:new V(0,.075,-.012),shoulders:sh};
}
window.IronholdSoldiers=Object.freeze({Soldier,prepare,HOLDS});
})();
