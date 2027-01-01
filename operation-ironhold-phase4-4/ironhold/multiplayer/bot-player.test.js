/* The practice bot: it plays by the same rules, finds its way, and gets harder as asked. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {HostMatch}=require('./host-match.js'),{validateInput}=require('./duo-core.js'),{connect,fill,Brain,Paths,SKILLS}=require('./bot-player.js');
const {rayBox}=require('./hit-authority.js');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const WEAPONS=new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const body={radius:.36,standHeight:1.72};
/** A flat yard with walls three metres high: [minX,maxX,minZ,maxZ]. */
function yard(walls=[]){
  const boxes=walls.map(([a,b,c,d])=>({part:'cover',center:{x:(a+b)/2,y:1.5,z:(c+d)/2},half:{x:(b-a)/2,y:1.5,z:(d-c)/2}}));
  const blocked=(x,z,_a,_b,r)=>walls.some(([a,b,c,d])=>Math.hypot(x-Math.max(a,Math.min(b,x)),z-Math.max(c,Math.min(d,z)))<r);
  return {blocked,groundAt:()=>0,ceilingAt:()=>Infinity,
    worldRayDistance:(o,d,range)=>Math.min(Infinity,...boxes.map(b=>rayBox(o,d,b,range))),
    env:{ground:()=>0,move:(p,dx,dz)=>({x:blocked(p.x+dx,p.z,0,2,.36)?p.x:p.x+dx,y:p.y,z:blocked(p.x,p.z+dz,0,2,.36)?p.z:p.z+dz})}};
}
const seeded=n=>()=>{n=(n+0x6d2b79f5)|0;let t=Math.imul(n^(n>>>15),1|n);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
/** A match against the bot. The player stands where put, unless `keys` moves them. */
function practice({world=yard(),skill='regular',seed=5,me={x:0,z:12},bot={x:0,z:24}}={}){
  const sent=[];let now=0,m;
  const channel=connect({room:'r',world,body,weapons:WEAPONS,skill,random:seeded(seed)});
  m=new HostMatch({mode:'pvp',env:world.env,weapons:WEAPONS,worldRayDistance:world.worldRayDistance,send:(type,d)=>channel.postMessage({type,role:'host',...d})});
  channel.onmessage=({data})=>{sent.push(data);m.receive(data,now);};
  m.reset({matchId:'m',matchRevision:1});m.setReady();
  const run=(n,each=()=>({}))=>{for(let i=0;i<n;i++){now+=1000/60;
    m.tick({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,...each(i)});}};
  run(121);assert.equal(m.core.state,'playing');
  Object.assign(m.core.players.p1,me);Object.assign(m.core.players.p2,bot);
  return {m,core:m.core,sent,run,channel};
}
/** Ticks until the player has died `kills` times, with no respawn wait counted. */
function ticksToKill(o,kills=6){let total=0;
  for(let seed=1;seed<=kills;seed++){const p=practice({...o,seed});let n=0;
    while(p.core.players.p1.alive&&n<3600){p.run(1,()=>({strafe:Math.floor(p.core.tick/45)%2?1:-1}));n++;}total+=n;}
  return total/kills;}

test('it joins, starts the match and only sends inputs a real player could',()=>{
  const {m,core,sent,run}=practice();run(600);
  assert.equal(m.connected,true);
  const inputs=sent.filter(x=>x.type==='input'),shots=sent.filter(x=>x.type==='shot');
  assert.ok(inputs.length>500&&shots.length>0);assert.ok(inputs.every(x=>validateInput(x.input)));
  assert.ok(inputs.every((x,i)=>!i||x.input.seq===inputs[i-1].input.seq+1));
  assert.ok(sent.every(x=>x.role==='client'&&x.room==='r'));
  const used=core.players.p2;assert.ok(used.inventory.every((s,i)=>s.mag<=WEAPONS[i].magSize));
});
test('every level can win, and each is quicker to kill than the one below',()=>{
  const [easy,regular,hard]=['easy','regular','hard'].map(skill=>ticksToKill({skill}));
  assert.ok(easy<3600&&easy>regular*1.2&&regular>hard*1.2,`${easy} ${regular} ${hard}`);
});
test('it never shoots before it has had time to react',()=>{
  for(const skill of Object.keys(SKILLS)){
    const p=practice({skill});p.run(Math.floor(SKILLS[skill].react*60)-2);
    assert.ok(!p.sent.some(x=>x.type==='shot'),skill);
  }
});
test('it neither shoots through a wall nor at a player who has just appeared',()=>{
  const p=practice({world:yard([[-29,29,17,18]])});p.run(900);
  assert.ok(!p.sent.some(x=>x.type==='shot'));assert.equal(p.core.players.p1.hp,100);
  const q=practice();q.run(300,()=>{q.core.players.p1.shield={until:1e9,yaw:0};return {};});
  assert.ok(!q.sent.some(x=>x.type==='shot'));
});
test('it finds the way round a wall to a player it can hear',()=>{
  const world=yard([[-29,20,5,6]]),p=practice({world,bot:{x:-5,z:0}});
  let i=0;while(p.core.players.p1.alive&&++i<3600)p.run(1,()=>{const t=Math.floor(p.core.tick/30)%2;return {strafe:t?1:-1};});
  assert.equal(p.core.players.p1.alive,false,'found and beaten within a minute');
});
test('paths go round things, and stay out of places nobody can reach',()=>{
  const world=yard([[-29,20,5,6],[-12,-6,-12,-11],[-12,-6,-7,-6],[-12,-11,-12,-6],[-7,-6,-12,-6]]),paths=new Paths(world,body);
  const way=paths.route({x:0,y:0,z:10},{x:0,y:0,z:0});
  assert.ok(way.length>30&&way.some(n=>n.x>20)&&way.every(n=>!world.blocked(n.x,n.z,0,2,.36)));
  assert.ok(!paths.nodes.some(n=>n.x>-11&&n.x<-7&&n.z>-11&&n.z<-7),'the pen is sealed');
});
test('it reloads, and plays whichever gun the match hands it',()=>{
  const p=practice({world:yard([[-29,29,17,18]])}),b=p.core.players.p2; // nobody it can reach
  p.m.shots.hostEquip('local-p2',WEAPONS[b.weapon].id,1);b.mag=1;b.inventory[b.weapon].mag=1;p.run(420);
  assert.equal(b.mag,WEAPONS[b.weapon].magSize);
  const forced=(b.weapon+1)%4,accept=p.core.accept.bind(p.core); // as a mode that hands out guns would
  p.core.accept=(c,id)=>accept(id==='p2'?{...c,weapon:forced}:c,id);p.run(120);
  assert.equal(p.sent.filter(x=>x.type==='input').at(-1).input.weapon,forced);
});
test('the match carries on after a long pause, and a new one starts clean',()=>{
  const p=practice();p.run(60);
  p.m.service(1e6,16);assert.equal(p.m.link.waiting,true,'silent for as long as it was paused');
  const q=practice();q.run(60);q.channel.nudge();assert.equal(q.m.service(1050+121*1000/60,16),'');
  q.m.reset({matchId:'n',matchRevision:2});assert.equal(q.core===q.m.core,false);assert.equal(q.m.core.ready.p2,true);
});
test('the page and the background match both know about the bot',()=>{
  const worker=require('node:fs').readFileSync(require('node:path').join(__dirname,'host-worker.js'),'utf8');
  assert.ok(html.includes('src="multiplayer/bot-player.js"')&&worker.includes("'bot-player.js'"));
});
test('it cannot see or shoot through smoke',()=>{
  const p=practice();p.m.items.items.push({id:9,kind:1,by:'p1',off:true,at:p.core.tick-90,x:0,y:.06,z:18});
  p.core.players.p2.grenades=0;let shots=0;p.run(300,()=>{const b=p.core.players.p2;b.x=0;b.z=24;return {};});
  shots=p.sent.filter(x=>x.type==='shot').length;assert.equal(shots,0);
});
test('it heals out of sight, throws grenades after a player who got away, and the easy one does neither',()=>{
  const wall=()=>yard([[-29,29,17,18]]),hurt=skill=>{const p=practice({skill,world:wall()});p.core.players.p2.hp=30;p.run(400);return p.core.players.p2;};
  assert.deepEqual([hurt('regular').hp,hurt('regular').medkits],[90,0]);assert.deepEqual([hurt('easy').hp,hurt('easy').medkits],[30,1]);
  const thrown=skill=>{let n=0;for(let seed=1;seed<=8;seed++){const p=practice({skill,seed,world:yard([[4,9,13,14]]),me:{x:-3,z:8},bot:{x:3,z:24}});
    p.run(80,()=>{Object.assign(p.core.players.p1,{hp:100,armor:50});return {};});Object.assign(p.core.players.p1,{x:6.5,z:12});p.run(150);n+=1-p.core.players.p2.grenades;}return n;};
  assert.ok(thrown('hard')>=2,'hard threw '+thrown('hard'));assert.equal(thrown('easy'),0);
});
test('it runs from a frag at its feet',()=>{
  const p=practice({world:yard([[-29,29,17,18]]),skill:'hard'}),b=p.core.players.p2;
  p.m.items.items.push({id:9,kind:0,by:'p1',off:false,at:p.core.tick+150,born:p.core.tick,rest:true,x:.5,y:.06,z:23.5,vx:0,vy:0,vz:0});
  p.run(151);assert.ok(b.alive);assert.ok(Math.hypot(b.x-.5,b.z-23.5)>4.5,`${b.x} ${b.z}`);
});

/* In the empty places of a match of three or four. */
const ID='0f8fad5b-d9cb-469f-a165-70867728950e',still={forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false};
/** `people` besides the host are only messages that say they are there. */
function group({ids=['p1','p2','p3','p4'],bots=['p3','p4'],teams=null,world=yard(),skill='regular',at={},resume,net={onmessage:null,sent:[],close(){},postMessage(m,to){this.sent.push([m.type,to]);}}}={}){
  const channel=fill(net,{ids:bots,room:'r',mode:'pvp',skill,world,body,weapons:WEAPONS,random:seeded(3)});let now=0;
  const m=new HostMatch({mode:'pvp',ids,bots,teams,env:world.env,weapons:WEAPONS,worldRayDistance:world.worldRayDistance,send:(type,d,to)=>channel.postMessage({type,role:'host',...d},to)});
  channel.onmessage=({data,from})=>m.receive(data,now,from);
  const people=m.clients.filter(id=>!bots.includes(id)),say=type=>{for(const id of people)m.receive({type,matchId:ID,revision:1,nonce:1},now,id);};
  m.reset({matchId:ID,matchRevision:1,resume});
  if(!resume){m.setReady();say('ready');}
  const run=(n,{quiet=false,each=()=>{}}={})=>{let said='';for(let i=0;i<n;i++){now+=1000/60;if(!quiet)say('ping');said=m.service(now,16)||said;if(!m.link.waiting)m.tick(still);each();}return said;};
  if(!resume){run(125);assert.equal(m.core.state,'playing');}
  for(const id in at)Object.assign(m.core.players[id],at[id]);
  return {m,core:m.core,net,run,say};
}
test('bots fill the last places, and nothing meant for them goes out on the network',()=>{
  const g=group();g.run(600);
  assert.deepEqual([...new Set(g.net.sent.map(s=>s[1]))],['p2']);assert.ok(g.net.sent.some(s=>s[0]==='snapshot'));
  for(const id of ['p3','p4']){assert.ok(g.core.lastSeq[id]>500);assert.ok(g.m.peers[id].connected);}
  const alone=group({bots:['p2','p3','p4'],net:null});alone.run(1200);
  assert.ok(Object.values(alone.core.players).some(p=>p.deaths),'someone was shot within 20 s');
});
test('bots on a team fight the other side, and hold fire while a friend is in the way',()=>{
  const teams={p1:0,p2:0,p3:1,p4:1},g=group({teams,at:{p1:{x:0,z:0},p2:{x:4,z:0},p3:{x:0,z:12},p4:{x:3,z:12}}}),by={};
  g.run(900,{each(){for(const [id,r] of Object.entries(g.m.recentShots))if(r.at(g.core.tick).length)by[id]=1;}});
  assert.ok(by.p3&&by.p4,'both shot');assert.ok(g.core.score.p3+g.core.score.p4>0);assert.equal(g.core.score.p1+g.core.score.p2,0);
  const brain=new Brain({world:yard(),body,weapons:WEAPONS,random:seeded(1)}),eye={x:0,y:1.6,z:0},ahead={x:0,y:0,z:-1};
  const blocks=f=>brain.friendInWay(eye,ahead,10,[{alive:true,y:0,...f}]);
  assert.deepEqual([blocks({x:.2,z:-5}),blocks({x:1.5,z:-5}),blocks({x:0,z:-14}),blocks({x:0,z:5}),blocks({x:0,z:-5,alive:false})],[true,false,false,false,false]);
});
test('a bot goes for the enemy it can see, and stays with the one it is fighting',()=>{
  const world=yard([[-3,3,7,8]]),brain=new Brain({world,body,weapons:WEAPONS,random:seeded(1)}),p=(x,z)=>({x,y:0,z,alive:true});
  const me=p(0,12),foes={p1:p(0,4),p2:p(8,2)};brain.newLife({...me,hp:100,armor:50,lifeId:0});brain.yaw=Math.atan2(-8,10);
  const pick=(tick,shots=[])=>{brain.choose({me,foes,tick,shots});return brain.foeId;};
  assert.equal(pick(0),'p2','the nearer one is behind a wall');
  brain.sees=true;foes.p3=p(8,3);assert.equal(pick(20),'p2','not for one barely nearer');
  foes.p2.alive=false;assert.equal(pick(21),'p3','at once when that one is down');assert.equal(brain.sees,false);assert.equal(brain.onTarget,0);
  foes.p3=p(-20,-20);foes.p1=p(0,-20);brain.yaw=Math.PI;assert.equal(pick(60,[{by:'p3',tick:55}]),'p3','it heard that one shoot');
});
test('when the only other person drops out, the bots play on with the host',()=>{
  const g=group();assert.equal(g.run(1500,{quiet:true}),'');assert.equal(g.m.link.waiting,false);
  assert.equal(g.core.state,'playing');assert.deepEqual([...g.core.away],['p2']);
  g.m.lostPeople();assert.deepEqual(['p2','p3','p4'].map(id=>g.m.peers[id].connected),[false,true,true]);
});
test('bots neither keep a cut-off host going nor are lost when another player takes over',()=>{
  const g=group({bots:['p4']});g.run(60);const saved=JSON.parse(JSON.stringify(g.m.snapshot('p3')));
  g.run(200,{quiet:true});assert.equal(g.m.link.waiting,true,'two of three people are gone');
  g.core.players.p4.kills=3;const next=group({bots:['p4'],resume:{snapshot:saved,was:'p2'}});
  assert.equal(next.m.link.waiting,true,'waits for the people, not for the bot');next.run(120);
  assert.equal(next.core.tick>saved.tick+60,true);assert.ok(next.core.lastSeq.p4>50);assert.equal(next.core.away.has('p4'),false);
  const was=next.core.score.p4;next.run(1500);assert.ok(next.core.score.p4>was,'and it can still shoot');
});
