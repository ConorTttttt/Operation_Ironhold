'use strict';
/** Binary form of the two messages sent many times a second: snapshots (host) and
 * inputs (joining player). The browser and the native driver are unaffected: the
 * sidecar packs a validated message into {type,room,mode,role,b:"base64"} before
 * handing it to the driver, and the other sidecar unpacks it before validating it.
 *
 * Packing never loses anything. The packed form is decoded and compared with the
 * original first, and any message it can't represent exactly goes as plain JSON.
 *
 * Two players use the first format. Three or four, and two in Survival, use the second, which adds the
 * number of players, their teams, who is away, whose place a
 * bot is keeping, and who fired each shot.
 *
 * packBytes and unpackBytes work on bytes alone, so that the page can use them too: see hub-bridge.cjs.
 */
/** Are two values of plain data the same? */
function same(a,b){
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return Object.is(a,b);
 const keys=Object.keys(a);
 return Array.isArray(a)===Array.isArray(b)&&keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
const FORMAT=19,GROUP_FORMAT=20,IDS=['p1','p2','p3','p4'],STATES=['lobby','countdown','playing','finished'],{IDS:WEAPONS}=require('../multiplayer/arsenal.js');
class Writer{
 constructor(){this.b=[];}
 byte(v){this.b.push(v&255);}
 uint(v){if(!Number.isSafeInteger(v)||v<0)throw Error('not a count');while(v>127){this.b.push(v%128|128);v=Math.floor(v/128);}this.b.push(v);}
 int(v){this.uint(v<0?-v*2-1:v*2);}
 milli(v){this.int(Math.round(v*1000)||0);}
 double(v){const x=new DataView(new ArrayBuffer(8));x.setFloat64(0,v,true);this.b.push(...new Uint8Array(x.buffer));}
 text(s){const x=new TextEncoder().encode(s);this.uint(x.length);this.b.push(...x);}
 flags(...list){this.uint(list.reduce((n,x,i)=>x?n|1<<i:n,0));}
}
class Reader{
 constructor(b){this.b=b;this.o=0;this.view=new DataView(b.buffer,b.byteOffset,b.byteLength);}
 take(n){if(this.o+n>this.b.length)throw Error('short message');const at=this.o;this.o+=n;return at;}
 byte(){return this.b[this.take(1)];}
 uint(){let v=0,scale=1;for(let i=0;i<8;i++){const x=this.byte();v+=(x&127)*scale;if(x<128){if(!Number.isSafeInteger(v))throw Error('too large');return v;}scale*=128;}throw Error('too long');}
 int(){const v=this.uint();return v%2?-(v+1)/2:v/2;}
 milli(){return this.int()/1000;}
 double(){return this.view.getFloat64(this.take(8),true);}
 text(){const n=this.uint(),at=this.take(n);return new TextDecoder().decode(this.b.subarray(at,at+n));}
 flags(n){const v=this.uint();return Array.from({length:n},(_,i)=>!!(v&1<<i));}
 end(){if(this.o!==this.b.length)throw Error('trailing bytes');}
}
const MOTION=['x','y','z','vx','vy','vz'];
const COUNTS=['jumpsLeft','lifeId','kills','deaths','weapon','mag','reserve','reloadUntil','switchUntil','respawnAt'];
const OWN=['guns','kit','skins'];
const point=(w,p)=>{for(const k of ['x','y','z'])w.milli(p[k]);};
const readPoint=r=>({x:r.milli(),y:r.milli(),z:r.milli()});
function putPlayer(w,p){
 // The joining player's own motion is sent at full precision; see net-snapshot.js.
 const exact=MOTION.some(k=>Math.round(p[k]*1000)/1000!==p[k]);
 w.flags(p.grounded,p.crouch,p.sprint,p.prevJump,p.alive,exact,p.mantleFrom,p.mantleTo,p.mantleT||p.mantleDur,p.shield,p.guns,p.kit,p.throwAt,p.healT,p.skins,p.own,p.pace!==undefined,p.most!==undefined,p.only!==undefined,p.knifeAt,p.blade);
 for(const k of MOTION)exact?w.double(p[k]):w.milli(p[k]);
 for(const k of ['yaw','pitch','height','hp','armor'])w.milli(p[k]);
 for(const k of COUNTS)w.uint(p[k]);
 w.int(p.reloadWeapon);w.int(p.wind);
 w.uint(p.inventory.length);for(const s of p.inventory){w.uint(s.mag);w.uint(s.reserve);}
 if(p.mantleT||p.mantleDur){w.milli(p.mantleT);w.milli(p.mantleDur);}
 if(p.mantleFrom)point(w,p.mantleFrom);if(p.mantleTo)point(w,p.mantleTo);
 if(p.shield){w.uint(p.shield.until);w.milli(p.shield.yaw);}
 if(p.guns)for(const n of p.guns)w.uint(n); // always four, and only when changed from the standard ones
 if(p.kit)for(const n of p.kit)w.uint(n);
 w.uint(p.gear+p.grenades*2+p.medkits*8);if(p.throwAt)w.uint(p.throwAt);if(p.healT)w.uint(p.healT);if(p.knifeAt)w.uint(p.knifeAt);
 if(p.skins)for(const n of p.skins)w.uint(n);
 if(p.pace!==undefined)w.milli(p.pace);if(p.most!==undefined)w.uint(p.most);if(p.only!==undefined)w.uint(p.only); // what a mode changed about them
 if(p.own)for(const k of OWN)for(const n of p.own[k])w.uint(n); // what they chose, while they carry a gun from the ground
}
function getPlayer(r){
 const [grounded,crouch,sprint,prevJump,alive,exact,from,to,climb,shield,guns,kit,throwing,healing,skins,own,pace,most,only,stabbing,blade]=r.flags(21),p={grounded,crouch,sprint,prevJump,alive};
 for(const k of MOTION)p[k]=exact?r.double():r.milli();
 for(const k of ['yaw','pitch','height','hp','armor'])p[k]=r.milli();
 for(const k of COUNTS)p[k]=r.uint();
 p.reloadWeapon=r.int();p.wind=r.int();
 const n=r.uint();if(n>16)throw Error('too many weapons');
 p.inventory=Array.from({length:n},()=>({mag:r.uint(),reserve:r.uint()}));
 p.mantleT=climb?r.milli():0;p.mantleDur=climb?r.milli():0;
 p.mantleFrom=from?readPoint(r):null;p.mantleTo=to?readPoint(r):null;
 if(shield)p.shield={until:r.uint(),yaw:r.milli()};
 if(guns)p.guns=Array.from({length:4},()=>r.uint());
 if(kit)p.kit=Array.from({length:4},()=>r.uint());
 const has=r.uint();p.gear=has%2;p.grenades=has>>1&3;p.medkits=has>>3;p.throwAt=throwing?r.uint():0;p.healT=healing?r.uint():0;p.knifeAt=stabbing?r.uint():0;if(blade)p.blade=true;
 if(skins)p.skins=Array.from({length:4},()=>r.uint());
 if(pace)p.pace=r.milli();if(most)p.most=r.uint();if(only)p.only=r.uint();
 if(own)p.own=Object.fromEntries(OWN.map(k=>[k,Array.from({length:4},()=>r.uint())]));
 return p;
}
const isGroup=s=>Object.keys(s.players).length>2||!!s.survival;
function putSnapshot(w,s){
 const group=isGroup(s),ids=group?IDS.slice(0,Object.keys(s.players).length):['p1','p2'];
 if(group){w.uint(ids.length);w.flags(s.teams,s.away,s.standIns);if(s.teams)w.flags(...ids.map(id=>s.teams[id]));if(s.away)w.flags(...ids.map(id=>s.away.includes(id)));if(s.standIns)w.flags(...ids.map(id=>s.standIns.includes(id)));}
 w.uint(s.tick);w.int(s.ackSeq);w.uint(s.matchRevision);w.text(s.matchId);
 w.uint(STATES.indexOf(s.state)+1);w.uint(s.remainingTicks);w.uint(s.countdownTicks);w.milli(s.time);
 w.uint(s.kills);for(const id of ids)w.uint(s.score[id]);
 w.flags(s.over,s.win,s.mode==='pvp',s.reason!==undefined,s.shots,s.overtime,s.items,s.drops,s.play,s.survival);
 if(s.reason!==undefined)w.text(s.reason);
 if(s.play)w.text(JSON.stringify(s.play)); // what a mode of its own remembers: see modes.js
 for(const id of ids)putPlayer(w,s.players[id]);
 w.uint(s.ai.length);
 for(const a of s.ai){w.flags(a.dead);point(w,a);w.milli(a.yaw);w.milli(a.hp);}
 if(s.shots){w.uint(s.shots.length);for(const x of s.shots){if(group)w.uint(IDS.indexOf(x.by));w.uint(x.tick);w.uint(x.seq);w.uint(WEAPONS.indexOf(x.weapon));
  point(w,x.from);point(w,x.aim);w.milli(x.spread);w.uint(x.hits.length);for(const d of x.hits)w.milli(d);}}
 // Within a centimetre is plenty for something thrown.
 if(s.items){w.uint(s.items.length);for(const i of s.items){w.uint(i.id*4+i.kind*2+(i.off?1:0));w.uint(i.at);for(const k of ['x','y','z'])w.int(Math.round(i[k]*100));}}
 if(s.drops){w.uint(s.drops.length);for(const d of s.drops){w.uint(d.id*2+(d.ammo?1:0));for(const k of ['gun','kit','skin','mag','reserve','until'])w.uint(d[k]);for(const k of ['x','y','z'])w.int(Math.round(d[k]*100));}}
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
 const s={...extra,tick:r.uint(),ackSeq:r.int(),matchRevision:r.uint(),matchId:r.text(),state:STATES[r.uint()-1],
  remainingTicks:r.uint(),countdownTicks:r.uint(),time:r.milli(),kills:r.uint(),score:each(()=>r.uint())};
 const [over,win,pvp,reason,shots,overtime,items,drops,play,survival]=r.flags(10);Object.assign(s,{over,win,mode:pvp?'pvp':'coop'});
 if(reason)s.reason=r.text();
 if(play)s.play=JSON.parse(r.text());
 if(overtime)s.overtime=true;
 s.players=each(()=>getPlayer(r));
 const n=r.uint();if(n>64)throw Error('too many enemies');
 s.ai=Array.from({length:n},()=>{const [dead]=r.flags(1);return {...readPoint(r),yaw:r.milli(),hp:r.milli(),dead};});
 if(shots){const n=r.uint();if(n>8)throw Error('too many shots');
  s.shots=Array.from({length:n},()=>{const x={...(group?{by:IDS[r.uint()]}:{}),tick:r.uint(),seq:r.uint(),weapon:WEAPONS[r.uint()],from:readPoint(r),aim:readPoint(r),spread:r.milli()},hits=r.uint();
   if(hits>32)throw Error('too many bullets');x.hits=Array.from({length:hits},()=>r.milli());return x;});}
 if(items){const n=r.uint();if(n>12)throw Error('too many items');
  s.items=Array.from({length:n},()=>{const v=r.uint();return {id:Math.floor(v/4),kind:v>>1&1,off:!!(v&1),at:r.uint(),x:r.int()/100,y:r.int()/100,z:r.int()/100};});}
 if(drops){const n=r.uint();if(n>8)throw Error('too many guns on the ground');
  s.drops=Array.from({length:n},()=>{const v=r.uint();return {id:Math.floor(v/2),ammo:!!(v&1),gun:r.uint(),kit:r.uint(),skin:r.uint(),mag:r.uint(),reserve:r.uint(),until:r.uint(),x:r.int()/100,y:r.int()/100,z:r.int()/100};});}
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
const headOf=({type,room,mode,role})=>({type,room,mode,role});
/** The body of a message, or null when it can't be packed exactly. */
function packBytes(msg){
 if(!packable(msg.type))return null;
 try{
  const w=new Writer();w.byte(msg.type==='snapshot'&&isGroup(msg.snapshot)?GROUP_FORMAT:FORMAT);
  if(msg.type==='snapshot')putSnapshot(w,msg.snapshot);else putInputs(w,msg);
  const bytes=Uint8Array.from(w.b);
  return same(unpackBytes(bytes,headOf(msg)),JSON.parse(JSON.stringify(msg)))?bytes:null;
 }catch{return null;}
}
/** The message with this head, or null when the body is damaged. */
function unpackBytes(bytes,head){
 try{
  const r=new Reader(bytes),format=r.byte();
  if(format!==FORMAT&&!(format===GROUP_FORMAT&&head.type==='snapshot'))return null;
  const body=head.type==='snapshot'?{snapshot:getSnapshot(r,format===GROUP_FORMAT)}:getInputs(r);
  r.end();return {...headOf(head),...body};
 }catch{return null;}
}
/** The packed message, or the same message when it can't be packed exactly. */
function pack(msg){
 const bytes=packBytes(msg);
 return bytes?{...headOf(msg),b:Buffer.from(bytes).toString('base64')}:msg;
}
/** The original message, or null when the packed form is damaged. */
function unpack(m){
 if(!m||typeof m!=='object'||typeof m.b!=='string'||!packable(m.type))return m;
 return unpackBytes(Buffer.from(m.b,'base64'),m);
}
module.exports={pack,unpack,packBytes,unpackBytes};
