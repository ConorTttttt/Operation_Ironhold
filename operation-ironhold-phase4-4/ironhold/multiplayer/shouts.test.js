'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Shouts=require('./shouts.js'),Items=require('./items.js'),{poseOf}=require('./stability.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const run=steps=>{const h=new Shouts.Hurt();return steps.map(([hp,s])=>h.step(hp,s*1000));};
test('someone who drops to low health shouts once, not on every hit after that',()=>
  a.deepEqual(run([[100,0],[55,1],[38,2],[20,3],[5,4]]),[false,false,true,false,false]));
test('hovering around the line stays quiet, and so does being hurt again soon after recovering',()=>{
  a.deepEqual(run([[100,0],[39,1],[41,2],[39,3],[59,4],[30,5]]),[false,true,false,false,false,false]);
  a.deepEqual(run([[100,0],[39,1],[100,12],[30,15],[100,30],[30,31]]),[false,true,false,false,false,true]);
});
test('a shot that kills is not followed by a shout, and the next life starts fresh',()=>
  a.deepEqual(run([[100,0],[0,1],[100,5],[35,40]]),[false,false,false,true]));
test('the shout starts where the heartbeat and the red screen do',()=>
  a.equal(Number(html.match(/const LOW_HEALTH = (\d+)/)[1]),Shouts.HIT.low));
test('everyone can tell who is throwing, and what',()=>{
  const pose=poseOf({weapon:0,throwAt:9,gear:Items.SMOKE},5);
  a.equal(pose.throwing,true);assert(pose.gear,['cover','hole']);assert(poseOf({},0).gear,['frag','hole']);
  function assert(gear,lines){a.deepEqual([...new Set([0,.3,.6,.99].map(n=>Shouts.forThrow(gear,()=>n)))],lines);}
});
test('there is a recording of every shout',()=>{
  const found=[...html.matchAll(/\bshout_(\w+):(\d+)/g)];a.ok(found.length>=3);
  for(const [,line,n] of found){a.ok(+n>0,line);for(let i=1;i<=n;i++)a.ok(fs.existsSync(path.join(__dirname,`../audio/shout_${line}_${i}.flac`)),line+i);}
  for(const [,line] of html.matchAll(/SFX\.shout\('(\w+)'/g))a.ok(found.some(f=>f[1]===line),line);
  for(const g of [Items.FRAG,Items.SMOKE])for(const n of [0,.99])a.ok(found.some(f=>f[1]===Shouts.forThrow(g,()=>n)));
});
