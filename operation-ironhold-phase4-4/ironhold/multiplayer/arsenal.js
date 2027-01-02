/* The guns a player can choose besides the four standard ones. Everything about a new
 * gun is here: its name, how it plays, how it sounds and how it is held. To change one,
 * edit it here; to swap its looks, replace assets/weapons/<file>_fp.glb and _world.glb.
 *
 * The standard guns are numbers 0 to 3 and these follow, so add new ones at the end.
 * `pierce` is the force its bullets have to go through cover, see materials.js, and `flesh` the
 * share of that left behind a person, 0 if the bullet stays in them.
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
   * grip, in seconds into the clip. A hand with
   * two places to go has a list of them. grips are poses in hands_fp.glb. */
  const LONG={cycle:'Fire',hip:[.150,-.165,-.560],rot:[-.030,.150,.060],cues:[.14,.55,.77],
    left:{Reload:['mag',.06,.32,1.60,1.90]},right:{Reload:['bolt',1.68,1.92,2.13,2.42]}};
  const SHORT={cycle:'Fire',hip:[.100,-.088,-.440],rot:[-.020,.110,.050],cues:[.10,.52,.80],
    elbows:[[.55,-.86,-.14],[.18,-.94,-.14]],left:{Reload:['mag',.06,.46,.96,1.18]}};
  /* the left hand goes from the magazine straight to the cocking handle */
  const LEFT_HAND={Reload:[['mag',.06,.32,1.60,1.77],['bolt',1.77,1.94,2.18,2.45]]};
  /* handling: whose magazine and bolt sounds it uses, and how fast they are played: below 1 is heavier. */
  /* Seconds to put any gun away. drawTime is how long the next one then takes to come up: a sidearm far
   * less than a rifle, and a sniper the longest. */
  const STOW=.14;
  const NEW_GUNS=[
    {id:'wr62',slot:0,name:'WR-62 WALNUT',blurb:'Hits harder, kicks harder, 20 rounds',
      sound:'wr62',volume:.8,handling:'rifle',handlingRate:.88,
      /* four shots to the chest, out to about 50 m; one of them to the head makes it three */
      magSize:20,reserve:140,maxReserve:140,damage:43,pierce:2.6,flesh:.45,headMult:1.7,rpm:540,auto:true,semiToggle:true,pellets:1,
      spreadBase:.0050,spreadMax:.058,spreadShot:.0086,spreadRecover:.075,moveSpread:.012,airSpread:.024,crouchMult:.60,
      recoilKick:.044,recoilRot:.066,camPitch:.0150,camYaw:.0050,fovKick:.80,
      reloadTime:2.35,drawTime:.68,shakeAmt:.24,range:150,falloffStart:42,falloffRange:60,falloffMin:.70,
      adsFov:42,adsSpread:.36,adsTime:.24,noise:40,casing:'battle',
      model:{...LONG,file:'wr62_rifle',grips:'wr62',far:.50}},
    {id:'ds12',slot:1,name:'DS-12 DRUM',blurb:'No pump and 12 shells, but two shots to kill',
      sound:'ds12',volume:.98,handling:'rifle',handlingRate:.80,
      /* headMult keeps nine pellets to the head just short of a kill, so it always takes two shots */
      magSize:12,reserve:48,maxReserve:48,damage:14,pierce:.6,flesh:0,headMult:1.15,rpm:170,auto:false,semiToggle:false,pellets:9,
      spreadBase:.078,spreadMax:.128,spreadShot:.012,spreadRecover:.10,moveSpread:.012,airSpread:.022,crouchMult:.80,
      recoilKick:.085,recoilRot:.120,camPitch:.030,camYaw:.010,fovKick:1.8,
      reloadTime:2.90,drawTime:.86,shakeAmt:.50,range:60,falloffStart:10,falloffRange:20,falloffMin:.20,
      adsFov:60,adsSpread:.75,adsTime:.24,noise:40,casing:'shell',flash:1.5,
      model:{...LONG,file:'ds12_shotgun',grips:'ds12',far:.50}},
    {id:'h50',slot:2,name:'H-50 HAMMER',blurb:'Three hits to kill, 7 rounds, big kick',
      sound:'h50',volume:.84,handling:'pistol',handlingRate:.82,
      magSize:7,reserve:42,maxReserve:42,damage:60,pierce:1.6,flesh:0,headMult:1.8,rpm:185,auto:false,semiToggle:false,pellets:1,
      spreadBase:.0026,spreadMax:.044,spreadShot:.0190,spreadRecover:.070,moveSpread:.012,airSpread:.024,crouchMult:.55,
      recoilKick:.090,recoilRot:.170,camPitch:.044,camYaw:.010,fovKick:1.7,
      reloadTime:1.80,drawTime:.30,shakeAmt:.42,range:130,falloffStart:30,falloffRange:50,falloffMin:.60,
      adsFov:48,adsSpread:.34,adsTime:.24,noise:38,casing:'magnum',flash:1.3,
      model:{...SHORT,file:'h50_pistol',grips:'h50',far:.46}},
    {id:'q9',slot:2,name:'Q-9 WHISPER',blurb:'Quiet and steady, weaker at long range',
      sound:'q9',volume:.34,handling:'pistol',handlingRate:1.08,suppressed:true,
      magSize:17,reserve:102,maxReserve:102,damage:31,pierce:.9,flesh:0,headMult:2.0,rpm:430,auto:false,semiToggle:false,pellets:1,
      spreadBase:.0018,spreadMax:.022,spreadShot:.0040,spreadRecover:.095,moveSpread:.007,airSpread:.016,crouchMult:.55,
      recoilKick:.032,recoilRot:.055,camPitch:.013,camYaw:.004,fovKick:.50,
      reloadTime:1.55,drawTime:.20,shakeAmt:.14,range:90,falloffStart:18,falloffRange:34,falloffMin:.45,
      adsFov:46,adsSpread:.30,adsTime:.20,noise:9,casing:'pistol',flash:.18,
      model:{...SHORT,file:'q9_pistol',grips:'q9',far:.44}},
    {id:'sa8',slot:3,name:'SA-8 HUSH',blurb:'Fires as you click, two body shots to kill',
      sound:'sa8',volume:1.15,handling:'rifle',handlingRate:.84,
      magSize:10,reserve:40,maxReserve:40,damage:80,pierce:3.6,flesh:.85,headMult:2.0,lowerMult:.75,rpm:140,auto:false,semiToggle:false,pellets:1,
      spreadBase:.100,spreadMax:.150,spreadShot:.030,spreadRecover:.30,moveSpread:.080,airSpread:.170,crouchMult:.55,
      recoilKick:.100,recoilRot:.120,camPitch:.034,camYaw:.008,fovKick:1.3,
      reloadTime:2.70,drawTime:.96,shakeAmt:.40,range:200,falloffStart:200,falloffRange:1,falloffMin:1,
      adsFov:19,adsSpread:.004,adsTime:.22,scope:true,noise:14,casing:'sniper',flash:.25,
      model:{...LONG,file:'sa8_sniper',grips:'sa8',far:.42,hip:[.155,-.185,-.580],rot:[-.028,.150,.060]}},
    /* The two submachine guns beat the rifles up close and lose to them from about 20 m. They are on the rifle's key. */
    {id:'mp5',slot:0,name:'MP5',blurb:'Quick up close, weak far away',
      sound:'mp5',volume:.66,handling:'rifle',handlingRate:1.14,
      magSize:30,reserve:210,maxReserve:210,damage:30,pierce:1,flesh:0,headMult:1.8,rpm:905,auto:true,semiToggle:true,pellets:1,
      /* rates are a hair over a whole number of pictures at 60 a second, or the game would lose one each shot */
      spreadBase:.0044,spreadMax:.040,spreadShot:.0036,spreadRecover:.085,moveSpread:.006,airSpread:.014,crouchMult:.62,
      recoilKick:.024,recoilRot:.038,camPitch:.0088,camYaw:.0036,fovKick:.40,
      reloadTime:2.00,drawTime:.40,shakeAmt:.11,range:100,falloffStart:13,falloffRange:24,falloffMin:.45,
      adsFov:48,adsSpread:.42,adsTime:.16,noise:28,casing:'pistol',flash:.7,
      model:{...LONG,file:'mp5_smg',grips:'mp5',far:.30,cues:[.14,.55,.76],left:LEFT_HAND,right:undefined}},
    {id:'uzi',slot:0,name:'UZI',blurb:'Fastest of all, for close fights',
      sound:'uzi',volume:.68,handling:'rifle',handlingRate:1.06,
      magSize:32,reserve:224,maxReserve:224,damage:26,pierce:.9,flesh:0,headMult:1.7,rpm:1210,auto:true,semiToggle:true,pellets:1,
      spreadBase:.0070,spreadMax:.062,spreadShot:.0050,spreadRecover:.090,moveSpread:.005,airSpread:.012,crouchMult:.70,
      recoilKick:.030,recoilRot:.050,camPitch:.0104,camYaw:.0062,fovKick:.45,
      reloadTime:1.85,drawTime:.34,shakeAmt:.14,range:80,falloffStart:9,falloffRange:20,falloffMin:.40,
      adsFov:54,adsSpread:.55,adsTime:.14,noise:30,casing:'pistol',flash:.9,
      model:{...LONG,file:'uzi_smg',grips:'uzi',far:.34,hip:[.145,-.155,-.500],cues:[.14,.55,.76],left:LEFT_HAND,right:undefined}},
    {id:'ar10',slot:0,name:'AR-10',blurb:'One shot a click, strong far away',
      sound:'ar10',volume:.86,handling:'rifle',handlingRate:.92,
      magSize:20,reserve:100,maxReserve:100,damage:54,pierce:2.8,flesh:.45,headMult:1.95,rpm:320,auto:false,semiToggle:false,pellets:1,
      spreadBase:.0060,spreadMax:.060,spreadShot:.0130,spreadRecover:.090,moveSpread:.016,airSpread:.030,crouchMult:.58,
      recoilKick:.058,recoilRot:.085,camPitch:.0205,camYaw:.0052,fovKick:1.0,
      reloadTime:2.40,drawTime:.72,shakeAmt:.28,range:180,falloffStart:52,falloffRange:60,falloffMin:.70,
      adsFov:36,adsSpread:.22,adsTime:.24,noise:42,casing:'battle',flash:1.1,
      model:{...LONG,file:'ar10_rifle',grips:'ar10',far:.32}}
  ];
  const STANDARD=['rifle','shotgun','pistol','sniper'],SLOTS=STANDARD.length;
  /** Every gun's id, in the order of their numbers. */
  const IDS=Object.freeze([...STANDARD,...NEW_GUNS.map(g=>g.id)]);
  /** Every gun's name and blurb, in the same order. The standard ones are written in index.html too, and a test compares them. */
  const LABELS=Object.freeze([
    {name:'M4 CARBINE',blurb:'Fast and steady, good at any range'},
    {name:'KS-12 PUMP',blurb:'One shot kills up close, then pump'},
    {name:'P-9 SIDEARM',blurb:'Quick to draw, a bit of everything'},
    {name:'SR-7 LONGBOW',blurb:'One shot kills to the chest, slow bolt'},
    ...NEW_GUNS.map(({name,blurb})=>({name,blurb}))].map(Object.freeze));
  const slotOf=n=>n<SLOTS?n:NEW_GUNS[n-SLOTS]?.slot;
  const DEFAULT=Object.freeze([0,1,2,3]);
  /** One gun of the right kind on each of the four keys. */
  const validPick=p=>Array.isArray(p)&&p.length===SLOTS&&p.every((n,slot)=>Number.isInteger(n)&&n>=0&&slotOf(n)===slot);
  const isDefault=p=>p.every((n,slot)=>n===slot);
  /** One gun for each key, none of them in `pick`: what a bot brings, so that its gun is worth taking. */
  const others=(pick,random=Math.random)=>pick.map((own,slot)=>{const list=IDS.map((_,n)=>n).filter(n=>n!==own&&slotOf(n)===slot);return list[Math.min(list.length-1,Math.floor(random()*list.length))];});

  /* Attachments. A gun has four spots and room for LIMIT attachments, one to a spot. `to`
   * sets a number or multiplies it, and `up` and `down` are what the choosing screen says.
   * What is fitted to a gun is one number: 1 for the first attachment here, 2 for the
   * second, 4 for the third and so on, added up. Add new ones at the end. */
  const QUIET=16,LIMIT=2,SPOTS=['SIGHT','MUZZLE','UNDER BARREL','MAGAZINE'];
  const times=k=>v=>v*k;
  const LASER=.80;
  const ATTACHMENTS=[
    {id:'reddot',spot:0,name:'Red dot',up:'Clear view of the target',down:'',to:{}},
    {id:'scope3',spot:0,name:'3x scope',up:'More zoom',down:'Slower to aim',to:{adsFov:()=>28.7,scope:()=>true,adsTime:times(1.3)}},
    {id:'suppressor',spot:1,name:'Suppressor',up:'Quiet, not on the map',down:'Weaker at range',
      to:{falloffStart:times(.75),noise:times(.3),flashScale:()=>.15,suppressed:()=>true}},
    {id:'brake',spot:1,name:'Muzzle brake',up:'Less kick',down:'Louder, bigger flash',
      to:{recoilKick:times(.72),recoilRot:times(.72),camPitch:times(.72),camYaw:times(.72),noise:times(1.25),flashScale:()=>1.4,loud:()=>1.15}},
    /* drawTicks holds the time the last gun takes to go away (STOW), which stays as it is */
    {id:'foregrip',spot:2,name:'Angled grip',up:'Steadier in long bursts',down:'Slower to draw',
      to:{spreadShot:times(.75),drawTime:times(1.15),drawTicks:v=>v+Math.round((v-STOW*60)*.15)}},
    /* aiming down the sight is as exact as before */
    {id:'laser',spot:2,name:'Laser',up:'Tighter from the hip',down:'Others can see the dot',
      to:{spreadBase:times(LASER),spreadMax:times(LASER),moveSpread:times(LASER),airSpread:times(LASER),adsSpread:times(1/LASER),laser:()=>true}},
    {id:'mag',spot:3,name:'Extended mag',up:'More rounds',down:'Slower to reload',
      to:{magSize:(v,n)=>MORE_ROUNDS[IDS[n]],reloadTime:times(1.2),reloadTicks:v=>Math.round(v*1.2)}}
  ];
  /* What goes on each gun. Parts it is built with, such as the Q-9's suppressor, are not listed. */
  const FITS={rifle:['scope3','suppressor','brake','foregrip','laser','mag'],wr62:['reddot','scope3','suppressor','brake','foregrip','laser','mag'],
    shotgun:['reddot','suppressor','laser'],ds12:['reddot','suppressor','foregrip','laser'],
    pistol:['reddot','suppressor','laser','mag'],h50:['reddot','laser','mag'],q9:['laser','mag'],
    sniper:['suppressor','mag'],sa8:['mag'],
    mp5:['reddot','scope3','suppressor','foregrip','laser','mag'],uzi:['reddot','suppressor','laser','mag'],ar10:['reddot','scope3','suppressor','brake','foregrip','laser','mag']};
  const MORE_ROUNDS={rifle:40,wr62:30,pistol:20,h50:9,q9:22,sniper:7,sa8:14,mp5:40,uzi:42,ar10:28};
  /* A sniper's damage never drops with range, so its suppressor costs aiming time instead. */
  const SPECIAL={sniper:{suppressor:{down:'Slower to aim',to:{adsTime:times(1.25)}}}};
  const attachment=(n,a)=>({...a,...SPECIAL[IDS[n]]?.[a.id],to:{...a.to,...SPECIAL[IDS[n]]?.[a.id]?.to}});
  /** The attachments gun number n can take, each with its `bit` in the number that says what is fitted. */
  const attachmentsFor=n=>ATTACHMENTS.map((a,i)=>({...attachment(n,a),bit:1<<i})).filter(a=>FITS[IDS[n]]?.includes(a.id));
  const fittedTo=(n,code)=>attachmentsFor(n).filter(a=>code&a.bit);
  function validFit(n,code){
    if(!Number.isInteger(code)||code<0||code>=1<<ATTACHMENTS.length)return false;
    const on=fittedTo(n,code);
    return on.reduce((s,a)=>s+a.bit,0)===code&&on.length<=LIMIT&&new Set(on.map(a=>a.spot)).size===on.length;
  }
  /** kit: what is fitted to each of the four guns in `guns`. */
  const validKit=(kit,guns)=>Array.isArray(kit)&&kit.length===SLOTS&&kit.every((code,slot)=>validFit((guns||DEFAULT)[slot],code));
  /** The numbers of gun n that change with `code` fitted. `w` is the gun as it comes, in full or in part. */
  function changes(n,code,w){
    const out={};
    for(const a of fittedTo(n,code))for(const [k,f] of Object.entries(a.to))
      if(k in w||f.length===0&&'damage' in w)out[k]=f(k in out?out[k]:w[k],n);
    return out;
  }
  /** The same four guns made quiet, as {guns, kit}: with a suppressor where one fits, and a standard gun for one that can't be. */
  function quiet(pick,kit){
    const guns=[],fits=[],built=n=>silenced(n);
    (pick||DEFAULT).forEach((own,slot)=>{
      const part=n=>attachmentsFor(n).find(a=>a.id==='suppressor'),n=built(own)||part(own)?own:slot,sup=part(n),had=n===own&&kit?kit[slot]:0;
      let code=had;
      if(sup&&!built(n)){code=sup.bit;for(const a of fittedTo(n,had))if(a.spot!==sup.spot&&fittedTo(n,code).length<LIMIT)code|=a.bit;}
      guns.push(n);fits.push(code);
    });
    return {guns,kit:fits};
  }
  /** Whether gun n makes too little noise to show its owner on the minimap: fitted with a suppressor, or built quiet. */
  const silenced=(n,code=0)=>{const g=NEW_GUNS[n-SLOTS];return !!g&&(!!g.suppressed||g.noise<=QUIET)||fittedTo(n,code).some(a=>a.id==='suppressor');};
  /** A lookup of guns by number and fit, from the list of guns as they come. */
  function fitter(list){
    const made=new Map();
    return (n,code=0)=>{
      if(!code)return list[n];
      const key=n*256+code;if(!made.has(key))made.set(key,Object.freeze({...list[n],...changes(n,code,list[n])}));
      return made.get(key);};
  }
  /** What is fitted to the gun in hand. Only players who fitted something carry a list. */
  const fitInHand=(p,weapon=p.weapon)=>p.kit?p.kit[weapon]:0;
  /** The number of the gun this player has in hand. Only players who changed a gun carry a list. */
  const inHand=p=>p.guns?p.guns[p.weapon]:p.weapon;
  return Object.freeze({STOW,NEW_GUNS,IDS,LABELS,SLOTS,DEFAULT,slotOf,validPick,isDefault,others,inHand,
    LIMIT,SPOTS,ATTACHMENTS,attachmentsFor,fittedTo,validFit,validKit,changes,quiet,silenced,fitter,fitInHand});
});
