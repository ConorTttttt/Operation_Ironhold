'use strict';
/* The game files the app ships, and one fingerprint for all of them. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const GAME='operation-ironhold-phase4-4/ironhold';
const THREE={path:'vendor/three.min.js',url:'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  sha256:'9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2'};
const sha256=b=>crypto.createHash('sha256').update(b).digest('hex');

/** [{path: where it goes in the app, from: where it is in the repository}] */
function sourceFiles(root){
  const out=[];
  const add=(dir,ok,to=dir)=>{for(const f of fs.readdirSync(path.join(root,dir)).sort())
    if(ok(f))out.push({path:`${to}/${f}`,from:path.join(root,dir,f)});};
  const code=f=>/\.c?js$/.test(f)&&!/\.test\./.test(f);
  out.push({path:'game/index.html',from:path.join(root,GAME,'index.html')});
  add(`${GAME}/multiplayer`,code,'game/multiplayer');
  add(`${GAME}/audio`,f=>/\.(flac|md)$/.test(f),'game/audio');
  add(`${GAME}/network`,code,'game/network');
  add(`${GAME}/network/moq`,code,'game/network/moq');
  // The Game Hub build has a three.js of its own; the app ships the one in THREE.
  add(`${GAME}/vendor`,f=>code(f)&&!f.startsWith('three-'),'game/vendor');
  // Models and pictures, in whatever folders they are kept.
  const assets=dir=>{for(const e of fs.readdirSync(path.join(root,GAME,dir),{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1)){
    const at=`${dir}/${e.name}`;if(e.isDirectory())assets(at);else out.push({path:'game/'+at,from:path.join(root,GAME,at)});}};
  assets('assets');
  add('launcher',f=>['app.cjs','pairing.cjs','quality.cjs','files.cjs','page.html'].includes(f),'launcher');
  return out;
}
/** Same text whether Git checked the files out with Windows line endings or not. */
function fingerprint(entries){
  return sha256(JSON.stringify(entries.map(e=>[e.path,sha256(e.data)]).sort((a,b)=>a[0]<b[0]?-1:1))).slice(0,16);
}
module.exports={GAME,THREE,sourceFiles,fingerprint,sha256};
