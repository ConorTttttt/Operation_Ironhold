#!/usr/bin/env node
'use strict';
/** Privileged/local IPC gateway for a SEPARATE native MoQ driver.
 * Browser -> loopback WS -> native stdin -> MoQ/QUIC -> native stdout -> WS.
 * This script DOES NOT implement MoQ or assert that native implementation exists.
 * It will NOT run without an explicitly configured executable and SHA256 pin.
 * A real native driver must authenticate the remote QUIC peer and session;
 * its ready confirmation MUST only be emitted after admission verification.
 *
 * With three to eight players everyone gives `links`: one driver process per other
 * person, each pinned to that player alone. Bots in the other places need none. Then every text frame to and from
 * the page starts with that player's id, as in `p3{"type":...}`. The id says
 * which link a message came over, so a player can't pass for another. Any of them
 * may have to host later, so on these links both ends may send as host or as a
 * joining player; a link's own role only tells its two ends apart. The page decides
 * whom to believe: see multiplayer/host-handover.js.
 */
const fs=require('node:fs'),crypto=require('node:crypto'),http=require('node:http'),cp=require('node:child_process'),path=require('node:path'),os=require('node:os');
const {parse,MAX_MESSAGE}=require('../game-wire.cjs');
const {seal,unseal,makeSeen,isFresh,authorizeMatch,group}=require('./contract.cjs');
const {ReliableEvents,validateReceipt}=require('./delivery.cjs');
const {fitSnapshot}=require('./snapshot-budget.cjs');
const ID=/^[A-Za-z0-9_-]{1,48}$/;
const PLAYER=/^p[1-8]$/;
const localAddress=a=>a==='127.0.0.1'||a==='::1'||a==='::ffff:127.0.0.1';
function wsFrame(s){const raw=Buffer.from(s);if(raw.length>MAX_MESSAGE+2048)throw Error('oversize');
 let h;if(raw.length<126)h=Buffer.from([0x81,raw.length]);
 else{h=Buffer.alloc(4);h[0]=0x81;h[1]=126;h.writeUInt16BE(raw.length,2);}
 return Buffer.concat([h,raw]);}
