'use strict';
/** Ironhold gameplay wire v1: application framing independent of MoQ/WebSocket.
 * The host MUST map authenticated transport identities to roles. A role field
 * supplied by the client is never sufficient authorization.
 */
const {pack,unpack}=require('./compact-wire.cjs');
const PROTOCOL=1, MAX_MESSAGE=16384;
const {FROM_CLIENT,FROM_HOST,validateInput,validateMessage}=require('../multiplayer/message-rules.js');
const isObj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function parse(text,source,room,mode){
 if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>MAX_MESSAGE)return null;
 let msg;try{msg=unpack(JSON.parse(text));}catch{return null;}
 return isObj(msg)&&msg.room===room&&msg.mode===mode&&validateMessage(msg,source)?msg:null;
}
function encode(msg,role,{compact=false}={}){
 if(!validateMessage(msg,role))throw Error('invalid '+role+' gameplay message');
 const str=JSON.stringify(compact?pack(msg):msg);if(Buffer.byteLength(str,'utf8')>MAX_MESSAGE)throw Error('oversized gameplay message');
 return str;
}
module.exports={PROTOCOL,MAX_MESSAGE,FROM_CLIENT,FROM_HOST,validateInput,validateMessage,parse,encode};
