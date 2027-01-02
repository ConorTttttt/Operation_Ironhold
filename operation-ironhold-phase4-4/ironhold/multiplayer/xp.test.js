'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const X=require('./xp.js'),Modes=require('./modes.js');
const receipt=(o={})=>({id:'match-0001',xp:500,matches:1,wins:1,kills:4,heads:1,secs:180,best:{kills:4,streak:3,shot:40,heads:1,score:500},...o});
const memory=(kept={})=>({kept,getItem:k=>kept[k]??null,setItem(k,v){kept[k]=v;}});

test('levels take more XP one after the other, up to a limit, and ranks follow them',()=>{
  a.deepEqual(X.levelAt(0),{level:1,into:0,need:X.need(1)});
  a.equal(X.levelAt(X.need(1)-1).level,1);a.equal(X.levelAt(X.need(1)).level,2);
  for(let l=1;l<60;l++)a.ok(X.need(l+1)>=X.need(l));
  a.equal(X.rankOf(1),'Recruit');a.equal(X.rankOf(3),'Private');a.equal(X.rankOf(5),'Private');a.equal(X.rankOf(200),'General');
});
test('the bar fills through each level on the way',()=>{
  const steps=X.climb(X.need(1)/2,X.need(1)+X.need(2)+10);
  a.deepEqual(steps.map(s=>[s.level,s.from,s.up]),[[1,.5,true],[2,0,true],[3,0,false]]);a.equal(steps[2].to,10/X.need(3));
  a.deepEqual(X.climb(100,100).length,1);
});
test('kills, headshots, assists and quick kills add up to the total of the breakdown',()=>{
  const said=[],t=new X.Tally({me:'p1',said:l=>said.push(...l)});
  t.kill({by:'p1',target:'p2',head:true,far:41.6,now:0});
  t.kill({by:'p1',target:'p2',head:true,far:41.6,now:20});                                    // told twice
  t.kill({by:'p1',target:'p3',kind:'bot',now:1500,call:{quick:2,run:0,title:'DOUBLE KILL'}});
  t.hit('p2',5000);t.kill({by:'p4',target:'p2',now:6000});t.hit('p3',6000);t.kill({by:'p4',target:'p3',now:30000});  // the second hit was long ago
  a.equal(t.total,100+25+50+25+50);a.deepEqual(said.map(s=>s.text),['KILL','HEADSHOT','BOT DOWN','DOUBLE KILL','ASSIST']);
  t.finish({win:true,secs:120,rivals:true});
  a.equal(t.breakdown().reduce((n,r)=>n+r.points,0),t.total);
  const r=t.receipt('match-0002');a.ok(X.validReceipt(r));a.equal(r.xp,t.total);a.deepEqual(r.best,{kills:2,streak:2,shot:42,heads:1,score:t.total});
  const w=t.awards(['p1','p2','p3','p4']);a.deepEqual([w.best.id,w.far.id,w.heads.id],['p4','p1','p1']);
});
test('your own grenade and your death give nothing, and a run ends with a death',()=>{
  const t=new X.Tally({me:'p1'});t.kill({by:'p1',target:'p3',now:0});t.kill({by:'p1',target:'p1',now:5000});t.kill({by:'p1',target:'p3',now:9000});
  a.equal(t.total,200);a.equal(t.best,1);t.hit('p2',9000);t.died('p2');t.kill({by:'p3',target:'p2',now:9500});a.equal(t.total,200);
});
test('a match that is over at once is worth next to nothing, and bots less than people',()=>{
  const xp=o=>{const t=new X.Tally({me:'p1'});t.finish(o);return t.total;};
  a.ok(xp({win:true,secs:3,rivals:true})<=15);a.ok(xp({win:true,secs:180})<xp({win:true,secs:180,rivals:true}));a.equal(xp({secs:undefined}),0);
  a.equal(xp({win:true,secs:600,mission:500}),800);a.equal(xp({win:false,secs:600,mission:500}),300);
});

