/* Ironhold native-MoQ browser bridge. The browser NEVER speaks QUIC/MoQT itself.
 * It connects over LOOPBACK to a native MoQ sidecar. No WS gameplay gateway,
 * no fallback to LAN diagnostics. Transport is genuinely MoQ only when a
 * verified native driver is configured and reports its authenticated session.
 * In this development build the driver API is present but the real native
 * `holochain-moq` adapter still needs to be compiled and integrated.
 */
(function(root){'use strict';
 const ID=/^[A-Za-z0-9_-]{1,48}$/;
 function connect({url='ws://127.0.0.1:9564/game',room,mode,role,token}){
   if(!ID.test(room||'')||!['coop','pvp'].includes(mode)||!['host','client'].includes(role)||
     typeof token!=='string'||token.length<24||token.length>128)throw Error('MoQ local sidecar parameters invalid');
   const u=new URL(url);
   if(u.protocol!=='ws:'||!['127.0.0.1','localhost','[::1]'].includes(u.hostname))
     throw Error('MoQ sidecar must use local loopback WebSocket; remote WS is forbidden');
   u.searchParams.set('room',room);u.searchParams.set('mode',mode);
   u.searchParams.set('role',role);u.searchParams.set('token',token);
   const sock=new WebSocket(u.href);let closed=false;
   const queue=[];
   const result={onmessage:null,onopen:null,onclose:null,onstatus:null,error:null,ready:false,
     postMessage(msg){
       if(closed||!msg||msg.room!==room||msg.mode!==mode||msg.role!==role||typeof msg.type!=='string')return;
       const raw=JSON.stringify(msg);
       if(raw.length>16000)return;
       if(result.ready&&sock.readyState===WebSocket.OPEN){sock.send(raw);return;}
       if(['hello','ready'].includes(msg.type)&&queue.length<8)queue.push(raw);
     },
     close(){closed=true;result.ready=false;sock.close();}};
   sock.onmessage=ev=>{try{
     if(typeof ev.data!=='string'||ev.data.length>18000)return;
     const m=JSON.parse(ev.data);
     if(m&&m.kind==='moq-status'){
       if(!['moq-ietf-draft14','moq-ietf-draft16'].includes(m.transport) || m.room!==room ||m.mode!==mode ||m.role!==role){result.error='Sidecar failed MoQ transport proof';return;}
       result.ready=m.state==='ready';result.onstatus?.(m);
       if(result.ready){while(queue.length&&sock.readyState===WebSocket.OPEN)sock.send(queue.shift());result.onopen?.();}
       return;
     }
     if(m&&m.role===(role==='host'?'client':'host')&&m.room===room&&m.mode===mode){
       result.onmessage?.({data:m});
     }
   }catch(e){result.error='Malformed sidecar message';}};
   sock.onerror=()=>{result.error='MoQ sidecar unavailable; no downgrade';};
   sock.onclose=()=>{closed=true;result.ready=false;result.onclose?.();};
   return result;
 }
 root.IronholdMoQ={connect};
 })(typeof window==='undefined'?globalThis:window);
