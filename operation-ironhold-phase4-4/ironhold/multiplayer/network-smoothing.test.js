/* Uneven packet timing must not show up on screen. Uses the game's own motor,
   prediction, timeline and view over a simulated link with random jitter. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DuoHost,movePlayer,config}=require('./duo-core.js');
const {RemoteTimeline,LocalView,correction,replayUnacknowledged}=require('./stability.js');
const {LAG_COMPENSATION:LAG}=require('./hit-authority.js');
const TICK=1000/60,FRAME=1000/144;
const random=seed=>()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^seed>>>15,1|seed);
  t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const spread=(v,mean)=>Math.sqrt(v.reduce((s,x)=>s+(x-mean)**2,0)/v.length)/mean;
/** A player walks in a line on the host; how even is the speed drawn elsewhere? */
function remote({jitter=0,tickMs=TICK,stallAt=Infinity,stall=0,loss=0}){
  const rnd=random(5),view=new RemoteTimeline({delayMs:LAG.interpolationMs}),packets=[],speed=[],age=[];
  for(let tick=LAG.snapshotTicks;tick<900;tick+=LAG.snapshotTicks){const at=tick*tickMs+(tick>stallAt?stall:0);
    if(rnd()>=loss)packets.push({at:at+20+rnd()*jitter,tick,x:tick/60*config.walk});}
  packets.sort((a,b)=>a.at-b.at);let last=null;const end=900*tickMs+stall-200;
  for(let now=0;now<end;now+=FRAME){
    while(packets.length&&packets[0].at<=now){const p=packets.shift();view.push({x:p.x,y:0,z:0,yaw:0},p.at,p.tick);}
    const s=view.sample(now);
    if(s&&last!==null&&now>end/2){speed.push((s.x-last)/FRAME*1000);age.push(now-s.x/config.walk*tickMs*60-(stallAt<900?stall:0));}
    last=s?s.x:null;
  }
  const mean=speed.reduce((a,b)=>a+b)/speed.length;
  return {wobble:spread(speed,mean),mean,min:Math.min(...speed),age:age.reduce((a,b)=>a+b)/age.length};
}
test('other players keep an even speed with 30 ms of packet jitter',()=>{
  const r=remote({jitter:30});assert.ok(r.wobble<.04,`wobble ${r.wobble}`);
  assert.ok(Math.abs(r.mean-config.walk)<.05);
});
test('others are drawn one buffer behind the average arrival, as hit checks assume',()=>{
  const r=remote({jitter:30});assert.ok(Math.abs(r.age-35-LAG.interpolationMs)<8,`age ${r.age}`);
});
test('a host running at two thirds speed still looks even',()=>{
  const r=remote({tickMs:25,jitter:10});assert.ok(r.wobble<.05,`wobble ${r.wobble}`);
});
test('a host stall is caught up with rather than leaving others frozen',()=>{
  const r=remote({stallAt:300,stall:400,jitter:10});
  assert.ok(r.min>config.walk*.8,`slowest ${r.min}`);assert.ok(Math.abs(r.age-25-LAG.interpolationMs)<12,`age ${r.age}`);
});
/** The joining player walks and turns; count visible jerks in their own view. */
function local({jitter,view=new LocalView()}){
  const rnd=random(9),env={move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
  const make=()=>{const h=new DuoHost({mode:'pvp',...env});h.startImmediately();return h;};
  const host=make(),me=make(),up=[],down=[];let pending=[],ack=-1,seen=-1,seq=0,hostTick=0,myTick=0,last=null,jerks=0,worst=0;
  const send=(q,at,m)=>{q.push({at,m});q.sort((a,b)=>a.at-b.at);};
  for(let now=0;now<20000;now+=FRAME){
    while((hostTick+1)*TICK<=now){hostTick++;
      while(up.length&&up[0].at<=hostTick*TICK)host.accept(up.shift().m,'p2');
      host.step();if(hostTick%LAG.snapshotTicks===0)send(down,now+20+rnd()*jitter,{tick:host.tick,p:{...host.players.p2},ack:host.lastConsumedSeq.p2});}
    while((myTick+1)*TICK+7<=now){myTick++;
      const c={seq:++seq,forward:Math.floor(seq/90)%2?-1:1,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false};
      me.accept(c,'p2');me.step();view.tick(me.players.p2);pending.push(c);if(pending.length>40)pending.shift();
      send(up,now+20+rnd()*jitter,c);}
    while(down.length&&down[0].at<=now){const {m}=down.shift();if(m.tick<=seen)continue;seen=m.tick;
      ack=Math.max(ack,m.ack);pending=pending.filter(c=>c.seq>ack);const p=me.players.p2;
      Object.assign(p,replayUnacknowledged(m.p,pending,ack,movePlayer,env,{maxReplay:12}).player);view.correct(p);}
    const at=view.sample((now-7-myTick*TICK)/TICK);
    if(at&&last&&now>1000){const step=Math.abs(at.z-last.z),over=step-config.walk*FRAME/1000;
      if(over>.03)jerks++;worst=Math.max(worst,over);}
    last=at;
  }
  return {perSecond:jerks/19,worst};
}
test('small timing corrections are eased, not jerked, with 30 ms of jitter',()=>{
  const before=local({jitter:30,view:new LocalView({easeDistance:0})}),after=local({jitter:30});
  assert.ok(before.perSecond>2,`the link must provoke jerks: ${before.perSecond}`);
  assert.ok(after.perSecond<.2,`jerks/s ${after.perSecond}, worst ${after.worst}`);
});
test('a large correction stays visible instead of being hidden by easing',()=>{
  const v=new LocalView();v.tick({x:0,y:0,z:0,lifeId:0});v.tick({x:.1,y:0,z:0,lifeId:0});
  v.correct({x:.6,y:0,z:0,lifeId:0});assert.equal(v.sample(1).x,.6);
});
test('an eased correction ends at the host position',()=>{
  const v=new LocalView(),p={x:0,y:0,z:0,lifeId:0};v.tick(p);v.tick(p);v.correct({...p,x:.2});
  assert.equal(v.sample(1).x,0);for(let i=0;i<30;i++)v.tick({...p,x:.2});
  assert.ok(Math.abs(v.sample(1).x-.2)<.001);
});
if(process.env.SHOW)console.log({r30:remote({jitter:30}),loss:remote({jitter:30,loss:.05}),slow:remote({tickMs:25,jitter:10}),stall:remote({stallAt:300,stall:400,jitter:10}),
 b:local({jitter:30,view:new LocalView({easeDistance:0})}),a:local({jitter:30}),a0:local({jitter:0}),b0:local({jitter:0,view:new LocalView({easeDistance:0})})});

/** Frames drawn with nothing new to show, and the delay, once settled. */
function settle({jitter=3,loss=0,later=jitter}){
  const rnd=random(4),view=new RemoteTimeline({delayMs:LAG.interpolationMs,adapt:{minMs:LAG.minDelayMs,maxMs:LAG.maxDelayMs}}),packets=[];
  for(let tick=0;tick<3600;tick+=LAG.snapshotTicks)if(rnd()>=loss)packets.push({at:tick*TICK+20+rnd()*(tick>1800?later:jitter),tick});
  packets.sort((a,b)=>a.at-b.at);let dry=0,n=0,worstStep=0,last=null,middle=0;
  for(let now=0;now<59000;now+=FRAME){
    while(packets.length&&packets[0].at<=now){const p=packets.shift();view.push({x:p.tick*TICK,y:0,z:0,yaw:0},p.at,p.tick);}
    const s=view.sample(now);if(now<10000){last=s?.x;continue;}
    if(now<30000)middle=view.delay;
    n++;if(now-view.delay>view.frames.at(-1).t)dry++;worstStep=Math.max(worstStep,Math.abs((s.x-last)/FRAME-1));last=s.x;}
  return {middle,delay:view.delay,dry:dry/n,worstStep};
}
test('on a good connection others are drawn 40 ms behind instead of 75',()=>{
  for(const o of [{},{loss:.01},{jitter:15,loss:.01}]){const r=settle(o);assert.ok(Math.abs(r.delay-LAG.minDelayMs)<1,`delay ${r.delay}`);assert.ok(r.dry<.001,`dry ${r.dry}`);}
});
test('a rough connection keeps a longer delay, and one that turns rough gets it back',()=>{
  const r=settle({jitter:70,loss:.02});assert.ok(r.delay>50&&r.delay<=LAG.maxDelayMs,`delay ${r.delay}`);assert.ok(r.dry<.005,`dry ${r.dry}`);
  const t=settle({jitter:3,later:70});assert.ok(t.middle<41&&t.delay>50,`${t.middle} -> ${t.delay}`);assert.ok(t.dry<.005,`dry ${t.dry}`);
});
test('enemies follow the same delay as the other player',()=>{
  const a=new RemoteTimeline({delayMs:75,adapt:{minMs:40,maxMs:110}}),b=new RemoteTimeline({delayMs:75,shared:a});
  for(let i=0;i<1200;i++){for(const v of [a,b])v.push({x:i,y:0,z:0,yaw:0},i*TICK,i);a.sample(i*TICK);b.sample(i*TICK);}
  assert.equal(b.delay,a.delay);assert.ok(a.delay<60);assert.equal(a.sample(19000).view,b.sample(19000).view);
  a.restart();assert.equal(b.delay,75);
});
