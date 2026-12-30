/* Binary form of the two messages sent many times a second: snapshots (host) and
 * inputs (joining player). It works on bytes alone, so the page, a background
 * worker and Node can all use it.
 *
 * Packing never loses anything. The packed form is decoded and compared with the
 * original first, and a message it can't represent exactly is not packed.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdCodec=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const FORMAT=2,STATES=['lobby','countdown','playing','finished'],WEAPONS=['rifle','shotgun','pistol','sniper'];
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
const point=(w,p)=>{for(const k of ['x','y','z'])w.milli(p[k]);};
const readPoint=r=>({x:r.milli(),y:r.milli(),z:r.milli()});
function putPlayer(w,p){
 // The joining player's own motion is sent at full precision; see net-snapshot.js.
 const exact=MOTION.some(k=>Math.round(p[k]*1000)/1000!==p[k]);
 w.flags(p.grounded,p.crouch,p.sprint,p.prevJump,p.alive,exact,p.mantleFrom,p.mantleTo,p.mantleT||p.mantleDur);
 for(const k of MOTION)exact?w.double(p[k]):w.milli(p[k]);
 for(const k of ['yaw','pitch','height','hp','armor'])w.milli(p[k]);
 for(const k of COUNTS)w.uint(p[k]);
 w.int(p.reloadWeapon);
 w.uint(p.inventory.length);for(const s of p.inventory){w.uint(s.mag);w.uint(s.reserve);}
 if(p.mantleT||p.mantleDur){w.milli(p.mantleT);w.milli(p.mantleDur);}
 if(p.mantleFrom)point(w,p.mantleFrom);if(p.mantleTo)point(w,p.mantleTo);
}
function getPlayer(r){
 const [grounded,crouch,sprint,prevJump,alive,exact,from,to,climb]=r.flags(9),p={grounded,crouch,sprint,prevJump,alive};
 for(const k of MOTION)p[k]=exact?r.double():r.milli();
 for(const k of ['yaw','pitch','height','hp','armor'])p[k]=r.milli();
 for(const k of COUNTS)p[k]=r.uint();
 p.reloadWeapon=r.int();
 const n=r.uint();if(n>16)throw Error('too many weapons');
 p.inventory=Array.from({length:n},()=>({mag:r.uint(),reserve:r.uint()}));
 p.mantleT=climb?r.milli():0;p.mantleDur=climb?r.milli():0;
 p.mantleFrom=from?readPoint(r):null;p.mantleTo=to?readPoint(r):null;
 return p;
}
function putSnapshot(w,s){
 w.uint(s.tick);w.int(s.ackSeq);w.uint(s.matchRevision);w.text(s.matchId);
 w.uint(STATES.indexOf(s.state)+1);w.uint(s.remainingTicks);w.uint(s.countdownTicks);w.milli(s.time);
 w.uint(s.kills);w.uint(s.score.p1);w.uint(s.score.p2);
 w.flags(s.over,s.win,s.mode==='pvp',s.reason!==undefined);
 if(s.reason!==undefined)w.text(s.reason);
 putPlayer(w,s.players.p1);putPlayer(w,s.players.p2);
 w.uint(s.ai.length);
 for(const a of s.ai){w.flags(a.dead);point(w,a);w.milli(a.yaw);w.milli(a.hp);}
}
function getSnapshot(r){
 const s={tick:r.uint(),ackSeq:r.int(),matchRevision:r.uint(),matchId:r.text(),state:STATES[r.uint()-1],
  remainingTicks:r.uint(),countdownTicks:r.uint(),time:r.milli(),kills:r.uint(),score:{p1:r.uint(),p2:r.uint()}};
 const [over,win,pvp,reason]=r.flags(4);Object.assign(s,{over,win,mode:pvp?'pvp':'coop'});
 if(reason)s.reason=r.text();
 s.players={p1:getPlayer(r),p2:getPlayer(r)};
 const n=r.uint();if(n>64)throw Error('too many enemies');
 s.ai=Array.from({length:n},()=>{const [dead]=r.flags(1);return {...readPoint(r),yaw:r.milli(),hp:r.milli(),dead};});
 return s;
}
// Look angles stay exact: both computers must play an input identically.
function putInput(w,c){
 w.uint(c.seq);w.flags(c.sprint,c.crouch,c.jump,c.reload,c.ads);w.milli(c.forward);w.milli(c.strafe);
 w.double(c.yaw);w.double(c.pitch);w.uint(c.jumpPress);w.uint(c.reloadPress);w.uint(c.weapon);
}
function getInput(r){
 const seq=r.uint(),[sprint,crouch,jump,reload,ads]=r.flags(5);
 return {seq,sprint,crouch,jump,reload,ads,forward:r.milli(),strafe:r.milli(),yaw:r.double(),pitch:r.double(),
  jumpPress:r.uint(),reloadPress:r.uint(),weapon:r.uint()};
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
function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
const headOf=m=>({type:m.type,room:m.room,mode:m.mode,role:m.role});
/** The packed message as a Uint8Array, or null when it can't be packed exactly. */
function pack(msg){
 if(!packable(msg.type))return null;
 try{
  const w=new Writer();w.byte(FORMAT);
  if(msg.type==='snapshot')putSnapshot(w,msg.snapshot);else putInputs(w,msg);
  const bytes=Uint8Array.from(w.b);
  return same(unpack(bytes,headOf(msg)),JSON.parse(JSON.stringify(msg)))?bytes:null;
 }catch{return null;}
}
/** The original message, or null when the bytes are damaged. head has the parts
 *  that both players already know: type, room, mode and role. */
function unpack(bytes,head){
 if(!packable(head.type))return null;
 try{
  const r=new Reader(bytes);
  if(r.byte()!==FORMAT)return null;
  const body=head.type==='snapshot'?{snapshot:getSnapshot(r)}:getInputs(r);
  r.end();return {...headOf(head),...body};
 }catch{return null;}
}
return Object.freeze({FORMAT,pack,unpack,packable,headOf});
});
