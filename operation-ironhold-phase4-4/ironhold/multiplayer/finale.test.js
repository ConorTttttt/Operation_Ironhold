'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {FINALE,rateAt,byKill,view}=require('./finale.js'),open=()=>true;
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const far=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
test('time starts slow and is back to normal before the report',()=>{
  a.equal(rateAt(0),FINALE.slow);a.equal(rateAt(FINALE.hold),FINALE.slow);a.equal(rateAt(FINALE.seconds),1);
  for(let t=0,was=0;t<4;t+=.05){a.ok(rateAt(t)>=was);was=rateAt(t);}
});
test('a match that ran out of time or players has no last kill',()=>{
  for(const r of ['timeout','peer-left','peer-disconnected'])a.equal(byKill(r),false);
  for(const r of ['score-limit','next-kill','squad-eliminated','completed',undefined])a.equal(byKill(r),true);
});
test('the killer flies down the line of the shot, and the others start nearer',()=>{
  const body={x:0,y:0,z:0},eye={x:0,y:1.6,z:30},mine=view({body,eye,mine:true,clear:open}),other=view({body,eye,clear:open});
  a.deepEqual(mine.from,eye);a.ok(Math.abs(far(mine.to,body)-FINALE.close)<.01);
  a.ok(far(other.from,body)<10&&far(other.from,body)>far(other.to,body));
  a.ok(Math.abs(other.from.x)>2&&!other.line,'beside the bullet, not in its way');
  const narrow=view({body,eye,clear:(p,q)=>Math.abs(q.x)<1});a.ok(narrow.line&&Math.abs(narrow.to.x)<.01);
});
test('close up the killer stays put',()=>{
  const eye={x:1,y:1.6,z:0},v=view({body:{x:0,y:0,z:0},eye,mine:true,clear:open});a.deepEqual(v,{from:eye,to:eye});
});
test('with a wall in the way the camera finds an open side, or there is none',()=>{
  const body={x:0,y:0,z:0},clear=(p,q)=>q.x<1&&p.x<1,v=view({body,eye:{x:20,y:1.6,z:0},clear});
  a.ok(v.to.x<1&&v.from.x<1);
  a.equal(view({body,clear:()=>false}),null);
  a.ok(view({body,clear:open}),'nobody knows where the killer is');
});
test('the page slows its picture only once the match is over',()=>{
  const end=html.slice(html.indexOf('function endGame('));
  a.ok(end.indexOf('G.over=true')<end.indexOf('finale.start(show, win)'));
  a.match(html,/dt = finale\.step\(dt, rawFrameMs\/1000\);/);
  a.match(html,/ownDeath\.clear\(\); finale\.clear\(\); callouts\.clear\(\);/);
});