function sameString(a,b){if(typeof a!=='string'||typeof b!=='string')return false;
 const x=Buffer.from(a,'utf8'),y=Buffer.from(b,'utf8');
 return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function verifyDriver(executable,hash){if(typeof executable!=='string'||typeof hash!=='string'||!/^[a-f0-9]{64}$/i.test(hash))throw Error('native driver executable and SHA256 pin required');
 const buf=fs.readFileSync(executable),sum=crypto.createHash('sha256').update(buf).digest('hex');
 if(!sameString(sum.toLowerCase(),hash.toLowerCase()))throw Error('native MoQ driver hash mismatch');return executable;}
function createSidecar({host='127.0.0.1',port=9564,role,room,mode,token,driver,driverSha256,
 driverArgs=[],links=null,priority=0,env=process.env,allowTestFixture=false,
 moqDialect='moq-ietf-draft14',admissionType='holochain'}={}){
 if(!localAddress(host)||!Number.isInteger(port)||(!(allowTestFixture&&port===0)&&(port<1024||port>65535))||!['host','client'].includes(role)||!ID.test(room||'')||
 !['coop','pvp'].includes(mode)||typeof token!=='string'||token.length<24||token.length>128)
   throw Error('invalid local MoQ sidecar configuration');
 if(!allowTestFixture&&/\.(?:c?js|mjs)$/.test(driver||''))throw Error('TEST fixture: JavaScript driver cannot be used for native MoQ gameplay');
 if(!allowTestFixture){const fixtureDir=fs.realpathSync(path.join(__dirname,'fixtures'))+path.sep;
  if(fs.realpathSync(driver).startsWith(fixtureDir))throw Error('TEST fixture cannot be used for native MoQ gameplay');}
 if(!['moq-ietf-draft14','moq-ietf-draft16'].includes(moqDialect))throw Error('unsupported MoQ wire dialect');
 if(!['holochain','manual-pinned-lan'].includes(admissionType))throw Error('unsupported admission type');
 if(admissionType==='manual-pinned-lan'&&(moqDialect!=='moq-ietf-draft16'||env.IRONHOLD_ALLOW_MANUAL_LAN!=='1'))
  throw Error('manual pinned LAN requires explicit opt-in and draft16');
 if(links&&(!Array.isArray(links)||links.length<1||links.length>7||new Set(links.map(l=>l?.id)).size!==links.length||
  links.some(l=>!PLAYER.test(l?.id)||!['host','client'].includes(l.role))))
  throw Error('invalid list of other players');
 const either=!!links;
 verifyDriver(driver,driverSha256);
 const server=http.createServer((_,res)=>res.writeHead(404).end());
 let browser=null,closed=false,received=0,rejected=0,oversizeSnapshots=0,eventsQueued=0,eventsAcked=0,eventsLost=0;
 // The host sends 60 snapshots a second (hit-authority.js); leave room for bunching.
 const maxPerSecond={input:100,shot:35,snapshot:100,other:50};
 function closeBrowser(){if(browser){browser.destroy();browser=null;}}
 /** The connection to one other player. `id` is empty when there is only one. */
 function makeLink(id,role,linkEnv){
 const remoteRole=role==='host'?'client':'host';
 let driverReady=false,peerVerified=false,failed='',session=null,lines=Buffer.alloc(0),child=null,seen=makeSeen(),events=null;
 let prevInput=-1,prevInputMatch=null;
 const stamp={start:Date.now(),counts:{}};
 function rate(type){const now=Date.now();if(now-stamp.start>=1000){stamp.start=now;stamp.counts={};}
  const key=Object.hasOwn(maxPerSecond,type)?type:'other';
  stamp.counts[key]=(stamp.counts[key]||0)+1;return stamp.counts[key]<=maxPerSecond[key];}
 function clientSend(msg){if(!browser||browser.destroyed)return false;const data=id+JSON.stringify(msg);
  if(browser.writableLength>=131072)return false;browser.write(wsFrame(data));return true;}
 function fail(message){driverReady=false;peerVerified=false;events?.clear();events=null;failed=String(message).slice(0,128);sayFailed();}
 function sayFailed(){clientSend({kind:'moq-status',role,room,mode,state:'error',reason:failed,transport:moqDialect});}
 function sayReady(){clientSend({kind:'moq-status',role,room,mode,state:'ready',transport:moqDialect,session});}
 function sendDriver(packet){if(!child||!driverReady||!peerVerified||!child.stdin.writable)return false;
  const str=JSON.stringify({kind:'publish',packet})+'\n';
  if(Buffer.byteLength(str)>MAX_MESSAGE+1024||child.stdin.writableLength>131072)return false;
  child.stdin.write(str);return true;}
 function browserText(data){const msg=parse(data,either?null:role,room,mode);if(!msg||!rate(msg.type)){rejected++;return;}
  if(msg.type==='input'){
    // The match is established only by the admitted host's versioned ACK.
    if(msg.matchId!==seen.activeMatch||msg.input.seq<=prevInput){rejected++;return;}
  }
  if(msg.role==='host'&&msg.type==='ack'){
    const old=seen.activeMatch;
    if(!authorizeMatch(seen,msg.matchId,msg.matchRevision)){rejected++;return;}
    if(old!==seen.activeMatch){prevInput=-1;prevInputMatch=seen.activeMatch;}
  }
  let packet=msg.type==='snapshot'?null:seal(msg,msg.role,room,mode);
  // Never send a compressed Latest object that is likely to exceed the pinned
  // mesh's 1024-byte cap. Without this guard, a large world state can cause
  // the strict native driver to exit. Dropping a snapshot is safer; track it.
  if(msg.type==='snapshot'){
    try{packet=fitSnapshot(msg,m=>({...seal(m,m.role,room,mode),session_id:session}));}catch{}
    if(!packet){oversizeSnapshots++;rejected++;return;}
  }
  const critical=group(msg.type)==='event';
  const queued=critical?events?.queue(packet):sendDriver({...packet,session_id:session});
  if(queued&&critical)eventsQueued++;
  if(queued&&msg.type==='input'){prevInput=msg.input.seq;prevInputMatch=msg.matchId;}
  if(!queued){
    // No input/shot queue across an unverified or disconnected native transport.
    // A stale shot must never execute on reconnect.
    rejected++;
  }
 }
 function onNative(line){let message;try{message=JSON.parse(line);}catch{rejected++;return;}
  if(!message||typeof message!=='object')return;
  if(message.kind==='ready'){
   // The trusted native driver must cryptographically verify both the TLS
   // transport identity and an admitted session before setting these fields.
   const ok=message.transport===moqDialect&&message.role===role&&message.room===room&&
    message.mode===mode&&message.peer_verified===true&&message.admission_verified===true&&
    (admissionType==='holochain'?message.admission_type!=='manual-pinned-lan':message.admission_type==='manual-pinned-lan')&&
    typeof message.session_id==='string'&&ID.test(message.session_id);
   if(!ok){fail('native driver did not verify peer and admission');return;}
   peerVerified=true;driverReady=true;session=message.session_id;seen=makeSeen();prevInput=-1;prevInputMatch=null;
   // An unanswered event means the other player's game page isn't open yet, or
   // has stalled. The driver says when the link itself is gone, so keep it.
   events?.clear();events=new ReliableEvents({role,room,mode,session,send:sendDriver,error:()=>{eventsLost++;}});
   failed='';sayReady();return;
  }
  if(message.kind==='disconnected'){fail('MoQ QUIC session disconnected');return;}
  if(message.kind==='received'&&driverReady&&peerVerified){
    // Driver must only forward objects from the authenticated remote peer.
    if(message.peer_verified!==true||message.session_id!==session){rejected++;return;}
    const packet=message.packet,sender=either&&['host','client'].includes(packet?.role)?packet.role:remoteRole;
    if(validateReceipt(packet,remoteRole,room,mode,session)){if(events?.receipt(packet,remoteRole))eventsAcked++;else rejected++;return;}
    if(!packet||packet.session_id!==session){rejected++;return;}
    const m=unseal(packet,sender,room,mode);
    if(!m||!rate(m.type)){rejected++;return;}
    if(m.role==='host'&&m.type==='ack'){
      if(!authorizeMatch(seen,m.matchId,m.matchRevision)){rejected++;return;}
      if(prevInputMatch!==seen.activeMatch){prevInput=-1;prevInputMatch=seen.activeMatch;}
    }
    if(group(m.type)==='event'){
      // No sidecar receipt until the event has been handed to a connected
      // browser socket. Repeated event IDs are re-ACKed without reinjection.
      if(!events || !events.session || !packet.event_id || !/^[a-f0-9]{32}$/.test(packet.event_id)){
        rejected++;return;
      }
      if(events.seen.has(packet.event_id)){
        const replay=events.receive(packet,sender);
        if(!replay.ok)rejected++;
        return;
      }
      if(!clientSend(m)){rejected++;return;}
      const delivery=events.receive(packet,sender);
      if(!delivery.ok){rejected++;return;}
      received++;
      return;
    }
    if(!isFresh(m,seen)){rejected++;return;}
    if(clientSend(m))received++;else rejected++;
  }
 }
 function onDriverBytes(b){lines=Buffer.concat([lines,b]);
  let i;while((i=lines.indexOf(10))>=0){const row=lines.subarray(0,i).toString('utf8');lines=lines.subarray(i+1);if(row.length<=MAX_MESSAGE+1024)onNative(row);else rejected++;}
  if(lines.length>MAX_MESSAGE*4){fail('oversized native IPC');child?.kill();}}
 function start(){
  child=cp.spawn(driver,driverArgs,{stdio:['pipe','pipe','inherit'],env:{...env,...linkEnv,IRONHOLD_ROLE:role,IRONHOLD_ROOM:room,IRONHOLD_MODE:mode},shell:false});
  if(priority&&child.pid)try{os.setPriority(child.pid,priority);}catch{}
  child.stdout.on('data',onDriverBytes);child.stdin.on('error',()=>{});
  child.on('error',e=>{fail('native MoQ process failed');});
  child.on('exit',()=>{child=null;fail('native MoQ process exited');});
 }
 return {id,start,browserText,tick(){if(driverReady)events?.tick();},
  // A lone player's page has always waited in silence for a link that ended before it opened.
  greet(){if(driverReady)sayReady();else if(id&&failed)sayFailed();},
  // Closing its input lets the driver say goodbye, so the other player needn't wait to notice.
  stop(){events?.clear();const c=child;child=null;if(!c)return;
   if(!either){c.kill('SIGTERM');return;}
   return new Promise(r=>{const late=setTimeout(()=>{c.kill('SIGTERM');r();},400);c.once('exit',()=>{clearTimeout(late);r();});c.stdin.end();});},
  stats:()=>({ready:driverReady,session,pendingEvents:events?.pending.size||0})};
 }
 const all=links?links.map(l=>makeLink(l.id,l.role,l.env)):[makeLink('',role,{})];
 function fromPage(text){
  if(!links){all[0].browserText(text);return;}
  const link=all.find(l=>text.startsWith(l.id+'{'));
  if(link)link.browserText(text.slice(link.id.length));else rejected++;
 }
 function parseWs(peer){let buf=peer.buffer;
  while(buf.length>=2){let opcode=buf[0]&15,fin=!!(buf[0]&128),masked=!!(buf[1]&128),len=buf[1]&127,off=2;
   if(!fin||!masked||len===127){closeBrowser();return;}
   if(len===126){if(buf.length<4)break;len=buf.readUInt16BE(2);off=4;}
   if(len>MAX_MESSAGE+2){closeBrowser();return;}
   if(buf.length<off+4+len)break;
   const mask=buf.subarray(off,off+4),value=Buffer.from(buf.subarray(off+4,off+4+len));
   buf=buf.subarray(off+4+len);
   if(opcode===8){closeBrowser();return;}
   if(opcode!==1){closeBrowser();return;}
   for(let i=0;i<value.length;i++)value[i]^=mask[i%4];
   fromPage(value.toString('utf8'));
  }
  peer.buffer=buf;
 }
 server.on('upgrade',(req,socket,head)=>{
  let u;try{u=new URL(req.url,'http://localhost');}catch{socket.destroy();return;}
  // When this player starts or stops hosting, the connection moves between the page and its worker.
  const moving=either&&u.searchParams.get('moving')==='1';
  if(browser&&!moving||!localAddress(socket.remoteAddress)){socket.destroy();return;}
  const origin=req.headers.origin||'';
  if(!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(origin)||
   u.pathname!=='/game'||(either?!['host','client'].includes(u.searchParams.get('role')):u.searchParams.get('role')!==role)||u.searchParams.get('room')!==room||
   u.searchParams.get('mode')!==mode||!sameString(u.searchParams.get('token'),token)||
   req.headers.upgrade?.toLowerCase()!=='websocket'||req.headers['sec-websocket-version']!=='13'||
   !req.headers['sec-websocket-key']||Buffer.from(req.headers['sec-websocket-key'],'base64').length!==16){socket.destroy();return;}
  const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  closeBrowser();browser=socket;socket.setNoDelay(true);const peer={buffer:Buffer.from(head||[])};
  socket.on('data',b=>{if(socket!==browser)return;peer.buffer=Buffer.concat([peer.buffer,b]);parseWs(peer);
   // One read can hold many messages after a stall. Only an unfinished one counts.
   if(socket===browser&&peer.buffer.length>MAX_MESSAGE+2048)closeBrowser();});
  socket.on('close',()=>{if(browser===socket)browser=null;});socket.on('error',()=>{if(browser===socket)browser=null;});
  for(const l of all)l.greet();
  if(peer.buffer.length)parseWs(peer);
 });
 async function listen(){
  if(closed)throw Error('closed');
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{server.off('error',reject);resolve();});});
  for(const l of all)l.start();
  return server.address();
 }
 const eventTimer=setInterval(()=>{for(const l of all)l.tick();},100);eventTimer.unref();
 async function close(){closed=true;clearInterval(eventTimer);closeBrowser();await Promise.all(all.map(l=>l.stop()));
  if(server.listening)await new Promise(r=>server.close(r));}
 return {listen,close,stats:()=>{const each=all.map(l=>({id:l.id,...l.stats()}));return {ready:each.every(l=>l.ready),session:each[0].session,received,rejected,oversizeSnapshots,
  pendingEvents:each.reduce((n,l)=>n+l.pendingEvents,0),eventsQueued,eventsAcked,eventsLost,...(links?{links:each}:{})};},server};
}
if(require.main===module){
 const vars=process.env;
 let app;try{app=createSidecar({role:vars.IRONHOLD_ROLE,room:vars.IRONHOLD_ROOM,mode:vars.IRONHOLD_MODE,
  port:vars.IRONHOLD_LOCAL_PORT?Number(vars.IRONHOLD_LOCAL_PORT):9564,
  token:vars.IRONHOLD_LOCAL_TOKEN,driver:vars.IRONHOLD_MOQ_DRIVER,driverSha256:vars.IRONHOLD_MOQ_DRIVER_SHA256,
  driverArgs:vars.IRONHOLD_DRIVER_ARGS?JSON.parse(vars.IRONHOLD_DRIVER_ARGS):[],
  moqDialect:vars.IRONHOLD_MOQ_DIALECT||'moq-ietf-draft14',
  admissionType:vars.IRONHOLD_ADMISSION_TYPE||'holochain'});
 }catch(e){console.error('Ironhold MoQ sidecar:',e.message);process.exit(1);}
 app.listen().then(a=>console.log(`Ironhold MoQ sidecar on http://127.0.0.1:${a.port} (waiting for VERIFIED native driver)`))
  .catch(e=>{console.error(e);process.exit(1)});
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>app.close().then(()=>process.exit(0)));
}
module.exports={createSidecar,verifyDriver,wsFrame};
