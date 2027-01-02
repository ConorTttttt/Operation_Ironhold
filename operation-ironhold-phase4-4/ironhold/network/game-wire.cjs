'use strict';
/** Ironhold gameplay wire v1: application framing independent of MoQ/WebSocket.
 * The host MUST map authenticated transport identities to roles. A role field
 * supplied by the client is never sufficient authorization.
 */
const {pack,unpack}=require('./compact-wire.cjs');
const {IDS:GUN_IDS,validPick,validKit}=require('../multiplayer/arsenal.js'),{validSkins}=require('../multiplayer/gun-skins.js');
const {validGear,MAX_ITEMS}=require('../multiplayer/items.js'),{validMask}=require('../multiplayer/breakables.js'),Drops=require('../multiplayer/drops.js'),Survival=require('../multiplayer/survival.js');
// What a mode of its own remembers about the match: small, and plain values only.
const goodPlay=p=>isObj(p)&&JSON.stringify(p).length<=600;
const goodTraits=p=>(p.pace===undefined||goodNum(p.pace,3)&&p.pace>0)&&(p.most===undefined||goodInt(p.most)&&p.most<=1000)&&(p.only===undefined||goodInt(p.only)&&p.only<=3);
const PROTOCOL=1, MAX_MESSAGE=16384;
const INPUT_FIELDS=new Set(['seq','forward','strafe','yaw','pitch','sprint','crouch','jump','reload','weapon','jumpPress','reloadPress','ads','heal','throwPress','knifePress','take','use']);
const FROM_CLIENT=new Set(['peer','leave','hello','ready','input','shot','ping','pong']);
const FROM_HOST=new Set(['peer','leave','ack','snapshot','hit-confirmed','match-end','ping','pong']);
const ID=/^[a-zA-Z0-9_-]{1,48}$/;
const goodNum=(v,lim=100000)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=lim;
const goodInt=v=>Number.isSafeInteger(v)&&v>=0;
const isObj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// A shot carries the direction the shooter fired in; the host still decides spread and hits.
const goodAim=a=>isObj(a)&&Object.keys(a).length===3&&['x','y','z'].every(k=>goodNum(a[k],1.01))&&Math.abs(Math.hypot(a.x,a.y,a.z)-1)<.01;
function validateInput(c){return isObj(c)&&Object.keys(c).length>=9&&Object.keys(c).length<=INPUT_FIELDS.size&&Object.keys(c).every(k=>INPUT_FIELDS.has(k))&&goodInt(c.seq)&&goodNum(c.forward,1)&&goodNum(c.strafe,1)&&goodNum(c.yaw,1e6)&&goodNum(c.pitch,Math.PI/2)&&['sprint','crouch','jump','reload'].every(k=>typeof c[k]==='boolean') && ['jumpPress','reloadPress','throwPress','knifePress'].every(k=>c[k]===undefined||(goodInt(c[k])&&c[k]<=c.seq+1)) && ['ads','heal','use'].every(k=>c[k]===undefined||typeof c[k]==='boolean') && (c.take===undefined||goodInt(c.take)) && (c.weapon===undefined||(Number.isInteger(c.weapon)&&c.weapon>=0&&c.weapon<=3));}
// The host tick the shooter's screen was showing. The host bounds how far it is believed.
const goodView=v=>goodNum(v,Number.MAX_SAFE_INTEGER)&&v>=0;
// Recent inputs and shots are repeated in later input packets in case one is lost.
const goodShot=(s,before)=>isObj(s)&&Object.keys(s).length===(s.view===undefined?4:5)&&(s.view===undefined||goodView(s.view))&&goodInt(s.seq)&&goodInt(s.after)&&s.after<=before&&
 GUN_IDS.includes(s.weapon)&&goodAim(s.aim);
// Players are p1, p2 and so on up to p8, with none left out.
const PLAYER=/^p[1-8]$/;
const playerIds=o=>{const ids=isObj(o)?Object.keys(o).sort():[];return ids.length>=2&&ids.length<=8&&ids.every((id,i)=>id==='p'+(i+1))?ids:null;};
// The guns a player chose, what is fitted to them and their skins, each left out when standard, and their grenade.
const goodGuns=p=>(p.guns===undefined||validPick(p.guns))&&(p.kit===undefined||validKit(p.kit,p.guns))&&(p.skins===undefined||validSkins(p.skins))&&(p.gear===undefined||validGear(p.gear))&&(p.own===undefined||Drops.validOwn(p.own,validSkins));
const goodDrop=d=>Drops.validDrop(d,n=>validSkins([n,0,0,0]));
// Several players' snapshot: every shot names its shooter, and teams cover everyone.
function goodGroup(s){
 const ids=playerIds(s.players);
 if(!ids||!ids.every(id=>isObj(s.players[id])&&goodGuns(s.players[id])&&goodTraits(s.players[id])))return false;
 if(s.teams!==undefined&&!(isObj(s.teams)&&Object.keys(s.teams).length===ids.length&&ids.every(id=>s.teams[id]===0||s.teams[id]===1)))return false;
 // Who is off the field, whose place a bot is keeping, and in the lobby who is ready and who is in touch.
 for(const list of [s.away,s.standIns,s.ready,s.here])if(list!==undefined&&!(Array.isArray(list)&&list.length<=ids.length&&list.every(id=>ids.includes(id))))return false;
 return ids.length===2||isObj(s.score)&&ids.every(id=>goodInt(s.score[id]))&&(s.shots===undefined||Array.isArray(s.shots)&&s.shots.every(x=>isObj(x)&&ids.includes(x.by)));
}
// Other players' shots, for this player's screen. See multiplayer/remote-shots.js.
const goodSeenShot=s=>isObj(s)&&goodInt(s.tick)&&goodInt(s.seq)&&GUN_IDS.includes(s.weapon)&&goodAim(s.aim)&&
 isObj(s.from)&&['x','y','z'].every(k=>goodNum(s.from[k]))&&goodNum(s.spread,.5)&&s.spread>=0&&Array.isArray(s.hits)&&s.hits.length<=32&&s.hits.every(d=>goodNum(d,1000)&&d>=0);
