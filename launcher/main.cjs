'use strict';
/* Entry point inside the packaged app. Unpacks the game next to the player's
 * other app data, then runs it from there. Only files that are missing or
 * different are written, so later starts are quick and a file cannot go stale.
 */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createRequire}=require('node:module'),sea=require('node:sea');
const manifest=JSON.parse(sea.getAsset('manifest.json','utf8'));
const base=process.platform==='win32'?process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local')
  :process.env.XDG_DATA_HOME||path.join(os.homedir(),'.local','share');
const dir=path.join(base,'Ironhold',manifest.build);
try{
  for(const f of manifest.files){
    const to=path.join(dir,...f.split('/')),data=Buffer.from(sea.getRawAsset(f));
    let old=null;try{old=fs.readFileSync(to);}catch{}
    if(!old||!old.equals(data)){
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
