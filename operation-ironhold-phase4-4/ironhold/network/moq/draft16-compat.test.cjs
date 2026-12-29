"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {createSidecar}=require('./sidecar.cjs');
const fixture=path.join(__dirname,'fixtures','receipt-driver.cjs');
const hash=crypto.createHash('sha256').update(fs.readFileSync(fixture)).digest('hex');
const base={room:'room1',role:'host',mode:'coop',token:'a'.repeat(32),driver:fixture,driverSha256:hash,allowTestFixture:true};
test('unsupported wire versions rejected',()=>{
 assert.throws(()=>createSidecar({...base,moqDialect:'fake-moq'}),/dialect/);
});
test('manual pinned LAN cannot be silently enabled',()=>{
 assert.throws(()=>createSidecar({...base,moqDialect:'moq-ietf-draft16',admissionType:'manual-pinned-lan',env:{}}),/opt-in/);
 assert.throws(()=>createSidecar({...base,moqDialect:'moq-ietf-draft14',admissionType:'manual-pinned-lan',env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}}),/opt-in/);
});
test('explicit manual LAN configuration is accepted by sidecar construction',()=>{
 const c=createSidecar({...base,moqDialect:'moq-ietf-draft16',admissionType:'manual-pinned-lan',env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}});
 assert.equal(c.stats().ready,false);
});

const v16=path.join(__dirname,'fixtures','receipt-driver-v16.cjs');
const v16hash=crypto.createHash('sha256').update(fs.readFileSync(v16)).digest('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('explicit LAN mode only accepts a draft16 driver with matching manual permit evidence',async()=>{
 const c=createSidecar({...base,driver:v16,driverSha256:v16hash,port:0,moqDialect:'moq-ietf-draft16',
  admissionType:'manual-pinned-lan',env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}});
 try {await c.listen();for(let i=0;i<200&&!c.stats().ready;i++) await delay(5);
  assert.equal(c.stats().ready,true);
 } finally {await c.close();}
});
test('an old draft14 fixture cannot claim verified draft16 readiness',async()=>{
 const c=createSidecar({...base,port:0,moqDialect:'moq-ietf-draft16',
  admissionType:'manual-pinned-lan',env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}});
 try{await c.listen();await delay(90);assert.equal(c.stats().ready,false);}finally{await c.close();}
});
