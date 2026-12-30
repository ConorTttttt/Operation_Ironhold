'use strict';
/** Link-level reliable event receipts over independently implemented MoQ tracks.
 * Guarantees at-least-once to the remote sidecar (NOT game application/host
 * simulation execution). Message IDs are scoped to the authenticated session;
 * no replay across a reconnect or a new match. Never use for latest snapshots.
 */
const crypto = require('node:crypto');
const {track,group,VERSION}=require('./contract.cjs');
const GAME='operation-ironhold';
const EVENT_ID=/^[a-f0-9]{32}$/;
const MAX_PENDING=64, MAX_SEEN=1024;
// Retries slow down and outlast a dropout: giving up closes the session, and the
// game itself decides when a silent player has been gone too long (link-health.js).
const RETRY_MS=300, MAX_RETRY_MS=2000, GIVE_UP_MS=25000, SEEN_TTL=30000;
function eventPacket(packet,session){
 if(group(JSON.parse(packet.payload).type)!=='event')throw Error('not an event');
 if(!session||typeof session!=='string')throw Error('session missing');
 return {...packet,session_id:session,event_id:crypto.randomBytes(16).toString('hex')};
}
function receiptPacket(packet,receiverRole){
 if(!EVENT_ID.test(packet.event_id||''))throw Error('invalid event id');
 return {version:VERSION,game:GAME,room:packet.room,mode:packet.mode,
  role:receiverRole,session_id:packet.session_id,track:track(packet.room,packet.mode,receiverRole,'receipts'),
  receipt_for:packet.event_id};
}
function validateReceipt(packet,remoteRole,room,mode,session){
 return !!packet&&packet.version===VERSION&&packet.game===GAME&&packet.role===remoteRole&&
  packet.room===room&&packet.mode===mode&&packet.session_id===session&&
  packet.track===track(room,mode,remoteRole,'receipts')&&
  EVENT_ID.test(packet.receipt_for||'')&&Object.keys(packet).sort().join('|')===
  ['version','game','room','mode','role','session_id','track','receipt_for'].sort().join('|');
}
class ReliableEvents {
 constructor({role,room,mode,session,send,now=()=>Date.now(),error=()=>{}}){
  this.role=role;this.room=room;this.mode=mode;this.session=session;
  this.send=send;this.now=now;this.error=error;this.pending=new Map();this.seen=new Map();
 }
 queue(packet){
  if(this.pending.size>=MAX_PENDING) return false;
  const p=eventPacket(packet,this.session);
  if(!this.send(p))return false;
  this.pending.set(p.event_id,{packet:p,since:this.now(),wait:RETRY_MS,next:this.now()+RETRY_MS});
  return true;
 }
 receive(packet,remoteRole){
  if(packet.session_id!==this.session)return {ok:false,duplicate:false};
  if(!EVENT_ID.test(packet.event_id||'')||packet.track!==track(this.room,this.mode,remoteRole,'events'))return {ok:false,duplicate:false};
  const now=this.now();this.prune(now);
  // Deduplicate regardless of delivery order; issue a receipt even for a repeat.
  const duplicate=this.seen.has(packet.event_id);
  if(!duplicate){
   this.seen.set(packet.event_id,now);
   while(this.seen.size>MAX_SEEN)this.seen.delete(this.seen.keys().next().value);
  }
  this.send(receiptPacket(packet,this.role));
  return {ok:true,duplicate};
 }
 receipt(packet,remoteRole){
  if(!validateReceipt(packet,remoteRole,this.room,this.mode,this.session))return false;
  return this.pending.delete(packet.receipt_for);
 }
 prune(now){for(const [id,time] of this.seen)if(now-time>SEEN_TTL)this.seen.delete(id);}
 tick(){
  const now=this.now();this.prune(now);
  for(const [id,p] of this.pending){
   if(now<p.next)continue;
   if(now-p.since>=GIVE_UP_MS){this.pending.delete(id);this.error('MoQ event receipt timed out');continue;}
   if(this.send(p.packet)){p.wait=Math.min(MAX_RETRY_MS,p.wait*2);p.next=now+p.wait;}
  }
 }
 clear(){this.pending.clear();this.seen.clear();}
}
module.exports={ReliableEvents,eventPacket,receiptPacket,validateReceipt,EVENT_ID};
