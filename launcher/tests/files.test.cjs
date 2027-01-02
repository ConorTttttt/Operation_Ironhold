'use strict';
/* Every sound, model and picture of the game is in the app, and the app hands it to the page. */
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {sourceFiles,GAME}=require('../files.cjs'),{createApp}=require('../app.cjs');
const root=path.resolve(__dirname,'../..'),game=path.join(root,GAME);
const media=['audio','assets'].flatMap(d=>fs.readdirSync(path.join(game,d),{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
  .map(e=>path.relative(game,path.join(e.parentPath,e.name)).split(path.sep).join('/')));

test('the app holds every sound, model and picture, in whatever folder it is',()=>{
  const packed=new Set(sourceFiles(root).map(f=>f.path));
  assert.ok(media.some(f=>f.startsWith('audio/war/')));
  assert.deepEqual(media.filter(f=>!packed.has('game/'+f)),[]);
});
test('and gives each of them to the page',async t=>{
  const data=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-files-'));
  const app=await createApp({game,driver:__filename,build:'test',data,three:null,log(){}});
  t.after(()=>{app.close();fs.rmSync(data,{recursive:true,force:true});});
  const agent=new http.Agent({keepAlive:true,maxSockets:8});t.after(()=>agent.destroy());
  const status=f=>new Promise((ok,no)=>http.get(new URL('/'+f,app.url),{agent},r=>{r.resume();r.on('end',()=>ok(r.statusCode));}).on('error',no));
  const got=await Promise.all(media.map(async f=>[f,await status(f)]));
  assert.deepEqual(got.filter(([,s])=>s!==200),[]);
});
