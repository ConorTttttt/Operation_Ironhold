#!/usr/bin/env node
/* DEVELOPMENT DIAGNOSTIC ONLY — NOT MoQ and NOT production matchmaking.
 * WebSocket relay for verifying two independent physical browsers against
 * unchanged Ironhold Phase 3.5 gameplay messages. Does not own game state.
 */
'use strict';
const http=require('node:http'),https=require('node:https'),crypto=require('node:crypto'),fs=require('node:fs');
const {parse,MAX_MESSAGE}=require('./game-wire.cjs');
const RX_LIMIT=MAX_MESSAGE+2048;
function createGateway({host='127.0.0.1',port=9443,ticket=process.env.IRONHOLD_DEV_TICKET,
  cert=process.env.IRONHOLD_TLS_CERT,key=process.env.IRONHOLD_TLS_KEY}={}){
 if(typeof ticket!=='string'||ticket.length<16||ticket.length>128)throw Error('Set IRONHOLD_DEV_TICKET (16-128 chars)');
 const tls=!!(cert&&key);
 if(!tls&&!['127.0.0.1','::1','localhost'].includes(host))throw Error('LAN binding requires TLS certificate and key');
 const server=tls?https.createServer({cert:fs.readFileSync(cert),key:fs.readFileSync(key)},(req,res)=>{res.writeHead(404).end();})
   :http.createServer((req,res)=>{res.writeHead(404).end();});
 const rooms=new Map();let nextPeer=0;
 // The host sends 60 snapshots a second (hit-authority.js); leave room for bunching.
 const maxPerSecond={input:100,shot:35,snapshot:100,other:50};
 const safeClose=(peer)=>{if(peer.closed)return;peer.closed=true;
   const r=rooms.get(peer.room);if(r&&r[peer.role]===peer){r[peer.role]=null;if(!r.host&&!r.client)rooms.delete(peer.room);}
   peer.socket.destroy();};
 function wsFrame(message){const data=Buffer.from(message,'utf8'),len=data.length;
   let head;if(len<126){head=Buffer.from([0x81,len]);}else{head=Buffer.alloc(4);head[0]=0x81;head[1]=126;head.writeUInt16BE(len,2);}
   return Buffer.concat([head,data]);}
 function parseFrames(peer){
   let buf=peer.recv;
   while(buf.length>=2){let opcode=buf[0]&0x0f, fin=!!(buf[0]&0x80),mask=!!(buf[1]&0x80),len=buf[1]&127,off=2;
     if(!fin||!mask){safeClose(peer);return;}
     if(len===127){safeClose(peer);return;}
     if(len===126){if(buf.length<4)break;len=buf.readUInt16BE(2);off=4;}
     if(len>MAX_MESSAGE){safeClose(peer);return;}
     if(buf.length<off+4+len)break;
     const m=buf.subarray(off,off+4),bytes=Buffer.from(buf.subarray(off+4,off+4+len));
     buf=buf.subarray(off+4+len);
     if(opcode===8){safeClose(peer);return;}
     if(opcode===9){peer.socket.write(Buffer.from([0x8a,bytes.length,...bytes]));continue;}
     if(opcode===10)continue;
     if(opcode!==1){safeClose(peer);return;}
     for(let i=0;i<bytes.length;i++)bytes[i]^=m[i&3];
     const text=bytes.toString('utf8');
     const msg=parse(text,peer.role,peer.room,peer.mode);
     if(!msg){peer.invalid++;if(peer.invalid>2){safeClose(peer);return;}continue;}
     const now=Date.now();if(now-peer.windowStart>=1000){peer.windowStart=now;peer.counts={};}
     const group=Object.hasOwn(maxPerSecond,msg.type)?msg.type:'other';
     peer.counts[group]=(peer.counts[group]||0)+1;
     if(peer.counts[group]>maxPerSecond[group]){safeClose(peer);return;}
     const room=rooms.get(peer.room),other=room?.[peer.role==='host'?'client':'host'];
     if(other&&!other.closed&&other.socket.writable){
       // Sender role is bound to the authenticated *gateway slot*, not to a claim
       // about p1/p2 in the data. A malicious client cannot publish snapshots.
       other.socket.write(wsFrame(JSON.stringify(msg)));
     }
   }
   peer.recv=buf;
 }
 server.on('upgrade',(req,socket,head)=>{
   let u;try{u=new URL(req.url,'https://localhost');}catch{socket.destroy();return;}
   const {room,mode,role,ticket:given}=Object.fromEntries(u.searchParams);
   if(u.pathname!=='/game'||!room||!(/^[a-zA-Z0-9_-]{1,48}$/).test(room)||
     !['pvp','coop'].includes(mode)||!['host','client'].includes(role)||
     typeof given!=='string'||given.length!==ticket.length||
     !crypto.timingSafeEqual(Buffer.from(given),Buffer.from(ticket))){socket.destroy();return;}
   if(req.headers.upgrade?.toLowerCase()!=='websocket'||req.headers['sec-websocket-version']!=='13'||
     typeof req.headers['sec-websocket-key']!=='string'||
     Buffer.from(req.headers['sec-websocket-key'],'base64').length!==16){socket.destroy();return;}
   const r=rooms.get(room)||{host:null,client:null,mode};
   if(r.mode!==mode||r[role]){socket.destroy();return;}
   const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
   socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
   const peer={id:++nextPeer,room,mode,role,socket,recv:Buffer.alloc(0),counts:{},windowStart:Date.now(),closed:false,invalid:0};
   r[role]=peer;rooms.set(room,r);
   socket.setNoDelay(true);socket.setKeepAlive(true,10000);
   socket.on('data',data=>{if(peer.closed)return;
     peer.recv=Buffer.concat([peer.recv,data]);if(peer.recv.length>RX_LIMIT){safeClose(peer);return;}parseFrames(peer);});
   socket.on('close',()=>safeClose(peer));socket.on('error',()=>safeClose(peer));
   if(head?.length){peer.recv=Buffer.from(head);parseFrames(peer);}
 });
 const listen=()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{server.off('error',reject);resolve(server.address());});});
 return {server,rooms,listen,close:()=>new Promise(resolve=>{for(const r of rooms.values())for(const p of [r.host,r.client])if(p)safeClose(p);server.close(resolve);})};
}
if(require.main===module){
 const host=process.env.IRONHOLD_BIND||(process.env.IRONHOLD_TLS_CERT?'0.0.0.0':'127.0.0.1');
 const port=Number(process.env.IRONHOLD_PORT||9443);
 let app;try{app=createGateway({host,port});}catch(e){console.error(e.message);process.exit(1);}
 app.listen().then(()=>console.log(`Ironhold diagnostic bridge listening on ${host}:${port} (${process.env.IRONHOLD_TLS_CERT?'WSS':'loopback WS'}). NOT MoQ.`)).catch(e=>{console.error(e);process.exit(1);});
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>app.close().then(()=>process.exit(0)));
}
module.exports={createGateway};
