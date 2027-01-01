'use strict';
/* How good each player's connection is to every other, measured while they wait in
 * the lobby, and from that the order in which they should host. Small signed UDP
 * packets go straight between the PCs, as the match will. Everyone sends, which also
 * lets the answers in through most firewalls.
 */
const dgram=require('node:dgram'),crypto=require('node:crypto');
const EVERY_MS=200,KEEP=50,LATE_MS=1000,NO_ANSWER=1000;
const sign=(key,kind,to,from,n)=>crypto.createHmac('sha256',key).update(JSON.stringify(['probe',kind,to,from,n])).digest('hex').slice(0,32);

/** me: this player's key in the lobby. `key` is the secret everyone in the lobby shares. */
function createProber({me,key,port,bind='0.0.0.0'}){
  let peers=new Map(),n=0;
  const s=dgram.createSocket('udp4');s.on('error',()=>{});
  const send=(peer,kind,n)=>s.send(JSON.stringify({kind,from:me,n,mac:sign(key,kind,peer.key,me,n)}),peer.port,peer.ip,()=>{});
  s.on('message',(data,at)=>{
    if(data.length>300)return;
    let m;try{m=JSON.parse(data);}catch{return;}
    const peer=m&&peers.get(m.from);
    if(!peer||!['ask','answer'].includes(m.kind)||!Number.isSafeInteger(m.n)||m.mac!==sign(key,m.kind,me,m.from,m.n))return;
    if(m.kind==='ask')send({...peer,ip:at.address,port:at.port},'answer',m.n);
    else{const sent=peer.sent.find(x=>x.n===m.n);if(sent&&sent.ms===null)sent.ms=performance.now()-sent.at;}
  });
  const listening=new Promise(r=>{s.once('error',()=>r(false));s.bind({port,address:bind},()=>r(true));});
  const timer=setInterval(()=>{n++;for(const p of peers.values()){p.sent.push({n,at:performance.now(),ms:null});if(p.sent.length>KEEP)p.sent.shift();send(p,'ask',n);}},EVERY_MS);
  return {listening,
    /** list: [{key,ip,port}], everyone in the lobby but this player. */
    setPeers(list){peers=new Map(list.map(p=>[p.key,{sent:peers.get(p.key)?.sent||[],...p}]));},
    /** {their key: milliseconds}, the slow end of the round trips, with lost packets made to count. */
    results(){
      const now=performance.now(),out={};
      for(const p of peers.values()){
        const done=p.sent.filter(x=>x.ms!==null||now-x.at>LATE_MS);if(done.length<5)continue;
        const ms=done.filter(x=>x.ms!==null).map(x=>x.ms).sort((a,b)=>a-b);
        out[p.key]=ms.length?Math.min(NO_ANSWER,Math.round((ms[Math.floor((ms.length-1)*.9)]+300*(1-ms.length/done.length))*10)/10):NO_ANSWER;
      }
      return out;
    },
    close(){clearInterval(timer);try{s.close();}catch{}}};
}

/** players: [{id, key, results}], the one who opened the lobby first. Returns {order, average}:
 *  best host first, and each one's average connection to the others. Not their worst one, because
 *  a player on a bad connection is a bad one for everybody and would hide who is best. Differences
 *  too small to notice change nothing, and until all is measured the first player hosts. */
function rank(players){
  const between=(a,b)=>{const seen=[a.results?.[b.key],b.results?.[a.key]].filter(Number.isFinite);return seen.length?Math.max(...seen):null;};
  const average={};let known=players.length>1;
  for(const a of players){const all=players.filter(b=>b!==a).map(b=>between(a,b));
    if(all.includes(null))known=false;average[a.id]=all.reduce((n,v)=>n+(v??NO_ANSWER),0)/Math.max(1,all.length);}
  const ids=players.map(p=>p.id);if(!known)return {order:ids,average:null};
  const order=[...ids].sort((a,b)=>average[a]-average[b]||ids.indexOf(a)-ids.indexOf(b)),gain=average[ids[0]]-average[order[0]];
  if(gain<3||gain<average[ids[0]]*.2)order.unshift(...order.splice(order.indexOf(ids[0]),1));
  return {order,average};
}
module.exports={createProber,rank,NO_ANSWER};
