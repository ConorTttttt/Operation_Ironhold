'use strict';
/* Entry point inside the packaged app. Unpacks the game next to the player's
 * other app data, then runs it from there. Only files that are missing or
 * different are written, so later starts are quick and a file cannot go stale.
 */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib'),{createHash}=require('node:crypto');
const {createRequire}=require('node:module'),sea=require('node:sea');
const manifest=JSON.parse(sea.getAsset('manifest.json','utf8'));
const base=process.platform==='win32'?process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local')
  :process.env.XDG_DATA_HOME||path.join(os.homedir(),'.local','share');
const dir=path.join(base,'Ironhold',manifest.build);
try{
  const same=(data,sha256)=>createHash('sha256').update(data).digest('hex')===sha256;
  for(const {path:f,sha256,packed} of manifest.files){
    const to=path.join(dir,...f.split('/'));
    let old=null;try{old=fs.readFileSync(to);}catch{}
    if(!old||!same(old,sha256)){
      const raw=Buffer.from(sea.getRawAsset(f)),data=packed?zlib.gunzipSync(raw):raw;
      fs.mkdirSync(path.dirname(to),{recursive:true});
      const tmp=`${to}.${process.pid}`;fs.writeFileSync(tmp,data);fs.renameSync(tmp,to);
    }
    if(f===manifest.driver&&process.platform!=='win32')fs.chmodSync(to,0o755);
  }
  // The sidecar looks for this folder to refuse the test drivers kept in it.
  fs.mkdirSync(path.join(dir,'game/network/moq/fixtures'),{recursive:true});
}catch(e){
  console.error(`Ironhold could not unpack to ${dir}\n${e.message}`);
  if(process.platform==='win32')setTimeout(()=>{},60000); // keep the window readable
  process.exitCode=1;return;
}
createRequire(path.join(dir,'launcher','app.cjs'))('./app.cjs').main({
  game:path.join(dir,'game'),driver:path.join(dir,...manifest.driver.split('/')),
  build:manifest.build,data:path.join(base,'Ironhold')});
