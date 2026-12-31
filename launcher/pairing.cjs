'use strict';
/* Swaps the two players' connection details over the home network, so nobody
 * has to copy files. The host shows a join code holding its address and a
 * one-off secret. Each side proves it knows the secret before the other uses
 * what it sent. Only public details cross: private keys never leave a PC.
 */
const crypto=require('node:crypto'),net=require('node:net');
const PORT=47445,MAX_LINE=4096,MAX_WRONG=10,VERSION='ironhold-pair-v1';
const ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U
const HEX64=/^[0-9a-f]{64}$/,SAFE=/^[A-Za-z0-9_-]{1,32}$/;

const checksum=b=>crypto.createHash('sha256').update(b).digest()[0];
function parseIp(ip){
  const p=String(ip).split('.');
  if(p.length!==4||p.some(x=>!/^\d{1,3}$/.test(x)||+x>255))throw Error('IPv4 address required');
  return Buffer.from(p.map(Number));
}
function makeCode(ip,secret){
  const body=Buffer.concat([parseIp(ip),secret]);
  let bits=0n;for(const b of [...body,checksum(body)])bits=bits<<8n|BigInt(b);
  let out='';for(let i=0;i<16;i++){out=ALPHABET[Number(bits&31n)]+out;bits>>=5n;}
  return out.match(/.{4}/g).join('-');
}
function readCode(text){
  const s=String(text).toUpperCase().replace(/[\s-]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
  const bad=()=>Object.assign(Error('That code is not right. Check it against the other screen.'),{friendly:true});
  if(s.length!==16||[...s].some(c=>!ALPHABET.includes(c)))throw bad();
  let bits=0n;for(const c of s)bits=bits<<5n|BigInt(ALPHABET.indexOf(c));
  const all=Buffer.alloc(10);for(let i=9;i>=0;i--){all[i]=Number(bits&255n);bits>>=8n;}
  const body=all.subarray(0,9);
  if(checksum(body)!==all[9])throw bad();
  return {ip:[...body.subarray(0,4)].join('.'),secret:Buffer.from(body.subarray(4))};
}
const newSecret=()=>crypto.randomBytes(5);
// Slow on purpose: the secret is short enough to type.
const stretch=secret=>crypto.scryptSync(secret,VERSION,32,{N:1<<15,r:8,p:1,maxmem:64<<20});
const mac=(key,...parts)=>crypto.createHmac('sha256',key).update(JSON.stringify(parts)).digest('hex');
const same=(a,b)=>typeof a==='string'&&a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const validPort=p=>Number.isInteger(p)&&p>=1024&&p<=65535;
const plainIp=a=>String(a).replace(/^::ffff:/,'');

const REASONS={
  version:'The two PCs have different versions of Ironhold. Download the same version on both.',
  code:'The host did not accept that code. Ask for the code that is on its screen now.',
};
const friendly=m=>Object.assign(Error(m),{friendly:true});

/** One JSON object per line. */
function lines(socket,onLine){
  let buf='';socket.setEncoding('utf8');
  socket.on('data',d=>{buf+=d;let i;
    while((i=buf.indexOf('\n'))>=0){const row=buf.slice(0,i);buf=buf.slice(i+1);
      let v;try{v=JSON.parse(row);}catch{socket.destroy();return;}
      if(!v||typeof v!=='object'){socket.destroy();return;}
      onLine(v);if(socket.destroyed)return;}
    if(buf.length>MAX_LINE)socket.destroy();});
}
const send=(s,v)=>s.write(JSON.stringify(v)+'\n');

/** Wait for the joining player. `mine` is {endpointId, udpPort}; resolves to
 *  their {ip, endpointId, udpPort} once they have proved they know the code. */
function hostPairing({secret,build,session,mine,port=PORT,bind='0.0.0.0'}){
  const key=stretch(secret),open=new Set();let wrong=0,settle,fail;
  const done=new Promise((a,b)=>{settle=a;fail=b;});done.catch(()=>{});
  const server=net.createServer(s=>{
    open.add(s);s.on('close',()=>open.delete(s));s.on('error',()=>{});
    if(open.size>8){s.destroy();return;}
    s.setTimeout(10000,()=>s.destroy());
    const nonce=crypto.randomBytes(16).toString('hex');
    send(s,{kind:VERSION,nonce});
    lines(s,m=>{
      if(m.build!==build){s.end(JSON.stringify({error:'version'})+'\n');return;}
      if(!same(m.mac,mac(key,'join',nonce,m.nonce,m.build,m.endpointId,m.udpPort))){
        s.end(JSON.stringify({error:'code'})+'\n');
        if(++wrong>=MAX_WRONG){close();fail(friendly('Too many wrong codes were tried. Start again to get a new one.'));}
        return;
      }
      if(!HEX64.test(m.endpointId)||!validPort(m.udpPort)||m.endpointId===mine.endpointId){s.destroy();return;}
      const reply={session,...mine};
      s.end(JSON.stringify({...reply,mac:mac(key,'host',nonce,m.nonce,reply)})+'\n');
      settle({ip:plainIp(s.remoteAddress),endpointId:m.endpointId,udpPort:m.udpPort});
      server.close();
    });
  });
  function close(){server.close();for(const s of open)s.destroy();}
  const listening=new Promise((a,b)=>{server.once('error',b);server.listen(port,bind,()=>a(server.address().port));});
  return {listening,done,close};
}

/** Join with a code. Resolves to {ip, endpointId, udpPort, session} of the host. */
function joinPairing({code,build,mine,port=PORT,timeout=8000,signal}){
  const {ip,secret}=readCode(code),key=stretch(secret);
  return new Promise((resolve,reject)=>{
    const s=net.connect({host:ip,port});let nonces=null;
    const end=e=>{s.destroy();reject(e);};
    signal?.addEventListener('abort',()=>end(friendly('Cancelled.')),{once:true});
    s.setTimeout(timeout,()=>end(friendly(`Could not reach the host at ${ip}. Check that both PCs are on the same network, and that the host allowed Ironhold through its firewall.`)));
    s.on('error',e=>end(friendly(e.code==='ECONNREFUSED'
      ?`The PC at ${ip} is not waiting for a player. Ask the host for a new code.`
      :`Could not reach the host at ${ip} (${e.code||e.message}). Check that both PCs are on the same network.`)));
    s.on('close',()=>end(friendly('The host closed the connection. Ask for a new code.')));
    lines(s,m=>{
      if(!nonces){
        if(m.kind!==VERSION||typeof m.nonce!=='string'){end(friendly('Something else answered at the host address.'));return;}
        nonces=[m.nonce,crypto.randomBytes(16).toString('hex')];
        send(s,{build,nonce:nonces[1],...mine,mac:mac(key,'join',...nonces,build,mine.endpointId,mine.udpPort)});
        return;
      }
      if(m.error){end(friendly(REASONS[m.error]||'The host refused the connection.'));return;}
      const reply={session:m.session,endpointId:m.endpointId,udpPort:m.udpPort},v=m.session;
      if(!same(m.mac,mac(key,'host',...nonces,reply))||!HEX64.test(m.endpointId)||!validPort(m.udpPort)
        ||!v||!SAFE.test(v.id)||!SAFE.test(v.room)||!['pvp','coop'].includes(v.mode)||!['duel','gungame'].includes(v.rules)||!Number.isInteger(v.expires)){
        end(friendly('The host sent details that could not be verified.'));return;
      }
      s.removeAllListeners('close');s.destroy();
      resolve({ip,...reply});
    });
  });
}
module.exports={PORT,makeCode,readCode,newSecret,hostPairing,joinPairing};
