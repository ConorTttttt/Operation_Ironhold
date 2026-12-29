/* Phase 4 transport adapter, not MoQ: development-only TLS WebSocket LAN diagnostic.
   Handles the SAME gameplay packet envelopes that MoQ must carry later. */
(function(){'use strict';
 const id=/^[a-zA-Z0-9_-]{1,48}$/;
 window.IronholdLAN={connect({url,room,mode,role,ticket}){
   if(!['host','client'].includes(role)||!['coop','pvp'].includes(mode)||!id.test(room)||
      typeof ticket!=='string'||ticket.length<16||ticket.length>128)throw Error('Invalid LAN session parameters');
   const u=new URL(url||'wss://127.0.0.1:9443/game');
   if(!['wss:','ws:'].includes(u.protocol))throw Error('Requires WebSocket URL');
   if(u.protocol==='ws:' && !['localhost','127.0.0.1','[::1]'].includes(u.hostname))
     throw Error('Insecure WebSocket allowed only to loopback');
   u.searchParams.set('room',room);u.searchParams.set('mode',mode);
   u.searchParams.set('role',role);u.searchParams.set('ticket',ticket);
   const socket=new WebSocket(u.href),queued=[];
   const obj={onmessage:null,onopen:null,onclose:null,ready:false,error:null,
     postMessage(msg){
       if(!msg||msg.role!==role||msg.room!==room||msg.mode!==mode)return;
       const data=JSON.stringify(msg);
       if(data.length>16000)return;
       if(socket.readyState===WebSocket.OPEN)socket.send(data);
       else if(socket.readyState===WebSocket.CONNECTING && queued.length<8 &&
         ['hello','ready'].includes(msg.type)) queued.push(data);
     },close(){socket.close();}};
   socket.onopen=()=>{obj.ready=true;while(queued.length)socket.send(queued.shift());obj.onopen?.();};
   socket.onclose=()=>{obj.ready=false;obj.onclose?.();};
   socket.onerror=err=>{obj.error=err;console.error('[Ironhold Phase4] LAN gateway error');};
   socket.onmessage=ev=>{if(typeof ev.data!=='string'||ev.data.length>16000)return;
     try{const data=JSON.parse(ev.data);obj.onmessage?.({data});}catch(e){console.warn('Bad gateway message',e);}};
   return obj;
 }};
})();
