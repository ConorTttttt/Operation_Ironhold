/* The war around the map is the same for everyone in a match, and nobody can take it for part of the match. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const W=require('./war-schedule.js'),Maps=require('./maps.js'),game=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(game,f),'utf8');

test('everyone in a room gets the same, however their clocks are cut up',()=>{
  for(const {id} of Maps.LIST){
    const whole=W.between(id,'room-1',0,600),bits=[];assert.ok(whole.length>40,id);
    for(let t=0;t<600;){const to=Math.min(600,t+.01+(t*7919%13)/60);bits.push(...W.between(id,'room-1',t,to));t=to;}
    assert.deepEqual(bits,whole);assert.notDeepEqual(W.between(id,'room-2',0,600),whole);
  }
});
test('no map is ever quiet for long, and none is a racket',()=>{
  for(const {id} of Maps.LIST)for(const room of ['a','b','c']){
    const all=W.between(id,room,0,900);let was=0;for(const e of all){assert.ok(e.at-was<40,`${id}: ${e.at-was} s`);was=e.at;}
    assert.ok(all.length<900/3,id);
  }
});
test('with guards to sneak past there are no shots or alarms that are not real',()=>{
  for(const {id} of Maps.LIST)for(const e of W.between(id,'a',0,900,{sneaking:true}))assert.ok(!W.MEANS_SOMETHING.includes(e.kind));
  assert.match(read('index.html'),/sneaking:\(\)=>stealth\.on/);
});
test('everything stays well outside the map, and only what flies comes over it',()=>{
  for(const k in W.FAR)if(!['heli','jet'].includes(k))assert.ok(W.FAR[k][0]>=45);
  for(const k of ['guns','boom','shell','bolt'])assert.ok(W.FAR[k][0]>=300,k);
});
test('lightning flashes at most twice and is soon over; the lamps never go out',()=>{
  let up=0,was=0,rising=false;for(let s=0;s<3;s+=.005){const v=W.strike(s);assert.ok(v>=0&&v<=1);if(v>was+1e-9&&!rising){up++;rising=true;}if(v<was)rising=false;was=v;}
  assert.equal(up,2);assert.equal(W.strike(1.5),0);
  for(let s=-1;s<3;s+=.01)assert.ok(W.dip(s)>=.4&&W.dip(s)<=1);
});
test('every sound is there, and distant shots stay far below the quietest real gun',()=>{
  const war=read('assets/war/war.js'),loud=Object.fromEntries([...war.match(/const LOUD = \{(.*)\};/)[1].matchAll(/(\w+):([.\d]+)/g)].map(m=>[m[1],+m[2]]));
  const files=Object.fromEntries([...war.match(/const FILES = \{(.*)\};/)[1].matchAll(/(\w+):\[([^\]]*)\]/g)].map(m=>[m[1],m[2].match(/\w+/g)]));
  for(const kinds of Object.values(W.PLACES))for(const k in kinds){assert.ok(loud[k]>0,k);for(const f of files[k]||[k])assert.ok(fs.existsSync(path.join(game,'audio/war',f+'.flac')),f);}
  for(const f of ['rain_open','rain_roof'])assert.ok(fs.existsSync(path.join(game,'audio/war',f+'.flac')));
  /* a pistol 80 m off and behind a wall is let through at .145, and the distant shots are duller as well */
  assert.ok(loud.guns*1.25<.145/3);
});
test('the rain is the same at every graphics level',()=>{
  const rain=read('assets/war/rain.js');assert.match(rain,/frame\(extras\)\{ eye\.value\.copy\(camera\.position\); splash\.visible = extras; \}/);assert.ok(!/graphics\./.test(rain));
});