// Grenades in the air, blasts and smoke. See multiplayer/items.js.
const goodItem=i=>isObj(i)&&goodInt(i.id)&&validGear(i.kind)&&typeof i.off==='boolean'&&goodInt(i.at)&&['x','y','z'].every(k=>goodNum(i[k],1000));
function validateMessage(m,source){
 if(!isObj(m)||!['host','client'].includes(source)||!ID.test(m.room||'')||!['pvp','coop'].includes(m.mode)||!ID.test(m.type||''))return false;
 if(m.role!==source || !(source==='client'?FROM_CLIENT:FROM_HOST).has(m.type))return false;
 if(m.type==='input'&&(!validateInput(m.input)||!ID.test(m.matchId||'')))return false;
 if(m.type==='input'&&m.prev!==undefined&&!(Array.isArray(m.prev)&&m.prev.length<=3&&
   m.prev.every((c,i)=>validateInput(c)&&c.seq<(m.prev[i+1]||m.input).seq)))return false;
 if(m.type==='input'&&m.shots!==undefined&&!(Array.isArray(m.shots)&&m.shots.length<=4&&m.shots.every(s=>goodShot(s,m.input.seq))))return false;
 if(m.type==='shot'&&(m.after!==undefined&&!goodInt(m.after)))return false;
 if(m.type==='shot'&&(!goodInt(m.seq)||!ID.test(m.matchId||'')||(m.weapon!==undefined&&!GUN_IDS.includes(m.weapon))||(m.aim!==undefined&&!goodAim(m.aim))||(m.view!==undefined&&!goodView(m.view))))return false;
 // Whoever opened the lobby can take everyone back to it.
 if(m.type==='leave'&&m.lobby!==undefined&&m.lobby!==true)return false;
 if((m.type==='ping'||m.type==='pong')&&!goodInt(m.nonce))return false;
 // Who a player can hear and whom they take for the host. See multiplayer/host-handover.js.
 if(m.type==='peer'&&(!PLAYER.test(m.host||'')||!goodInt(m.epoch)||!Array.isArray(m.hears)||m.hears.length>7||!m.hears.every(id=>PLAYER.test(id))))return false;
 if(m.type==='snapshot'){
   const s=m.snapshot;
   if(!isObj(s)||!goodInt(s.tick)||!ID.test(s.matchId||'')||!['lobby','countdown','playing','finished'].includes(s.state)||!goodGroup(s)||!Array.isArray(s.ai)||s.ai.length>64)return false;
   if(s.shots!==undefined&&!(Array.isArray(s.shots)&&s.shots.length<=8&&s.shots.every(goodSeenShot)))return false;
   if(s.items!==undefined&&!(Array.isArray(s.items)&&s.items.length<=MAX_ITEMS&&s.items.every(goodItem)))return false;
   if(s.broken!==undefined&&!validMask(s.broken))return false;
   if(s.play!==undefined&&!goodPlay(s.play))return false;
   if(s.drops!==undefined&&!(Array.isArray(s.drops)&&s.drops.length<=Drops.DROP.most&&s.drops.every(goodDrop)))return false;
   if(s.survival!==undefined&&!(m.mode==='coop'&&Survival.validState(s.survival)))return false;
 }
 if((m.type==='hello'||m.type==='ready')&&!goodGuns(m))return false;
 if(m.type==='ready'&&(!ID.test(m.matchId||'')||!goodInt(m.revision)))return false;
 if(m.type==='ack'&&(!ID.test(m.matchId||'')||!goodInt(m.matchRevision)||
    (m.you!==undefined&&!PLAYER.test(m.you))||(m.readyRevision!==undefined&&!goodInt(m.readyRevision))))return false;
 if(m.type==='snapshot'&&(!goodInt(m.snapshot.matchRevision)))return false;
 if(m.type==='match-end'&&!ID.test(m.matchId||''))return false;
 if(m.type==='hit-confirmed'&&(!goodInt(m.seq)||!PLAYER.test(m.shooter)||!ID.test(m.target||'')||m.gun!==undefined&&!ID.test(m.gun)||m.broke!==undefined&&m.broke!==true||m.wall!==undefined&&m.wall!==true))return false;
 return true;
}
/** source: the role the sender must have, or null when it may be either. */
function parse(text,source,room,mode){
 if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>MAX_MESSAGE)return null;
 let msg;try{msg=unpack(JSON.parse(text));}catch{return null;}
 return isObj(msg)&&msg.room===room&&msg.mode===mode&&validateMessage(msg,source??msg.role)?msg:null;
}
function encode(msg,role,{compact=false}={}){
 if(!validateMessage(msg,role))throw Error('invalid '+role+' gameplay message');
 const str=JSON.stringify(compact?pack(msg):msg);if(Buffer.byteLength(str,'utf8')>MAX_MESSAGE)throw Error('oversized gameplay message');
 return str;
}
module.exports={PROTOCOL,MAX_MESSAGE,FROM_CLIENT,FROM_HOST,validateInput,validateMessage,parse,encode};
