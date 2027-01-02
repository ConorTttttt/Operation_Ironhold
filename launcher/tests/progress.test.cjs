'use strict';
/* XP is still there after a restart, in another version, at another address and when the file is damaged. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {GAME}=require('../files.cjs'),{createApp}=require('../app.cjs'),{createProgress}=require('../progress.cjs');
const game=path.resolve(__dirname,'../..',GAME),XP=require(path.join(game,'multiplayer/xp.js'));
const receipt=(id,xp=500)=>({id,xp,matches:1,wins:0,kills:3,heads:1,secs:60,best:{kills:3,streak:2,shot:20,heads:1,score:xp}});
const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-progress-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const ask=(app,where,{method='GET',key='',body}={})=>new Promise((ok,no)=>{const q=http.request(new URL(where,app.url),{method,agent:false,headers:{'x-ironhold':key}},r=>{
  let text='';r.setEncoding('utf8').on('data',d=>{text+=d;}).on('end',()=>ok([r.statusCode,text]));}).on('error',no);q.end(body);});
async function page(app){
  const token=/name="ironhold-app" content="([\w-]{20,})"/.exec((await ask(app,'index.html?menu=1'))[1])[1];
  return async(r,key=token)=>{const [status,text]=await ask(app,'api/progress',{key,...(r&&{method:'POST',body:JSON.stringify(r)})});return [status,JSON.parse(text)];};
}
test('XP is kept through a restart, a new version and another port',async t=>{
  const data=temp(t),start=build=>createApp({game,driver:__filename,build,data,three:null,log(){}});
  const first=await start('one'),says=await page(first);
  assert.equal((await says())[1].xp,0);assert.equal((await says(receipt('match-0001')))[1].xp,500);assert.equal((await says(receipt('match-0001')))[1].xp,500);
  assert.equal((await says({...receipt('match-0002'),xp:-5}))[0],400);assert.equal((await says(null,'wrong'))[0],403);
  // A second copy while the first still has its port: another address, and the same progress.
  const second=await start('two');t.after(()=>second.close());assert.notEqual(second.url,first.url);
  const other=await page(second);assert.equal((await other())[1].xp,500);assert.equal((await other(receipt('match-0003',70)))[1].xp,570);
  assert.equal((await says(receipt('match-0004',30)))[1].xp,600);first.close();
  const third=await start('three');t.after(()=>third.close());assert.equal((await(await page(third))())[1].xp,600);
});
test('a damaged file falls back to the one before it',t=>{
  const dir=temp(t),p=createProgress({dir,XP});p.add(receipt('match-0001'));p.add(receipt('match-0002'));assert.equal(p.read().xp,1000);
  fs.writeFileSync(p.file,'{"v":1,"xp":10');assert.equal(p.read().xp,500);assert.equal(p.add(receipt('match-0003')).xp,1000);assert.equal(p.read().xp,1000);
});
test('a folder that cannot be written to says so instead of losing the match',t=>{
  const dir=temp(t),notes=[],blocked=path.join(dir,'file');fs.writeFileSync(blocked,'');
  assert.equal(createProgress({dir:blocked,XP,note:m=>notes.push(m)}).add(receipt('match-0001')),null);assert.equal(notes.length,1);
});
test('copies that start at the same moment each get a port',async t=>{
  const apps=await Promise.all([1,2,3].map(()=>createApp({game,driver:__filename,build:'x',data:temp(t),three:null,log(){}})));
  for(const a of apps)t.after(()=>a.close());assert.equal(new Set(apps.map(a=>a.url)).size,3);
});
