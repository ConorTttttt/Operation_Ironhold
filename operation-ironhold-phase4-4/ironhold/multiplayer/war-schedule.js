/* The war that goes on around the map, and its weather: when a gun fires over the hills, a helicopter
 * passes or lightning strikes. Nobody sends any of this. It follows from the match's clock and the room's
 * name, so everyone in a match sees the same lightning at the same moment. Plain rules without a page;
 * assets/war/war.js shows and sounds them.
 *
 * None of it touches the match: guards and soldiers neither hear nor see it, and nothing can be hit by it.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdWarSchedule=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* About how many seconds lie between two of each, on each map.
   * guns: a fight over the hills. boom: artillery far off. shell: one that lands nearer, and makes the lamps dip.
   * bolt: lightning. The others are one sound, or something that flies over. */
  const PLACES=Object.freeze({
    yard:{guns:15,boom:21,shell:70,heli:100,jet:170,siren:230},
    depot:{guns:26,boom:24,shell:42,heli:130,buzzer:150},
    night:{guns:19,boom:23,shell:75,bolt:26,train:130,heli:170},
    harbour:{guns:19,boom:24,shell:95,heli:115,jet:210,foghorn:50,bell:66,gulls:19,ship:160},
    valley:{guns:22,boom:19,shell:90,heli:140}
  });
  /* How far off, in metres, from and to. The light comes at once and the sound after it, at 340 m a second. */
  const FAR={guns:[700,1400],boom:[1200,2600],shell:[300,480],bolt:[500,1900],siren:[900,1400],buzzer:[150,250],train:[900,1500],foghorn:[700,1100],bell:[120,260],gulls:[45,120],ship:[500,900],heli:[0,0],jet:[0,0]};
  /* Left out while there are guards to sneak past: there a siren or shots mean something. */
  const MEANS_SOMETHING=['guns','siren','buzzer'];
  /** A number from 0 to 1 that is always the same for the same words. */
  function chance(...words){
    let h=2166136261;for(const c of words.join('|')){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
    h^=h>>>15;h=Math.imul(h,2246822507);h^=h>>>13;h=Math.imul(h,3266489909);h^=h>>>16;return (h>>>0)/4294967296;
  }
  /** What happens from second `a` up to second `b` of a match, in order:
   *  {kind, at, from, far, pick}: from which side (radians), how far off, and a number to choose a variation by. */
  function between(map,room,a,b,{sneaking=false}={}){
    const out=[],place=PLACES[map]||{};
    for(const kind in place){
      if(sneaking&&MEANS_SOMETHING.includes(kind))continue;
      const every=place[kind];
      for(let k=Math.max(0,Math.floor(a/every));k*every<b;k++){
        const dice=what=>chance(room,kind,k,what),at=(k+.1+.8*dice('at'))*every;
        if(at<a||at>=b)continue;
        const [near,most]=FAR[kind];
        out.push({kind,at,from:dice('from')*Math.PI*2,far:near+(most-near)*dice('far'),pick:dice('pick')});
      }
    }
    return out.sort((p,q)=>p.at-q.at);
  }
  /** How bright a lightning strike is, 0 to 1, s seconds after it: two strokes, so never more than three flashes a second. */
  const strike=s=>s<0||s>1.4?0:Math.max(Math.exp(-s/.07),s>.19?.75*Math.exp(-(s-.19)/.22):0);
  /** How much of their light the lamps keep, s seconds after a shell has shaken the ground. */
  const dip=s=>s<0||s>1.3?1:1-(.55*Math.exp(-s/.16)+(s>.34?.34*Math.exp(-(s-.34)/.30):0));
  /** A gun's flash on the horizon. */
  const muzzle=s=>s<0||s>.9?0:Math.min(1,s/.03)*Math.exp(-s/.20);
  return Object.freeze({PLACES,FAR,MEANS_SOMETHING,chance,between,strike,dip,muzzle});
});
