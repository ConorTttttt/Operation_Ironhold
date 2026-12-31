/* The guns a player can choose besides the four standard ones. Everything about a new
 * gun is here: its name, how it plays, how it sounds and how it is held. To change one,
 * edit it here; to swap its looks, replace assets/weapons/<file>_fp.glb and _world.glb.
 *
 * The standard guns are numbers 0 to 3 and these follow, so add new ones at the end.
 * `slot` is the key it goes on: 0 rifle, 1 shotgun, 2 pistol, 3 sniper. The host and
 * every player must have the same list.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdArsenal=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* model: where the gun is held. far: how far from the eye when aiming. cues: how far
   * through the reload each sound comes. left and right: when a hand is off its usual
   * grip, in seconds into the clip. grips are poses in hands_fp.glb. */
  const LONG={cycle:'Fire',hip:[.150,-.165,-.560],rot:[-.030,.150,.060],cues:[.14,.55,.77],
    left:{Reload:['mag',.06,.32,1.60,1.90]},right:{Reload:['bolt',1.68,1.92,2.13,2.42]}};
  const SHORT={cycle:'Fire',hip:[.100,-.088,-.440],rot:[-.020,.110,.050],cues:[.10,.52,.80],
    elbows:[[.55,-.86,-.14],[.18,-.94,-.14]],left:{Reload:['mag',.06,.46,.96,1.18]}};
  /* handling: whose magazine and bolt sounds it uses, and how fast they are played: below 1 is heavier. */
  const NEW_GUNS=[
    {id:'wr62',slot:0,name:'WR-62 WALNUT',blurb:'Hits harder, kicks harder, 20 rounds',
      sound:'wr62',volume:.8,handling:'rifle',handlingRate:.88,
      magSize:20,reserve:140,maxReserve:140,damage:39,headMult:1.8,rpm:540,auto:true,semiToggle:true,pellets:1,
      spreadBase:.0050,spreadMax:.058,spreadShot:.0086,spreadRecover:.075,moveSpread:.012,airSpread:.024,crouchMult:.60,
      recoilKick:.050,recoilRot:.075,camPitch:.0190,camYaw:.0064,fovKick:.80,
      reloadTime:2.55,drawTime:.62,shakeAmt:.24,range:150,falloffStart:32,falloffRange:60,falloffMin:.60,
      adsFov:42,adsSpread:.36,adsTime:.24,noise:40,shellBig:false,
      model:{...LONG,file:'wr62_rifle',grips:'wr62',far:.50}},
    {id:'ds12',slot:1,name:'DS-12 DRUM',blurb:'No pump and 12 shells, but two shots to kill',
      sound:'ds12',volume:.98,handling:'rifle',handlingRate:.80,
      magSize:12,reserve:48,maxReserve:48,damage:10,headMult:1.6,rpm:170,auto:false,semiToggle:false,pellets:9,
      spreadBase:.058,spreadMax:.095,spreadShot:.012,spreadRecover:.10,moveSpread:.012,airSpread:.022,crouchMult:.80,
      recoilKick:.085,recoilRot:.120,camPitch:.030,camYaw:.010,fovKick:1.8,
      reloadTime:2.90,drawTime:.78,shakeAmt:.50,range:60,falloffStart:7,falloffRange:16,falloffMin:.20,
      adsFov:60,adsSpread:.75,adsTime:.24,noise:40,shellBig:true,flash:1.5,
      model:{...LONG,file:'ds12_shotgun',grips:'ds12',far:.50}},
    {id:'h50',slot:2,name:'H-50 HAMMER',blurb:'Three hits to kill, 7 rounds, big kick',
      sound:'h50',volume:.84,handling:'pistol',handlingRate:.82,
      magSize:7,reserve:42,maxReserve:42,damage:60,headMult:1.8,rpm:185,auto:false,semiToggle:false,pellets:1,
      spreadBase:.0026,spreadMax:.044,spreadShot:.0190,spreadRecover:.070,moveSpread:.012,airSpread:.024,crouchMult:.55,
      recoilKick:.090,recoilRot:.170,camPitch:.044,camYaw:.010,fovKick:1.7,
      reloadTime:1.80,drawTime:.42,shakeAmt:.42,range:130,falloffStart:30,falloffRange:50,falloffMin:.60,
      adsFov:48,adsSpread:.34,adsTime:.24,noise:38,shellBig:false,flash:1.3,
      model:{...SHORT,file:'h50_pistol',grips:'h50',far:.46}},
    {id:'q9',slot:2,name:'Q-9 WHISPER',blurb:'Quiet and steady, weaker at long range',
      sound:'q9',volume:.34,handling:'pistol',handlingRate:1.08,suppressed:true,
      magSize:17,reserve:102,maxReserve:102,damage:31,headMult:2.0,rpm:430,auto:false,semiToggle:false,pellets:1,
      spreadBase:.0018,spreadMax:.022,spreadShot:.0040,spreadRecover:.095,moveSpread:.007,airSpread:.016,crouchMult:.55,
      recoilKick:.032,recoilRot:.055,camPitch:.013,camYaw:.004,fovKick:.50,
      reloadTime:1.55,drawTime:.36,shakeAmt:.14,range:90,falloffStart:18,falloffRange:34,falloffMin:.45,
      adsFov:46,adsSpread:.30,adsTime:.20,noise:9,shellBig:false,flash:.18,
      model:{...SHORT,file:'q9_pistol',grips:'q9',far:.44}},
    {id:'sa8',slot:3,name:'SA-8 HUSH',blurb:'Quiet, fires as you click, two body shots to kill',
      sound:'sa8',volume:.46,handling:'rifle',handlingRate:.84,suppressed:true,
      magSize:10,reserve:40,maxReserve:40,damage:80,headMult:2.0,lowerMult:.75,rpm:140,auto:false,semiToggle:false,pellets:1,
      spreadBase:.100,spreadMax:.150,spreadShot:.030,spreadRecover:.30,moveSpread:.080,airSpread:.170,crouchMult:.55,
      recoilKick:.100,recoilRot:.120,camPitch:.034,camYaw:.008,fovKick:1.3,
      reloadTime:2.70,drawTime:.78,shakeAmt:.40,range:200,falloffStart:200,falloffRange:1,falloffMin:1,
      adsFov:19,adsSpread:.004,adsTime:.22,scope:true,noise:14,shellBig:true,flash:.25,
      model:{...LONG,file:'sa8_sniper',grips:'sa8',far:.42,hip:[.155,-.185,-.580],rot:[-.028,.150,.060]}}
  ];
  const STANDARD=['rifle','shotgun','pistol','sniper'],SLOTS=STANDARD.length;
  /** Every gun's id, in the order of their numbers. */
  const IDS=Object.freeze([...STANDARD,...NEW_GUNS.map(g=>g.id)]);
  const slotOf=n=>n<SLOTS?n:NEW_GUNS[n-SLOTS]?.slot;
  const DEFAULT=Object.freeze([0,1,2,3]);
  /** One gun of the right kind on each of the four keys. */
  const validPick=p=>Array.isArray(p)&&p.length===SLOTS&&p.every((n,slot)=>Number.isInteger(n)&&n>=0&&slotOf(n)===slot);
  const isDefault=p=>p.every((n,slot)=>n===slot);
  /** The number of the gun this player has in hand. Only players who changed a gun carry a list. */
  const inHand=p=>p.guns?p.guns[p.weapon]:p.weapon;
  return Object.freeze({NEW_GUNS,IDS,SLOTS,DEFAULT,slotOf,validPick,isDefault,inHand});
});