const ids=['p1','p2','p3','p4'],teams={p1:0,p2:0,p3:1,p4:1},up=Object.fromEntries(ids.map(id=>[id,{alive:true,x:0,y:0,z:0}]));
const charge=(o={})=>({r:1,atk:0,ph:'fight',out:[],won:[0,0],...o});
const run=(rules,views)=>{const w=new X.Watch(Modes);return views.map(v=>w.step({rules,ids,teams,players:up,...v}).map(e=>e.id+' '+e.key));};
test('planting, making safe and saving a round alone',()=>{
  const got=run('charge',[{play:charge()},{play:charge({do:['p2',170]})},{play:charge({ph:'set',out:['p2']})},
    {play:charge({ph:'set',out:['p2'],do:['p3',290]})},{play:charge({ph:'rest',out:['p2'],won:[0,1],last:[1,'safe']})}]);
  a.deepEqual(got,[[],[],['p2 plant'],[],['p3 defuse','p3 round','p4 round']]);
  const alone=run('charge',[{play:charge()},{play:charge({out:['p2']})},{play:charge({ph:'rest',out:['p2','p3','p4'],won:[1,0],last:[0,'down']})}]);
  a.deepEqual(alone[2],['p1 round','p2 round','p1 clutch']);
});
test('carrying the case home, standing on the point and bringing down the hunted',()=>{
  a.deepEqual(run('case',[{play:{won:[0,0],who:'p4'}},{play:{won:[0,1],last:'p4'}}])[1],['p3 carried','p4 carry']);
  const hold=t=>({play:{at:[0,0],who:0,t:[t,0]},players:{...up,p2:{alive:true,x:9,y:0,z:0}}});
  a.deepEqual(run('hold',Array.from({length:7},(_,i)=>hold(i*60))).flat(),['p1 hold']);
  a.deepEqual(run('hunted',[{play:{hunted:'p3',points:{p1:0,p3:2}}},{play:{hunted:'p1',points:{p1:1,p3:2}}}])[1],['p1 hunted']);
  a.deepEqual(run('hunted',[{play:{hunted:null,points:{p1:0}}},{play:{hunted:'p1',points:{p1:1}}}])[1],[]);
});
test('a wave beaten brings back whoever was down, and a target counts for everyone',()=>{
  const two={ids:['p1','p2'],teams:null},got=run('survival',[{...two,survival:{wave:4,left:1},players:{p1:{alive:true},p2:{alive:false}}},{...two,survival:{wave:4,left:0,next:900},players:{p1:{alive:true},p2:{alive:true}}}]);
  a.deepEqual(got[1],['p1 wave','p1 back']);
  a.deepEqual(run('raid',[{...two,play:{c:[0,0],do:['p2',149]}},{...two,play:{c:[1,0]}}])[1],['p1 helped','p2 target']);
});

test('the same match never counts twice, and the first one sets no record',()=>{
  const r=receipt(),p=X.add(X.fresh(),r);a.ok(X.valid(p));a.equal(p.xp,500);a.equal(X.add(p,r),p);a.deepEqual(X.records(X.fresh(),r),[]);
  a.deepEqual(X.records(p,receipt({id:'match-0003',best:{...r.best,shot:60}})),['shot']);
  for(const bad of [{xp:-1},{xp:1.5},{xp:1e9},{id:'../../x'},{best:null}])a.equal(X.validReceipt(receipt(bad)),false);
});
test('a match that could not reach the app is sent the next time',async()=>{
  let there=X.fresh(),on=false;const ask=async r=>{if(!on)throw Error('closed');if(r)there=X.add(there,r);return there;};
  const local=memory(),s=new X.Store({local,ask});const c=s.add(receipt());a.equal(c.after.xp,500);await new Promise(setImmediate);
  a.equal(there.xp,0);a.equal(s.progress.xp,500);
  on=true;const later=new X.Store({local,ask});a.equal(later.progress.xp,500);await later.load();
  a.equal(there.xp,500);a.equal(later.progress.xp,500);a.equal(later.waiting.length,0);
});
test('a browser that remembers nothing gets everything from the app, and a page without the app still keeps it',async()=>{
  const there=X.add(X.fresh(),receipt()),s=new X.Store({local:memory(),ask:async()=>there});await s.load();a.equal(s.progress.xp,500);
  const local=memory();new X.Store({local}).add(receipt());a.equal(new X.Store({local}).progress.xp,500);
  a.equal(new X.Store({local:memory({'ironhold.progress.v1':'{"xp":"lots"}'})}).progress.xp,0);
});
