'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {LinkHealth,LINK}=require('./link-health.js');
const run=(link,ms,quiet,frameMs=20)=>{const seen=[];for(let t=0;t<ms;t+=frameMs){const r=link.update({active:true,quietMs:quiet(t),frameMs});if(r)seen.push(r);}return seen;};
test('ordinary jitter does not pause the match',()=>{
  const l=new LinkHealth();assert.deepEqual(run(l,5000,()=>400),[]);assert.equal(l.waiting,false);
});
test('a dropout pauses, and the match resumes once when messages return',()=>{
  const l=new LinkHealth();assert.deepEqual(run(l,5000,t=>t),[]);assert.equal(l.waiting,true);
  assert.deepEqual(run(l,1000,()=>30),['resumed']);assert.equal(l.waiting,false);
});
test('a player who stays away ends the match once',()=>{
  const l=new LinkHealth();assert.deepEqual(run(l,LINK.graceMs+5000,t=>t),['lost']);assert.equal(l.waiting,false);
});
test('repeated dropouts cannot pause a match for ever',()=>{
  const l=new LinkHealth();let lost=0;for(let i=0;i<10&&!lost;i++){lost=run(l,10000,()=>5000).includes('lost');run(l,100,()=>0);}
  assert.ok(lost);l.clear();assert.equal(l.leftMs,LINK.graceMs);
});
test('waking a sleeping tab does not end the match at once',()=>{
  const l=new LinkHealth();assert.equal(l.update({active:true,quietMs:60000,frameMs:60000}),'');assert.equal(l.waiting,true);
});
test('nothing is paused in the lobby or after the match',()=>{
  const l=new LinkHealth();assert.equal(l.update({active:false,quietMs:9e9,frameMs:20}),'');assert.equal(l.waiting,false);
});
test('the game page has no other connection timeout',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.match(html,/link\.waiting\?\(\)=>\{\}:/);assert.doesNotMatch(html,/lastReceived>4500|snap\.arrival>3500/);
});
