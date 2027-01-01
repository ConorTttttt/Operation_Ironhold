/* Ironhold native-MoQ browser bridge. The browser NEVER speaks QUIC/MoQT itself.
 * It connects over LOOPBACK to a native MoQ sidecar. No WS gameplay gateway,
 * no fallback to LAN diagnostics. Transport is genuinely MoQ only when a
 * verified native driver is configured and reports its authenticated session.
 * In this development build the driver API is present but the real native
 * `holochain-moq` adapter still needs to be compiled and integrated.
 *
 * With three or four players `players` lists the others. Then every frame starts with
 * the id of the player it is to or from, as in `p3{...}`: see network/moq/sidecar.cjs.
 * postMessage(msg,to) takes that id and onmessage({data,from}) reports it. `moving` takes
 * the connection over from this player's page or worker, when hosting starts or stops.
 */
(function(root){'use strict';
 const ID=/^[A-Za-z0-9_-]{1,48}$/;
 function connect({url='ws://127.0.0.1:9564/game',room,mode,role,token,players=null,moving=false}){
   if(!ID.test(room||'')||!['coop','pvp'].includes(mode)||!['host','client'].includes(role)||
     typeof token!=='string'||token.length<24||token.length>128)throw Error('MoQ local sidecar parameters invalid');
   const u=new URL(url);
   if(u.protocol!=='ws:'||!['127.0.0.1','localhost','[::1]'].includes(u.hostname))
     throw Error('MoQ sidecar must use local loopback WebSocket; remote WS is forbidden');
   u.searchParams.set('room',room);u.searchParams.set('mode',mode);
   u.searchParams.set('role',role);u.searchParams.set('token',token);
   if(moving)u.searchParams.set('moving','1');
   const sock=new WebSocket(u.href);let closed=false;
   const many=!!players,links=new Map((many?players:['']).map(id=>[id,{ready:false,queue:[]}]));
   const result={onmessage:null,onopen:null,onclose:null,onstatus:null,error:null,ready:false,
     postMessage(msg,to){
       const id=many?to:'',link=links.get(id);if(!link)return;
       if(closed||!msg||msg.room!==room||msg.mode!==mode||!many&&msg.role!==role||typeof msg.type!=='string')return;
       const raw=id+JSON.stringify(msg);
       if(raw.length>16000)return;
       if(link.ready&&sock.readyState===WebSocket.OPEN){sock.send(raw);return;}
       if(['hello','ready'].includes(msg.type)&&link.queue.length<8)link.queue.push(raw);
     },
     close(){closed=true;result.ready=false;sock.close();}};
   sock.onmessage=ev=>{try{
     if(typeof ev.data!=='string'||ev.data.length>18000)return;
     const from=many?ev.data.slice(0,2):'',link=links.get(from);if(!link)return;
     const m=JSON.parse(ev.data.slice(from.length));
     if(m&&m.kind==='moq-status'){
       if(!['moq-ietf-draft14','moq-ietf-draft16'].includes(m.transport) || m.room!==room ||m.mode!==mode ||!many&&m.role!==role){result.error='Sidecar failed MoQ transport proof';return;}
       link.ready=m.state==='ready';result.ready=[...links.values()].some(l=>l.ready);result.onstatus?.(many?{...m,player:from}:m);
       if(link.ready){while(link.queue.length&&sock.readyState===WebSocket.OPEN)sock.send(link.queue.shift());result.onopen?.();}
       return;
     }
     if(m&&(many||m.role===(role==='host'?'client':'host'))&&m.room===room&&m.mode===mode){
       result.onmessage?.(many?{data:m,from}:{data:m});
     }
   }catch(e){result.error='Malformed sidecar message';}};
   sock.onerror=()=>{result.error='MoQ sidecar unavailable; no downgrade';};
   sock.onclose=()=>{closed=true;result.ready=false;result.onclose?.();};
   return result;
 }
 root.IronholdMoQ={connect};
 })(typeof window==='undefined'?globalThis:window);
