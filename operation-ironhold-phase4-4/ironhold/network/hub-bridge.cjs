'use strict';
/** Plays over the connections that Game Hub opened to the other players. The hub runs MoQ
 * and has checked who each of them is. tools/build-hub.mjs makes this one file that the page
 * and the background worker load as window.IronholdHub.
 *
 * `port` comes from hub/relay.js and carries all of them: [player, lane, bytes] out, and in
 * [player, bytes] or {player, event}. The game gets the same channel as from moq-bridge.js.
 *
 * Snapshots, inputs and pings may be lost, because a newer one follows. Everything else
 * arrives, in order.
 */
const {packBytes,unpackBytes}=require('./compact-wire.cjs'),{validateMessage}=require('./game-wire.cjs');
const {group,makeSeen,isFresh,authorizeMatch}=require('./moq/contract.cjs');
const ID=/^[A-Za-z0-9_-]{1,48}$/;
// The hub's numbers for the two kinds of packet, and the most bytes it takes in one.
const LOSSY=1,RELIABLE=2,MAX_BYTES={[LOSSY]:1024,[RELIABLE]:4096};
// The first byte of a packet says how the rest is written.
const SNAPSHOT=1,TEXT=2,INPUT=3;
function frame(kind,body){const out=new Uint8Array(body.length+1);out[0]=kind;out.set(body,1);return out;}

/** One message as {lane,bytes}, or null when the hub would refuse it. */
function encode(msg){
 if(!validateMessage(msg,msg.role))return null;
 const packed=packBytes(msg),bytes=packed?frame(msg.type==='snapshot'?SNAPSHOT:INPUT,packed):frame(TEXT,new TextEncoder().encode(JSON.stringify(msg)));
 // A state too big for one lossy packet is still worth more late than never.
 const lane=group(msg.type)==='event'||bytes.length>MAX_BYTES[LOSSY]?RELIABLE:LOSSY;
 return bytes.length>MAX_BYTES[lane]?null:{lane,bytes};
}
/** Another player's message, or null when it is damaged or not theirs to send. `role` is null when it may be either. */
function decode(bytes,{role,room,mode}){
 // Not instanceof: the bytes can come from another frame's port.
 if(!ArrayBuffer.isView(bytes)||!(bytes.length>1))return null;
 let msg=null;const body=bytes.subarray(1);
 if(bytes[0]===SNAPSHOT)msg=unpackBytes(body,{type:'snapshot',room,mode,role:'host'});
 else if(bytes[0]===INPUT)msg=unpackBytes(body,{type:'input',room,mode,role:'client'});
 else if(bytes[0]===TEXT){try{msg=JSON.parse(new TextDecoder().decode(body));}catch{return null;}}
 return msg&&msg.room===room&&msg.mode===mode&&validateMessage(msg,role??msg.role)?msg:null;
}

/** players: the others' ids in a match of three or four, where any of them can become the host. */
function connect({port,room,mode,role,players=null}){
 if(!port||!ID.test(room||'')||!['coop','pvp'].includes(mode)||!['host','client'].includes(role))
  throw Error('Game Hub connection parameters invalid');
 const many=!!players,other=role==='host'?'client':'host';
 const links=new Map((players||[role==='host'?'p2':'p1']).map(id=>[id,{ready:false,queue:[],seen:makeSeen()}]));
 let closed=false;const stats={sent:0,received:0,refused:0,tooBig:0};
 const put=(id,msg)=>{const packet=encode(msg);
  if(!packet){stats.tooBig++;return;}
  stats.sent++;port.postMessage([id,packet.lane,packet.bytes]);};
 const result={onmessage:null,onopen:null,onclose:null,onstatus:null,error:null,ready:false,stats,
  postMessage(msg,to){
   const id=many?to:links.keys().next().value,link=links.get(id);
   if(closed||!link||!msg||msg.room!==room||msg.mode!==mode||!many&&msg.role!==role)return;
   // The host names the match, so inputs for any other one are out of date.
   if(msg.role==='host'&&msg.type==='ack')authorizeMatch(link.seen,msg.matchId,msg.matchRevision);
   if(link.ready)put(id,msg);
   else if(['hello','ready'].includes(msg.type)&&link.queue.length<8)link.queue.push(msg);
  },
  close(){closed=true;result.ready=false;port.close();}};
 function state(id,link,now){
  const about=many?{player:id}:{};
  if(now==='connected'&&!link.ready){
   link.ready=result.ready=true;result.onstatus?.({state:'ready',...about});
   while(link.queue.length)put(id,link.queue.shift());
   result.onopen?.();
  }else if(now==='closed'){
   link.ready=false;result.ready=[...links.values()].some(l=>l.ready);
   if(many)result.onstatus?.({state:'closed',...about});else{closed=true;result.onclose?.();}
  }
  // While the hub reconnects, the game's own dropout handling pauses the match.
 }
 port.onmessage=({data})=>{
  if(closed)return;
  if(!Array.isArray(data)){
   const link=links.get(data?.player);if(!link)return;
   if(data.event==='state')state(data.player,link,data.state);
   else if(data.event==='error')result.error=data.message;
   return;
  }
  const [from,bytes]=data,link=links.get(from),msg=link&&decode(bytes,{role:many?null:other,room,mode});
  // Until this side has heard of a match, for example just after a change of host, the game's own check decides.
  const current=msg&&(msg.type==='ack'?authorizeMatch(link.seen,msg.matchId,msg.matchRevision):!link.seen.activeMatch||isFresh(msg,link.seen));
  if(!current){stats.refused++;return;}
  stats.received++;result.onmessage?.(many?{data:msg,from}:{data:msg});
 };
 return result;
}
module.exports={connect,encode,decode,LOSSY,RELIABLE,MAX_BYTES};
