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
const {group,makeSeen,isFresh,authorizeMatch}=require('../../multiplayer/message-rules.js');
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
module.exports={VERSION,PROTOCOL,MAX_MESSAGE,CH,track,seal,unseal,makeSeen,isFresh,authorizeMatch,group};
