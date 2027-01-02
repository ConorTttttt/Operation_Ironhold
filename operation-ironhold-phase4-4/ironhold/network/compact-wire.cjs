'use strict';
/** Binary form of the two messages sent many times a second: snapshots (host) and
 * inputs (joining player). The browser and the native driver are unaffected: the
 * sidecar packs a validated message into {type,room,mode,role,b:"base64"} before
 * handing it to the driver, and the other sidecar unpacks it before validating it.
 *
 * Packing never loses anything. The packed form is decoded and compared with the
 * original first, and any message it can't represent exactly goes as plain JSON.
 *
 * Two players use the first format. Three to eight, and two in Survival, use the second, which adds the
 * number of players, their teams, who is away, whose place a
 * bot is keeping, and who fired each shot. With more than four, most players come in
 * brief (see multiplayer/net-snapshot.js), and times are counted from the snapshot's own.
 */
const {isDeepStrictEqual}=require('node:util'),zlib=require('node:zlib');
const FORMAT=23,GROUP_FORMAT=24,IDS=['p1','p2','p3','p4','p5','p6','p7','p8'],STATES=['lobby','countdown','playing','finished'],{IDS:WEAPONS}=require('../multiplayer/arsenal.js');
class Writer{
 constructor(){this.b=[];}
 byte(v){this.b.push(v&255);}
 uint(v){if(!Number.isSafeInteger(v)||v<0)throw Error('not a count');while(v>127){this.b.push(v%128|128);v=Math.floor(v/128);}this.b.push(v);}
 int(v){this.uint(v<0?-v*2-1:v*2);}
 milli(v){this.int(Math.round(v*1000)||0);}
 double(v){const x=Buffer.alloc(8);x.writeDoubleLE(v);this.b.push(...x);}
 text(s){const x=Buffer.from(s,'utf8');this.uint(x.length);this.b.push(...x);}
 flags(...list){this.uint(list.reduce((n,x,i)=>x?n|1<<i:n,0));}
}
class Reader{
 constructor(b){this.b=b;this.o=0;}
 take(n){if(this.o+n>this.b.length)throw Error('short message');const at=this.o;this.o+=n;return at;}
 byte(){return this.b[this.take(1)];}
 uint(){let v=0,scale=1;for(let i=0;i<8;i++){const x=this.byte();v+=(x&127)*scale;if(x<128){if(!Number.isSafeInteger(v))throw Error('too large');return v;}scale*=128;}throw Error('too long');}
 int(){const v=this.uint();return v%2?-(v+1)/2:v/2;}
 milli(){return this.int()/1000;}
 double(){return this.b.readDoubleLE(this.take(8));}
 text(){const n=this.uint(),at=this.take(n);return this.b.toString('utf8',at,at+n);}
 flags(n){const v=this.uint();return Array.from({length:n},(_,i)=>!!(v&1<<i));}
 end(){if(this.o!==this.b.length)throw Error('trailing bytes');}
}
/* What a mode remembers is small JSON, which shrinks to a third when the words most modes use are known beforehand. */
const WORDS=Buffer.from('"hunted":"p1","carry":"base":"at":[,"held":"last":[0,"boom"],"last":[1,"down"],"out":["p1","p2","p3","p4","p5","p6","p7","p8"],"do":["p1",1"bomb":[,0,-"on":0,"ph":"fight","ph":"set","ph":"rest","aim":0,"atk":1,"won":[0,0],"sites":[[-,.5],[,.5]],"r":1,{"from":120,');
function putJson(w,v){const x=zlib.deflateRawSync(JSON.stringify(v),{level:9,dictionary:WORDS});w.uint(x.length);w.b.push(...x);}
function readJson(r){const n=r.uint(),at=r.take(n);return JSON.parse(zlib.inflateRawSync(r.b.subarray(at,at+n),{dictionary:WORDS,maxOutputLength:2000}).toString('utf8'));}
/* A match's id is nearly always a UUID: 16 bytes instead of 36 letters. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function putId(w,id){if(!UUID.test(id)){w.text(id);return;}w.uint(0);w.b.push(...Buffer.from(id.replaceAll('-',''),'hex'));}
function readId(r){
 const n=r.uint();if(n){const at=r.take(n);return r.b.toString('utf8',at,at+n);}
 const at=r.take(16),h=r.b.toString('hex',at,at+16);return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
const MOTION=['x','y','z','vx','vy','vz'];
const COUNTS=['jumpsLeft','lifeId','kills','deaths','weapon','mag','reserve','reloadUntil','switchUntil','respawnAt'];
const SLOW=new Set(['jumpsLeft','mag','reserve']),TIMES=new Set(['reloadUntil','switchUntil','respawnAt']);
const OWN=['guns','kit','skins'];
const point=(w,p)=>{for(const k of ['x','y','z'])w.milli(p[k]);};
const readPoint=r=>({x:r.milli(),y:r.milli(),z:r.milli()});
/* A time in ticks is nought or close to the tick of the snapshot, so in a group only the difference goes. */
const putTime=(w,v,tick)=>{if(tick===null)w.uint(v);else if(!v)w.uint(0);else{const d=v-tick;w.uint((d<0?-d*2-1:d*2)+1);}};
const readTime=(r,tick)=>{const v=r.uint();if(tick===null||!v)return v;const d=v-1;return tick+(d%2?-(d+1)/2:d/2);};
/** tick: the snapshot's, or null in the first format. */
function putPlayer(w,p,tick=null){
 const brief=tick!==null&&p.inventory===undefined;
 // The joining player's own motion is sent at full precision; see net-snapshot.js.
 const exact=MOTION.some(k=>Math.round(p[k]*1000)/1000!==p[k]);
 w.flags(p.grounded,p.crouch,p.sprint,p.prevJump,p.alive,exact,p.mantleFrom,p.mantleTo,p.mantleT||p.mantleDur,p.shield,p.guns,p.kit,p.throwAt,p.healT,p.skins,p.own,p.pace!==undefined,p.most!==undefined,p.only!==undefined,p.knifeAt,p.blade,brief,p.slide);
 for(const k of MOTION)exact?w.double(p[k]):w.milli(p[k]);
 for(const k of ['yaw','pitch','height','hp','armor'])w.milli(p[k]);
 for(const k of COUNTS)if(TIMES.has(k))putTime(w,p[k],tick);else if(!brief||!SLOW.has(k))w.uint(p[k]);
 if(!brief){w.int(p.reloadWeapon);w.int(p.wind);
  w.uint(p.inventory.length);for(const s of p.inventory){w.uint(s.mag);w.uint(s.reserve);}}
 if(p.slide)w.int(p.slide);
 if(p.mantleT||p.mantleDur){w.milli(p.mantleT);w.milli(p.mantleDur);}
 if(p.mantleFrom)point(w,p.mantleFrom);if(p.mantleTo)point(w,p.mantleTo);
 if(p.shield){w.uint(p.shield.until);w.milli(p.shield.yaw);}
 if(p.guns)for(const n of p.guns)w.uint(n); // always four, and only when changed from the standard ones
 if(p.kit)for(const n of p.kit)w.uint(n);
 if(!brief)w.uint(p.gear+p.grenades*2+p.medkits*8);if(p.throwAt)w.uint(p.throwAt);if(p.healT)w.uint(p.healT);if(p.knifeAt)w.uint(p.knifeAt);
 if(p.skins)for(const n of p.skins)w.uint(n);
 if(p.pace!==undefined)w.milli(p.pace);if(p.most!==undefined)w.uint(p.most);if(p.only!==undefined)w.uint(p.only); // what a mode changed about them
 if(p.own)for(const k of OWN)for(const n of p.own[k])w.uint(n); // what they chose, while they carry a gun from the ground
}
function getPlayer(r,tick=null){
 const [grounded,crouch,sprint,prevJump,alive,exact,from,to,climb,shield,guns,kit,throwing,healing,skins,own,pace,most,only,stabbing,blade,brief,sliding]=r.flags(23),p={grounded,crouch,sprint,...(!brief&&{prevJump}),alive};
 for(const k of MOTION)p[k]=exact?r.double():r.milli();
 for(const k of ['yaw','pitch','height','hp','armor'])p[k]=r.milli();
 for(const k of COUNTS)if(TIMES.has(k))p[k]=readTime(r,tick);else if(!brief||!SLOW.has(k))p[k]=r.uint();
 if(!brief){p.reloadWeapon=r.int();p.wind=r.int();
  const n=r.uint();if(n>16)throw Error('too many weapons');
  p.inventory=Array.from({length:n},()=>({mag:r.uint(),reserve:r.uint()}));}
 p.slide=sliding?r.int():0;
 p.mantleT=climb?r.milli():0;p.mantleDur=climb?r.milli():0;
 p.mantleFrom=from?readPoint(r):null;p.mantleTo=to?readPoint(r):null;
 if(shield)p.shield={until:r.uint(),yaw:r.milli()};
 if(guns)p.guns=Array.from({length:4},()=>r.uint());
 if(kit)p.kit=Array.from({length:4},()=>r.uint());
 if(!brief){const has=r.uint();p.gear=has%2;p.grenades=has>>1&3;p.medkits=has>>3;}p.throwAt=throwing?r.uint():0;p.healT=healing?r.uint():0;p.knifeAt=stabbing?r.uint():0;if(blade)p.blade=true;
 if(skins)p.skins=Array.from({length:4},()=>r.uint());
 if(pace)p.pace=r.milli();if(most)p.most=r.uint();if(only)p.only=r.uint();
 if(own)p.own=Object.fromEntries(OWN.map(k=>[k,Array.from({length:4},()=>r.uint())]));
 return p;
}
const isGroup=s=>Object.keys(s.players).length>2||!!s.survival;
function putSnapshot(w,s){
 const group=isGroup(s),ids=group?IDS.slice(0,Object.keys(s.players).length):['p1','p2'];
 if(group){w.uint(ids.length);w.flags(s.teams,s.away,s.standIns);if(s.teams)w.flags(...ids.map(id=>s.teams[id]));if(s.away)w.flags(...ids.map(id=>s.away.includes(id)));if(s.standIns)w.flags(...ids.map(id=>s.standIns.includes(id)));}
 w.uint(s.tick);w.int(s.ackSeq);w.uint(s.matchRevision);group?putId(w,s.matchId):w.text(s.matchId);
 w.uint(STATES.indexOf(s.state)+1);w.uint(s.remainingTicks);w.uint(s.countdownTicks);w.milli(s.time);
 w.uint(s.kills);for(const id of ids)w.uint(s.score[id]);
 w.flags(s.over,s.win,s.mode==='pvp',s.reason!==undefined,s.shots,s.overtime,s.items,s.drops,s.play,s.survival,s.ready&&s.here,s.broken);
 if(s.ready&&s.here)for(const list of [s.ready,s.here])w.flags(...ids.map(id=>list.includes(id))); // in the lobby only
 if(s.reason!==undefined)w.text(s.reason);
 if(s.play)group?putJson(w,s.play):w.text(JSON.stringify(s.play)); // what a mode of its own remembers: see modes.js
 for(const id of ids)putPlayer(w,s.players[id],group?s.tick:null);
 w.uint(s.ai.length);
 for(const a of s.ai){w.flags(a.dead);point(w,a);w.milli(a.yaw);w.milli(a.hp);}
 if(s.shots){w.uint(s.shots.length);for(const x of s.shots){if(group)w.uint(IDS.indexOf(x.by));w.uint(x.tick);w.uint(x.seq);w.uint(WEAPONS.indexOf(x.weapon));
  point(w,x.from);point(w,x.aim);w.milli(x.spread);w.uint(x.hits.length);for(const d of x.hits)w.milli(d);}}
 // Within a centimetre is plenty for something thrown.
 if(s.items){w.uint(s.items.length);for(const i of s.items){w.uint(i.id*4+i.kind*2+(i.off?1:0));w.uint(i.at);for(const k of ['x','y','z'])w.int(Math.round(i[k]*100));}}
 if(s.drops){w.uint(s.drops.length);for(const d of s.drops){w.uint(d.id*2+(d.ammo?1:0));for(const k of ['gun','kit','skin','mag','reserve','until'])w.uint(d[k]);for(const k of ['x','y','z'])w.int(Math.round(d[k]*100));}}
 if(s.broken){const b=Buffer.from(s.broken,'hex');w.uint(b.length);w.b.push(...b);} // which panes, lamps and barrels: see breakables.js
 // Survival: the wave, what the ten soldiers carry, and their newest shots.
 if(s.survival){const v=s.survival;for(const k of ['wave','next','left'])w.uint(v[k]);for(const n of v.guns)w.uint(n);
  w.uint(v.fire.length);for(const f of v.fire){w.uint(f.by);w.uint(f.tick);for(const k of ['x','y','z'])w.int(Math.round(f[k]*100));}}
}
function getSnapshot(r,group){
 const count=group?r.uint():2;if(count<2||count>IDS.length)throw Error('wrong number of players');
 const ids=IDS.slice(0,count),each=read=>Object.fromEntries(ids.map(id=>[id,read()])),extra={};
 if(group){const [teams,away,standIns]=r.flags(3);
  if(teams){const t=r.flags(count);extra.teams=Object.fromEntries(ids.map((id,i)=>[id,+t[i]]));}
  if(away){const a=r.flags(count);extra.away=ids.filter((_,i)=>a[i]);}
  if(standIns){const b=r.flags(count);extra.standIns=ids.filter((_,i)=>b[i]);}}
 const s={...extra,tick:r.uint(),ackSeq:r.int(),matchRevision:r.uint(),matchId:group?readId(r):r.text(),state:STATES[r.uint()-1],
  remainingTicks:r.uint(),countdownTicks:r.uint(),time:r.milli(),kills:r.uint(),score:each(()=>r.uint())};
 const [over,win,pvp,reason,shots,overtime,items,drops,play,survival,lobby,broken]=r.flags(12);Object.assign(s,{over,win,mode:pvp?'pvp':'coop'});
 if(lobby)for(const k of ['ready','here']){const has=r.flags(count);s[k]=ids.filter((_,i)=>has[i]);}
 if(reason)s.reason=r.text();
 if(play)s.play=group?readJson(r):JSON.parse(r.text());
 if(overtime)s.overtime=true;
 s.players=each(()=>getPlayer(r,group?s.tick:null));
 const n=r.uint();if(n>64)throw Error('too many enemies');
 s.ai=Array.from({length:n},()=>{const [dead]=r.flags(1);return {...readPoint(r),yaw:r.milli(),hp:r.milli(),dead};});
 if(shots){const n=r.uint();if(n>8)throw Error('too many shots');
  s.shots=Array.from({length:n},()=>{const x={...(group?{by:IDS[r.uint()]}:{}),tick:r.uint(),seq:r.uint(),weapon:WEAPONS[r.uint()],from:readPoint(r),aim:readPoint(r),spread:r.milli()},hits=r.uint();
   if(hits>32)throw Error('too many bullets');x.hits=Array.from({length:hits},()=>r.milli());return x;});}
 if(items){const n=r.uint();if(n>12)throw Error('too many items');
  s.items=Array.from({length:n},()=>{const v=r.uint();return {id:Math.floor(v/4),kind:v>>1&1,off:!!(v&1),at:r.uint(),x:r.int()/100,y:r.int()/100,z:r.int()/100};});}
 if(drops){const n=r.uint();if(n>8)throw Error('too many guns on the ground');
  s.drops=Array.from({length:n},()=>{const v=r.uint();return {id:Math.floor(v/2),ammo:!!(v&1),gun:r.uint(),kit:r.uint(),skin:r.uint(),mag:r.uint(),reserve:r.uint(),until:r.uint(),x:r.int()/100,y:r.int()/100,z:r.int()/100};});}
 if(broken){const n=r.uint();if(n>32)throw Error('too much broken');const at=r.take(n);s.broken=r.b.toString('hex',at,at+n);}
 if(survival){s.survival={wave:r.uint(),next:r.uint(),left:r.uint(),guns:Array.from({length:10},()=>r.uint())};
  const n=r.uint();if(n>6)throw Error('too many shots');s.survival.fire=Array.from({length:n},()=>({by:r.uint(),tick:r.uint(),x:r.int()/100,y:r.int()/100,z:r.int()/100}));}
 return s;
}
// Look angles stay exact: both computers must play an input identically.
function putInput(w,c){
 w.uint(c.seq);w.flags(c.sprint,c.crouch,c.jump,c.reload,c.ads,c.heal,c.use);w.milli(c.forward);w.milli(c.strafe);
 w.double(c.yaw);w.double(c.pitch);w.uint(c.jumpPress);w.uint(c.reloadPress);w.uint(c.throwPress);w.uint(c.knifePress);w.uint(c.weapon);w.uint(c.take);
}
function getInput(r){
 const seq=r.uint(),[sprint,crouch,jump,reload,ads,heal,use]=r.flags(7);
 return {seq,sprint,crouch,jump,reload,ads,heal,use,forward:r.milli(),strafe:r.milli(),yaw:r.double(),pitch:r.double(),
  jumpPress:r.uint(),reloadPress:r.uint(),throwPress:r.uint(),knifePress:r.uint(),weapon:r.uint(),take:r.uint()};
}
function putInputs(w,m){
 w.text(m.matchId);putInput(w,m.input);
 w.uint(m.prev?m.prev.length+1:0);for(const c of m.prev||[])putInput(w,c);
 w.uint(m.shots?m.shots.length+1:0);
 for(const s of m.shots||[]){w.uint(s.seq);w.uint(s.after);w.uint(WEAPONS.indexOf(s.weapon));for(const k of ['x','y','z'])w.double(s.aim[k]);
  w.uint(s.view===undefined?0:Math.round(s.view*1000)+1);}
}
function getInputs(r){
 const m={matchId:r.text(),input:getInput(r)},prev=r.uint();if(prev>9)throw Error('too many inputs');
 if(prev)m.prev=Array.from({length:prev-1},()=>getInput(r));
 const shots=r.uint();if(shots>9)throw Error('too many shots');
 if(shots)m.shots=Array.from({length:shots-1},()=>{
  const s={seq:r.uint(),after:r.uint(),weapon:WEAPONS[r.uint()],aim:{x:r.double(),y:r.double(),z:r.double()}},view=r.uint();
  if(view)s.view=(view-1)/1000;return s;});
 return m;
}
const packable=t=>t==='snapshot'||t==='input';
/** The packed message, or the same message when it can't be packed exactly. */
function pack(msg){
 if(!packable(msg.type))return msg;
 try{
  const w=new Writer();w.byte(msg.type==='snapshot'&&isGroup(msg.snapshot)?GROUP_FORMAT:FORMAT);
  if(msg.type==='snapshot')putSnapshot(w,msg.snapshot);else putInputs(w,msg);
  const out={type:msg.type,room:msg.room,mode:msg.mode,role:msg.role,b:Buffer.from(w.b).toString('base64')};
  return isDeepStrictEqual(unpack(out),JSON.parse(JSON.stringify(msg)))?out:msg;
 }catch{return msg;}
}
/** The original message, or null when the packed form is damaged. */
function unpack(m){
 if(!m||typeof m!=='object'||typeof m.b!=='string'||!packable(m.type))return m;
 try{
  const r=new Reader(Buffer.from(m.b,'base64')),head={type:m.type,room:m.room,mode:m.mode,role:m.role};
  const format=r.byte();if(format!==FORMAT&&!(format===GROUP_FORMAT&&m.type==='snapshot'))return null;
  const body=m.type==='snapshot'?{snapshot:getSnapshot(r,format===GROUP_FORMAT)}:getInputs(r);
  r.end();return {...head,...body};
 }catch{return null;}
}
module.exports={pack,unpack};
