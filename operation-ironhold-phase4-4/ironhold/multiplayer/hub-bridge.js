/* Plays over the connection that Game Hub opened to the other player. The hub
 * runs MoQ and has checked who the other player is; the game gets a MessagePort
 * that carries packets, in the page or in the background worker.
 *
 * It gives the game the same channel as moq-bridge.js. Snapshots, inputs and pings
 * may be lost, because a newer one follows. Everything else arrives, in order.
 */
(function(root,factory){
  const dep=(name,file)=>typeof module==='object'&&module.exports?require(file):root[name];
  const api=factory(dep('IronholdCodec','./compact-codec.js'),dep('IronholdRules','./message-rules.js'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdHub=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Codec,Rules){'use strict';
  // The hub's numbers for the two kinds of packet, and the most bytes it takes in one.
  const LOSSY=1,RELIABLE=2,MAX_BYTES={[LOSSY]:1024,[RELIABLE]:4096};
  // The first byte of a packet says how the rest is written.
  const PACKED=1,TEXT=2;
  const packedType={host:'snapshot',client:'input'};
  function frame(kind,body){const out=new Uint8Array(body.length+1);out[0]=kind;out.set(body,1);return out;}

  /** One message as {lane,bytes}, or null when the hub would refuse it. */
  function encode(msg){
    if(!Rules.validateMessage(msg,msg.role))return null;
    let lane=Rules.group(msg.type)==='event'?RELIABLE:LOSSY;
    const packed=Codec.pack(msg);
    const bytes=packed?frame(PACKED,packed):frame(TEXT,new TextEncoder().encode(JSON.stringify(msg)));
    // A state too big for one lossy packet is still worth more late than never.
    if(bytes.length>MAX_BYTES[lane])lane=RELIABLE;
    return bytes.length>MAX_BYTES[lane]?null:{lane,bytes};
  }
  /** The other player's message, or null when it is damaged or not theirs to send. */
  function decode(bytes,{role,room,mode}){
    // Not instanceof: the bytes can come from another frame's port.
    if(!ArrayBuffer.isView(bytes)||!(bytes.length>1))return null;
    let msg=null;const body=bytes.subarray(1);
    if(bytes[0]===PACKED)msg=Codec.unpack(body,{type:packedType[role],room,mode,role});
    else if(bytes[0]===TEXT){try{msg=JSON.parse(new TextDecoder().decode(body));}catch{return null;}}
    return msg&&msg.room===room&&msg.mode===mode&&Rules.validateMessage(msg,role)?msg:null;
  }

  function connect({port,room,mode,role}){
    if(!port||!Rules.ID.test(room||'')||!['coop','pvp'].includes(mode)||!['host','client'].includes(role))
      throw Error('Game Hub connection parameters invalid');
    const them={role:role==='host'?'client':'host',room,mode};
    const seen=Rules.makeSeen(),queue=[];let closed=false;
    const stats={sent:0,received:0,refused:0,tooBig:0};
    const put=msg=>{const packet=encode(msg);
      if(!packet){stats.tooBig++;return;}
      stats.sent++;port.postMessage([packet.lane,packet.bytes]);};
    const result={onmessage:null,onopen:null,onclose:null,onstatus:null,error:null,ready:false,stats,link:null,
      postMessage(msg){
        if(closed||!msg||msg.room!==room||msg.mode!==mode||msg.role!==role)return;
        // The host names the match, so inputs for any other one are out of date.
        if(role==='host'&&msg.type==='ack')Rules.authorizeMatch(seen,msg.matchId,msg.matchRevision);
        if(result.ready)put(msg);
        else if(['hello','ready'].includes(msg.type)&&queue.length<8)queue.push(msg);
      },
      close(){closed=true;result.ready=false;port.close();}};
    function state(event){
      if(event.state==='connected'&&!result.ready){
        result.ready=true;result.onstatus?.({state:'ready'});
        while(queue.length)put(queue.shift());
        result.onopen?.();
      }else if(event.state==='closed'&&!closed){
        closed=true;result.ready=false;result.onclose?.();
      }
      // While the hub reconnects, the game's own dropout handling pauses the match.
    }
    port.onmessage=({data})=>{
      if(!Array.isArray(data)){
        if(data?.event==='state')state(data);
        else if(data?.event==='stats')result.link=data;
        else if(data?.event==='error')result.error=data.message;
        return;
      }
      const msg=closed?null:decode(data[1],them);
      const current=msg&&(msg.type==='ack'?Rules.authorizeMatch(seen,msg.matchId,msg.matchRevision):Rules.isFresh(msg,seen));
      if(!current){stats.refused++;return;}
      stats.received++;result.onmessage?.({data:msg});
    };
    return result;
  }
  return Object.freeze({connect,encode,decode,LOSSY,RELIABLE,MAX_BYTES});
});
