/* What everything in the maps is made of, and how far bullets go through it. This is the
 * one list: shooting through cover and breakable things both read it.
 *
 * A gun has `pierce`, the force its bullets have to go through things (see WEAPONS in
 * index.html and arsenal.js). A thing takes `skin` off that, and `metre` more for every metre
 * the bullet travels inside it. What is left says how much of the damage is left: half the
 * force, half the damage. Below LEAST the bullet stays in there.
 *
 * To say what something is made of, name its material (see NAMES), or set
 * userData.matter on its material or on the mesh itself, which wins.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdMaterials=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const LEAST=.1;
  const kind=(skin,metre)=>Object.freeze({skin,metre});
  const MATERIALS=Object.freeze({
    glass:kind(.05,.5),
    cloth:kind(.10,.6),
    plastic:kind(.15,.6),
    plaster:kind(.15,1.2),       // light inside walls
    wood:kind(.20,.4),           // crates are mostly hollow, and so are the boxes of goods
    rubber:kind(.30,1.2),
    'thin-metal':kind(.50,.35),  // sheet with air behind it: containers, barrels, car bodies
    'thick-metal':kind(.80,8),   // beams, engines, full tanks
    brick:kind(.50,8),
    concrete:kind(.80,12),
    sand:kind(.40,12),
    earth:kind(Infinity,0),
    solid:kind(Infinity,0)       // the edge of the map, and anything nobody has named
  });
  /* The names materials have in the maps, the first that fits. */
  const NAMES=[[/glass/,'glass'],[/^floor|ground|earth/,'earth'],[/plaster/,'plaster'],[/sack|sand/,'sand'],[/^wall|brick/,'brick'],[/concrete/,'concrete'],
    [/cloth|canvas/,'cloth'],[/plastic/,'plastic'],[/rubber|tyre/,'rubber'],[/crate|wood|pallet|plank|card/,'wood'],
    [/contain|metal|steel|barrel|rust|fence|charred|panel/,'thin-metal']];
  const byName=new Map();
  function named(name){
    if(!byName.has(name))byName.set(name,(NAMES.find(([like])=>like.test(name.toLowerCase()))||[0,'solid'])[1]);
    return byName.get(name);
  }
  /** What a mesh is made of: one of the names in MATERIALS. */
  function of(mesh){
    const mat=[].concat(mesh.material)[0]||{},kind=mesh.userData?.matter||mat.userData?.matter||named(mat.name||'');
    return MATERIALS[kind]?kind:'solid';
  }
  /** What it takes to go through that much of it. thick is Infinity if there is no far side. */
  const cost=(matter,thick)=>{const m=MATERIALS[matter]||MATERIALS.solid;return m.skin+(m.metre?m.metre*thick:0);};
  /** Can a bullet with this much force get into it at all? */
  const enters=(matter,pierce)=>pierce>0&&pierce-cost(matter,0)>=pierce*LEAST;
  /** Follows a bullet through the things in its way, in the order it meets them: {matter,in,out},
   *  in metres from the gun. A person in the list has a `share` instead: how much of the force comes
   *  out behind them (see `flesh` of each gun). Returns where it stops (Infinity if it doesn't), the
   *  thing that stopped it, and the things it went through. Each of those has the share of the
   *  force before it, `had`, and after it, `left`. */
  function travel(things,pierce=0){
    const passed=[];let left=pierce;
    for(const thing of things){
      const had=left/pierce,rest=thing.share===undefined?left-cost(thing.matter,thing.out-thing.in):left*thing.share;
      if(!(pierce>0&&rest>=pierce*LEAST))return {stop:thing.in,by:{...thing,had:pierce>0?had:1},passed};
      left=rest;passed.push({...thing,had,left:left/pierce});
    }
    return {stop:Infinity,by:null,passed};
  }
  /** The share of the damage left that far along. */
  function leftAt(passed,distance){let left=1;for(const p of passed)if(p.in<distance)left=p.left;return left;}
  /** Follows a bullet through cover and people. bodies: {in, share, ...}. Only people it can still reach
   *  through the cover count. Returns what travel() does, and `met`: the people it hit, in order. */
  function fly(things,bodies,pierce=0){
    const all=[...things,...bodies.map(b=>({...b,out:b.in,matter:'body'}))].sort((a,b)=>a.in-b.in);
    const {stop,by,passed}=travel(all,pierce),body=t=>t&&t.matter==='body';
    return {stop,by:body(by)?null:by,passed:passed.filter(p=>!body(p)),met:[...passed,by].filter(body)};
  }
  /** Did someone this far along get hit through something one can hide behind? passed: see travel(). */
  const hidden=(passed,distance)=>passed.some(p=>p.in<distance&&!['glass','cloth'].includes(p.matter));
  return Object.freeze({fly,hidden,MATERIALS,LEAST,of,named,cost,enters,travel,leftAt});
});
