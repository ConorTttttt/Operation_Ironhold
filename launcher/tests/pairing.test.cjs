'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const p=require('../pairing.cjs');
const ID=c=>c.repeat(64),session={id:'abc',room:'match-1',mode:'pvp',rules:'gungame',expires:2000000000};
const setup=async(over={})=>{const secret=p.newSecret();
  const h=p.hostPairing({secret,build:'b1',session,mine:{endpointId:ID('a'),udpPort:47443},port:0,bind:'127.0.0.1',...over});
  return {h,secret,port:await h.listening,code:p.makeCode('127.0.0.1',secret)};};
const mine={endpointId:ID('b'),udpPort:47444};

test('a code survives being typed carelessly, and a typo is caught',()=>{
  for(let i=0;i<200;i++){const s=p.newSecret(),ip=`192.168.${i}.${255-i}`,c=p.makeCode(ip,s);
    assert.match(c,/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    const back=p.readCode(' '+c.toLowerCase().replaceAll('-',' ').replaceAll('0','o').replaceAll('1','l'));
    assert.equal(back.ip,ip);assert.deepEqual(back.secret,s);}
  for(const bad of ['','ABCD',undefined,'UUUU-UUUU-UUUU-UUUU'])assert.throws(()=>p.readCode(bad),/not right/);
});
test('both sides end up with the other one\'s details',async()=>{
  const {h,port,code}=await setup();
  const got=await p.joinPairing({code,build:'b1',mine,port});
  assert.deepEqual(got,{ip:'127.0.0.1',session,endpointId:ID('a'),udpPort:47443});
  assert.deepEqual(await h.done,{ip:'127.0.0.1',...mine});
});
test('a wrong secret and a different version are refused, and the right code still works',async()=>{
  const {h,port,code}=await setup();
  await assert.rejects(p.joinPairing({code:p.makeCode('127.0.0.1',p.newSecret()),build:'b1',mine,port}),/did not accept/);
  await assert.rejects(p.joinPairing({code,build:'b2',mine,port}),/different versions/);
  await p.joinPairing({code,build:'b1',mine,port});await h.done;
});
test('repeated guesses close the host',async()=>{
  const {h,port}=await setup();
  for(let i=0;i<10;i++)await assert.rejects(p.joinPairing({code:p.makeCode('127.0.0.1',p.newSecret()),build:'b1',mine,port}));
  await assert.rejects(h.done,/Too many/);
});
test('a joiner rejects a host that does not know the code',async()=>{
  const s=net.createServer(c=>{c.write(JSON.stringify({kind:'ironhold-pair-v1',nonce:'00'})+'\n');
    c.once('data',()=>c.write(JSON.stringify({session,endpointId:ID('c'),udpPort:47443,mac:'0'.repeat(64)})+'\n'));});
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  await assert.rejects(p.joinPairing({code:p.makeCode('127.0.0.1',p.newSecret()),build:'b1',mine,port:s.address().port}),/could not be verified/);
  s.close();
});
