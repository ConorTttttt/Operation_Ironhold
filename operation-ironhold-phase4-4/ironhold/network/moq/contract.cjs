'use strict';
/** Game-over-MoQ v1. MOQT itself is provided by an external native driver.
 * NEVER treat a message's `role` or `sender` as authentication: the native
 * driver MUST bind identity + session admission to its QUIC/TLS peer.
 */
const {parse,encode,PROTOCOL,MAX_MESSAGE}=require('../game-wire.cjs');
const VERSION=2;
const CH={input:'inputs',snapshot:'snapshots',event:'events',control:'control',receipts:'receipts'};
const ROOM=/^[A-Za-z0-9_-]{1,48}$/;
const GAME='operation-ironhold';
const group=(type)=>type==='input'?'input':type==='snapshot'?'snapshot':
  ['shot','hit-confirmed','match-end','ready','ack','hello'].includes(type)?'event':'control';
function track(room,mode,role,kind){
 if(!ROOM.test(room)||!['coop','pvp'].includes(mode)||!['host','client'].includes(role)||!Object.values(CH).includes(kind))
   throw Error('invalid track component');
 return `${GAME}/v${VERSION}/${room}/${mode}/${role}/${kind}`;
}
function seal(msg,role,room,mode){
 if(msg.role!==role||msg.room!==room||msg.mode!==mode)throw Error('wrong game session');
 const payload=encode(msg,role,{compact:true});
 return {version:VERSION,game:GAME,room,mode,role,track:track(room,mode,role,CH[group(msg.type)]),payload};
}
function unseal(packet,remoteRole,room,mode){
 if(!packet||packet.version!==VERSION||packet.game!==GAME||packet.room!==room||packet.mode!==mode||packet.role!==remoteRole||
   typeof packet.track!=='string'||typeof packet.payload!=='string')return null;
 let m=parse(packet.payload,remoteRole,room,mode);
 if(!m||packet.track!==track(room,mode,remoteRole,CH[group(m.type)]))return null;
 return m;
}
/** Sequential snapshots and input can drop obsolete values; events must not.
 * NOTE: MoQ transport delivery guarantees depend on track configuration.
 * An event ACK/replay protocol is still needed for reliable final outcomes.
 */
// Only a host-issued, strictly increasing match revision may advance an epoch.
// An incoming input/snapshot cannot authorize a new match by choosing an ID.
function authorizeMatch(seen,matchId,revision){
 if(typeof matchId!=='string'||!ROOM.test(matchId)||!Number.isSafeInteger(revision)||revision<1)return false;
 if(revision<seen.matchRevision)return false;
 if(revision===seen.matchRevision)return matchId===seen.activeMatch;
 if(seen.matchRevision>0&&matchId===seen.activeMatch)return false;
 seen.activeMatch=matchId;seen.matchRevision=revision;seen.input=-1;seen.tick=-1;
 return true;
}
function isFresh(message,seen){
 const t=message.type;
 if(t==='input'){
   if(message.matchId!==seen.activeMatch)return false;
   const n=message.input.seq;if(n<=seen.input)return false;seen.input=n;
 }
 if(t==='snapshot'){
   const n=message.snapshot.tick;
   if(message.snapshot.matchId!==seen.activeMatch||message.snapshot.matchRevision!==seen.matchRevision)return false;
   if(n<=seen.tick)return false;seen.tick=n;
 }
 return true;
}
function makeSeen(){return {input:-1,tick:-1,activeMatch:null,matchRevision:0};}
module.exports={VERSION,PROTOCOL,MAX_MESSAGE,CH,track,seal,unseal,makeSeen,isFresh,authorizeMatch,group};
