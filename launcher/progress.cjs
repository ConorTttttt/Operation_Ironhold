'use strict';
/* The player's XP and personal bests, in one small file beside the log. It is outside the folder of any one
 * version, so a new download finds it too, and it doesn't matter which address or browser the game was opened with.
 */
const fs=require('node:fs'),path=require('node:path');
function createProgress({dir,XP,note=()=>{}}){
  const file=path.join(dir,'progress.json'),spare=file+'.old';
  const look=f=>{try{const p=JSON.parse(fs.readFileSync(f,'utf8'));return XP.valid(p)?p:null;}catch{return null;}};
  /** From the disk each time, as another copy of the game may be running on this PC. */
  const read=()=>look(file)||look(spare)||XP.fresh();
  function write(p){
    fs.mkdirSync(dir,{recursive:true});
    if(look(file))fs.copyFileSync(file,spare);
    // Written beside it and then put in its place, so that losing power halfway leaves the old one.
    const tmp=`${file}.${process.pid}`,f=fs.openSync(tmp,'w');
    try{fs.writeSync(f,JSON.stringify(p));fs.fsyncSync(f);}finally{fs.closeSync(f);}
    fs.renameSync(tmp,file);
  }
  return {file,read,
    /** One match's receipt. Returns the progress with it, or null if it makes no sense or can't be saved: the page then keeps it for later. */
    add(receipt){
      if(!XP.validReceipt(receipt))return null;
      const before=read(),after=XP.add(before,receipt);
      if(after!==before)try{write(after);}catch(e){note('Could not save progress: '+e.message);return null;}
      return after;
    }};
}
module.exports={createProgress};
