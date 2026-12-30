/* Shots fired where the player aimed, hits shown at once, and resolution that
   follows the monitor. Runs the page's own code where it can be lifted out. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {HitHistory,ShotAuthority,pelletDirections}=require('./hit-authority.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
test('the page draws the very bullets the host fires',()=>{
  const eye={x:0,y:1.6,z:0},len=Math.hypot(.3,.1,1),aim={x:.3/len,y:.1/len,z:-1/len};
  for(const [pellets,spread] of [[1,.02],[9,.06]]){
    const history=new HitHistory({maxHistoryTicks:18}),host=new ShotAuthority({history,mode:'pvp',tickRate:60,maxRewindTicks:15,
      weapons:[{id:'w',rpm:600,range:50,damage:1,headMult:2,pellets,magSize:30,spreadRadians:spread}]});host.admit('a','p2','w');
    for(let seq=1;seq<8;seq++){const tick=seq*20;
      history.record(tick,[{id:'p2',kind:'player',team:'x',alive:true,eye,hitboxes:[{part:'body',center:{x:0,y:1,z:0},half:{x:.3,y:.3,z:.3}}]}]);
      const shot=host.receive('a',{seq,aim},{nowTick:tick,spreadRadians:spread}),dirs=pelletDirections({seq,playerId:'p2',aim,spread,pellets});
      assert.equal(shot.pellets.length,pellets);
      shot.pellets.forEach((p,i)=>{for(const k of ['x','y','z'])assert.ok(Math.abs(p.end[k]-(eye[k]+dirs[i][k]*50))<1e-9);});}
  }
});
test('a click fires with the aim and the picture from the moment it was pressed',()=>{
  assert.match(html,/clickAim \|\|= \{dx:mouseDX, dy:mouseDY, shown:localMP\?\.shown\(\)\}/);
  const code=html.match(/const click = clickAim; clickAim = null;[\s\S]*?\n  \}\n/)[0];
  const run=new Function('mouseDX','mouseDY','clickAim','player',`const PI=Math.PI,SENS=.002,sensScale=1,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    ${code} return {yaw:player.yaw-mouseDX*SENS+clickYaw,pitch:clamp(player.pitch-mouseDY*SENS,-PI/2+.02,PI/2-.02)+clickPitch};`);
  const at=run(300,-50,{dx:100,dy:-20},{yaw:1,pitch:.2});
  assert.ok(Math.abs(at.yaw-(1-.2))<1e-12);assert.ok(Math.abs(at.pitch-(.2+.04))<1e-12);
  assert.ok(Math.abs(run(300,-50,null,{yaw:1,pitch:.2}).yaw-.4)<1e-12,'no click: the newest aim');
  assert.ok(Math.abs(run(0,-900,{dx:0,dy:0},{yaw:0,pitch:.5}).pitch-.5)<1e-12,'also when looking hits its limit');
});
/** The page's own adaptive(), with frame times from a pretend graphics card. `draw` is what the page's drawing timer would say. */
function resolution({hz,cost,secs=60,draw,start=0,steps=[1,.88,.76,.64,.55]}){
  const a=html.indexOf('const adaptive = (()=>{'),b=html.indexOf('})();',a)+5;
  return new Function('displayMs','frameMs','secs','drawMs','SCALE_STEPS','scaleIdx',`let renderScale=SCALE_STEPS[scaleIdx],changes=0,t=0;const at=[];
    const allocTargets=()=>{changes++;};${html.slice(a,b)}
    while(t<secs){const d=frameMs(renderScale,t)/1000;adaptive(d,drawMs?drawMs(renderScale,t):null);t+=d;at.push(renderScale);}
    return {scale:renderScale,changes,typical:at.slice().sort()[at.length>>1],after:s=>at[Math.floor(at.length*s/t)]};`)(
      1000/hz,(s,t)=>Math.ceil(cost(s,t)*hz/1000-1e-9)*1000/hz,secs,draw,steps,start);
}
test('resolution drops until the frame rate matches the monitor',()=>{
  assert.equal(resolution({hz:60,cost:()=>5}).changes,0);
  assert.equal(resolution({hz:144,cost:()=>5}).changes,0);
  // One step isn't enough to reach the next refresh here; two are.
  assert.equal(resolution({hz:60,cost:s=>4+18*s*s}).typical,.76);
  assert.equal(resolution({hz:144,cost:s=>1+8*s*s}).typical,.76);
});
test('a busy processor does not make the picture blurry',()=>{
  const r=resolution({hz:144,cost:()=>12});assert.equal(r.scale,1);assert.ok(r.changes<=3);
});
test('sharpness comes back after a heavy moment, also with vsync',()=>{
  for(const hz of [60,144])assert.equal(resolution({hz,cost:(s,t)=>t<10?4+14.5*s*s:4,secs:120}).scale,1);
});
test('a steady load is not disturbed by many attempts to sharpen',()=>{
  const r=resolution({hz:60,cost:s=>4+14.5*s*s,secs:300});assert.equal(r.typical,.88);assert.ok(r.changes<=9,`${r.changes}`);
});
test('the end screen counts confirmed hits once a shot, and headshots that killed',()=>{
  const code=html.match(/  function countHit\([\s\S]*?\n  \}\n/)[0];
  const G={hits:0,headshots:0},count=new Function('G','countedHits',code+'return countHit;')(G,new Set());
  for(let pellet=0;pellet<9;pellet++)count({seq:1,part:'body',killed:pellet===8}); // a shotgun blast
  count({seq:2,part:'head',killed:false});count({seq:3,part:'head',killed:true});
  assert.deepEqual(G,{hits:3,headshots:1});
});
test('a 30 Hz display is not mistaken for slow drawing',()=>{
  assert.equal(resolution({hz:30,cost:()=>12}).changes,0);
  const cost=s=>4+16*s*s,r=resolution({hz:30,cost,draw:cost,start:2});   // starts low, has room, climbs
  assert.equal(r.scale,1);assert.equal(r.after(15),1);
});
test('the resolution goes as low as 60 fps needs, past steps that show nothing under vsync',()=>{
  const cost=s=>3+34*s*s;                                               // only the 0.55 step fits 16.7 ms
  assert.equal(resolution({hz:60,cost}).typical,.55);
  assert.equal(resolution({hz:60,cost,draw:cost}).typical,.55);
});
test('regular missed frames count as slow even when the typical frame is on time',()=>{
  let n=0;const cost=s=>s>.9&&++n%5===0?20:10;
  assert.equal(resolution({hz:60,cost}).typical,.88);
  n=0;assert.equal(resolution({hz:60,cost:()=>++n%40===0?40:10}).changes,0,'a rare hitch costs nothing');
});
test('slow scripts with an idle graphics card never blur the picture',()=>{
  assert.equal(resolution({hz:60,cost:()=>30,draw:()=>5}).changes,0);
});
test('the display rate is corrected in play but never by load',()=>{
  const cut=(from,to)=>{const a=html.indexOf(from);return html.slice(a,html.indexOf(to,a)+to.length);};
  const run=(start,gap,draw,script=2)=>new Function('gap','draw','script',`let displayMs=${start};${cut('const REFRESH_RATES','return hz ? 1000/hz : ms;\n};')}
    ${cut('const watchDisplay','})();')} for(let i=0;i<400;i++)watchDisplay(gap(i),draw,script);return Math.round(1000/displayMs);`)(gap,draw,script);
  assert.equal(run(1000/60,()=>33.3,8),30);
  assert.equal(run(1000/30,()=>16.7,8),60);
  assert.equal(run(1000/60,()=>33.3,20),60,'the graphics card is what is slow');
  assert.equal(run(1000/60,()=>33.3,8,25),60,'the script is what is slow');
  assert.equal(run(1000/60,()=>33.3,null),60,'no timer, no guess');
  assert.equal(run(1000/60,i=>i%2?8:25,8),60,'uneven frames');
});
test('merged geometry keeps vertex colours, which would otherwise draw black',()=>{
  const a=html.indexOf('function mergeGeoms('),src=html.slice(a,html.indexOf('\n}\n',a)+2);
  class G{constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}computeBoundingSphere(){}}
  const merge=new Function('THREE',src+'return mergeGeoms;')({BufferGeometry:G,BufferAttribute:function(array,size){this.array=array;this.count=array.length/size;}});
  const g=(c,colour)=>({attributes:{position:{array:new Float32Array(9),count:3},...(colour&&{color:{array:new Float32Array(9).fill(c)}})}});
  assert.deepEqual([...merge([g(.5,true),g(0,false)]).attributes.color.array],[...Array(9).fill(.5),...Array(9).fill(1)]);
  assert.equal(merge([g(0,false)]).attributes.color,undefined);
});
