/* Gun skins: the colours and patterns a player can put on each gun. Looks only: no skin
 * changes how a gun plays. Each is a few colours and the number of a pattern, drawn by one
 * shared piece of shader over the gun's own pictures, so a skin takes no graphics memory.
 *
 * A skin is sent between players as its place in this list, so add new ones at the end.
 * Keep them away from the plain red and blue that say whose side someone is on.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdSkins=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* colors: main, second, third, and the one for magazines and other small parts. Darker than they
   * look: the light on guns is strong. metal: 0 paint to 1 bare metal. rough: below 1 is shinier.
   * size: of the pattern, 1 is about 4 cm. wear: how much paint is scratched and chipped off, 0 to 1.
   * all: the pattern goes over magazines and grips too. */
  const PATTERNS=['plain','blotch','brush','splinter','frost','claws','hex','contour','tempered','engraved','hazard'];
  const SKINS=[
    {id:'none',name:'Factory',blurb:'As it comes'},
    {id:'thicket',name:'Thicket',blurb:'Woodland camouflage',pattern:'blotch',size:1.25,colors:['#434c2a','#1d2217','#5f4c32','#2f3521'],metal:.05,rough:1,wear:.45,all:true},
    {id:'dune',name:'Dune',blurb:'Sprayed desert strokes',pattern:'brush',size:1.25,colors:['#6e5b3b','#3f2f20','#8a7a5e','#54462f'],metal:.05,rough:1,wear:.5,all:true},
    {id:'shard',name:'Shard',blurb:'City grey in taped edges',pattern:'splinter',size:1.4,colors:['#4d5357','#1f2326','#7f8686','#2b2f32'],metal:.12,rough:.92,wear:.3,all:true},
    {id:'whiteout',name:'Whiteout',blurb:'Snow wash, worn to steel',pattern:'frost',size:1.6,colors:['#8b9194','#a3a7a5','#4a5256','#70767a'],metal:.05,rough:.95,wear:.8,all:true},
    {id:'ember',name:'Ember',blurb:'Burning claws on black',pattern:'claws',size:1.25,colors:['#14110f','#a83c08','#e09a2a','#1a1613'],metal:.2,rough:.75,wear:.1},
    {id:'hive',name:'Hive',blurb:'Raised violet honeycomb',pattern:'hex',size:.62,colors:['#232228','#6a4a8c','#3a3742','#232228'],metal:.3,rough:.75,wear:.05},
    {id:'ridgeline',name:'Ridgeline',blurb:'A mountain map in green',pattern:'contour',size:1.7,colors:['#0c2422','#4f9c86','#1f5348','#0f2a27'],metal:.2,rough:.78,wear:.1},
    {id:'tempered',name:'Tempered',blurb:'Steel coloured by heat',pattern:'tempered',size:2,colors:['#a07a45','#6d4672','#41687d','#5a5e64'],metal:.7,rough:.62,wear:0},
    {id:'gilt',name:'Gilt',blurb:'Engraved gold and black',pattern:'engraved',size:1.2,colors:['#c8902e','#2a1a08','#e0b45a','#191613'],metal:.62,rough:.62,wear:.05},
    {id:'hazard',name:'Hazard',blurb:'Worksite stripes, well used',pattern:'hazard',size:1.2,colors:['#a67d12','#17171a','#5e4a16','#1c1c1f'],metal:.05,rough:.9,wear:.7}
  ];
  const SLOTS=4;
  const validSkin=n=>Number.isInteger(n)&&n>=0&&n<SKINS.length;
  /** One skin for each of a player's four guns. */
  const validSkins=s=>Array.isArray(s)&&s.length===SLOTS&&s.every(validSkin);
  /** What is on the gun in hand. Only players who chose a skin carry a list. */
  const skinInHand=(p,weapon=p.weapon)=>p.skins?p.skins[weapon||0]:0;

  /* What each part gets: 1 the pattern, 2 the small parts' colour, 0 stays bare. By the names in the models. */
  function partOf(name){
    if(/Barrel|Bolt_|BoltCover|Shell|Optic|Scope|Handle_/.test(name))return 0;
    return /Magazine|Pistol_Grip/.test(name)?2:1;
  }
  /* On these guns the handguard is in one piece with the barrel. Its loose shells that lie between
   * these two points along the gun are painted too. */
  const HANDGUARDS={wr62:[-.335,-.12],ds12:[-.38,-.1],h50:[-.17,-.04],sa8:[-.44,-.1]};
  const HEAD=`
    uniform vec3 uSkin[4]; uniform vec4 uSkinHow; uniform vec3 uSkinSize;
    varying vec3 vSkinAt; varying vec3 vSkinDir; varying float vSkinPart;
    float skHash(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float skNoise(vec3 p){ vec3 i = floor(p), f = p-i; f = f*f*(3.-2.*f);
      return mix(mix(mix(skHash(i),skHash(i+vec3(1,0,0)),f.x), mix(skHash(i+vec3(0,1,0)),skHash(i+vec3(1,1,0)),f.x), f.y),
                 mix(mix(skHash(i+vec3(0,0,1)),skHash(i+vec3(1,0,1)),f.x), mix(skHash(i+vec3(0,1,1)),skHash(i+vec3(1,1,1)),f.x), f.y), f.z); }
    float skCloud(vec3 p){ return skNoise(p)*.62+skNoise(p*2.3+7.1)*.27+skNoise(p*5.1+3.7)*.11; }
    /* an edge as soft as one dot on the screen, so that nothing shimmers far away */
    float skEdge(float v, float at){ float w = max(fwidth(v), .0001)*.75; return smoothstep(at-w, at+w, v); }
    /* the colour, and how much it is metal rather than paint */
    vec4 skinColor(vec3 at, vec3 dir, float kind, float metal){
      vec3 p = at/(.04*uSkinSize.x), a = abs(dir);
      /* across the flattest side: x runs along the gun */
      vec2 q = a.x > max(a.y,a.z) ? p.zy : a.y > a.z ? p.zx : p.xy;
      vec3 c = uSkin[0];
      float brushed = skNoise(vec3(p.x*30., p.y*30., p.z*1.5));
      if (kind < .5) return vec4(c*(.9+.2*brushed), metal);
      if (kind < 1.5){                                             // woodland: patches, dark branches, leaf flecks
        float fine = skNoise(p*9.)*.07;
        c = mix(c, uSkin[2], skEdge(skCloud(p*vec3(1.,1.15,.7)+11.)+fine, .57));
        c = mix(c, c*1.38, skEdge(skCloud(p*vec3(1.6,1.9,1.1)+53.)+fine, .66));
        c = mix(c, uSkin[1], skEdge(skCloud(p*vec3(1.25,1.45,.8)+31.)+fine, .59));
        return vec4(mix(c, uSkin[1]*1.5, skEdge(skNoise(p*vec3(5.,5.,3.4)+5.), .84)), metal);
      }
      if (kind < 2.5){                                             // desert: sprayed, so soft at the edges
        vec3 s = p*vec3(1.,2.6,.5); s.y += p.z*.9+skNoise(p*.8)*1.6;
        float hair = (skNoise(p*vec3(3.,16.,.9))-.5)*.16, speck = (skNoise(at*1400.)-.5)*.07;
        c = mix(c, uSkin[2], smoothstep(.60,.70, skNoise(s+5.)+hair+speck));
        c = mix(c, uSkin[1], smoothstep(.62,.70, skNoise(s*vec3(1.,1.1,1.)+19.)+hair+speck));
        return vec4(c*(.93+.14*skNoise(p*vec3(3.,16.,.9)+4.)), metal);
      }
      if (kind < 3.5){                                             // masked with tape: shards with a thin pale seam
        vec2 s = vec2(q.x*.62+q.y*.40, q.y*.95-q.x*.42), cell = floor(s); float d1 = 9., d2 = 9.; vec2 own = cell;
        vec2 f = s-cell;
        for (int y=-1; y<=1; y++) for (int x=-1; x<=1; x++){
          vec2 o = vec2(float(x), float(y)), r = o-f+vec2(skHash(vec3(cell+o, 1.)), skHash(vec3(cell+o, 8.)));
          float d = length(r);
          if (d < d1){ d2 = d1; d1 = d; own = cell+o; } else if (d < d2) d2 = d;
        }
        float h = skHash(vec3(own, 3.)), seam = 1.-skEdge(d2-d1, .035);
        c = h < .40 ? c : h < .72 ? uSkin[1] : uSkin[2];
        c *= .9+.2*smoothstep(0.,.6, d2-d1);
        return vec4(mix(c, uSkin[2]*1.15, seam*.7), metal);
      }
      if (kind < 4.5){                                             // snow wash, brushed on thinly over grey
        float strokes = skNoise(p*vec3(5.,22.,1.1)), thin = skCloud(p*vec3(.9,1.1,.6)+17.);
        c = mix(uSkin[0], uSkin[1], smoothstep(.35,.7,strokes));
        return vec4(mix(c, uSkin[2], smoothstep(.50,.62, thin+(strokes-.5)*.28)), metal);
      }
      if (kind < 5.5){                                             // claws: hot in the middle, charred round the edge
        float t = p.z*1.05+p.y*.6+skNoise(p*vec3(.6,1.1,.6))*1.7, id = floor(t), w = abs(fract(t)-.5)*2.;
        float cut = .46+.62*skNoise(vec3(id*7.3, p.y*.8, p.x*.4))+(skNoise(p*vec3(6.,6.,3.))-.5)*.10;
        float heat = clamp((w-cut)/.42, 0., 1.);
        c *= .85+.5*skNoise(p*vec3(7.,7.,4.));
        c = mix(c, uSkin[1]*.45, smoothstep(cut-.10, cut, w));
        c = mix(c, mix(uSkin[1], uSkin[2], smoothstep(.12,.85,heat)), skEdge(w, cut));
        return vec4(c, metal);
      }
      if (kind < 6.5){                                             // honeycomb: raised cells, lit from above
        vec2 r = vec2(1., 1.7320508), u = mod(q, r)-r*.5, v = mod(q+r*.5, r)-r*.5, g = dot(u,u) < dot(v,v) ? u : v, id = floor((q-g)*2.+.5);
        vec2 e = abs(g); float rim = max(e.x, dot(e, vec2(.5,.8660254))), h = skHash(vec3(id, 1.));
        float lit = smoothstep(.40,.66, skNoise(vec3(id*.13, 4.))+(h-.5)*.30);
        c = mix(c, uSkin[2], h*.7); c = mix(c, uSkin[1]*(.7+.6*h), lit);
        c *= 1.+.55*smoothstep(.30,.44,rim)*clamp(g.y*3.,-.8,1.);
        return vec4(mix(c, uSkin[0]*.22, skEdge(rim, .455)), mix(metal, .75, lit));
      }
      if (kind < 7.5){                                             // a map: higher ground is paler, every fifth line heavier
        float n = (skNoise(p*vec3(.75,.85,.55)+3.)*.72+skNoise(p*1.6+9.)*.28)*13., line = floor(n+.5), d = abs(n-line), w = max(fwidth(n), .001);
        float major = mod(line, 5.) < .5 ? 1. : 0., wide = min(.035+.045*major, .3);
        c = mix(uSkin[0], uSkin[2], smoothstep(3.5, 10., floor(n)));
        float ink = (1.-smoothstep(wide, wide+w, d))*clamp(.45/w, 0., 1.)*(.55+.45*major);
        return vec4(mix(c, uSkin[1], ink), mix(metal, .6, ink));
      }
      if (kind < 8.5){                                             // heat runs from straw through violet to blue, then bare steel
        float t = .55+p.z*.30+(skCloud(p*vec3(1.1,1.1,.8))-.5)*.85+(brushed-.5)*.05;
        c = mix(uSkin[3], uSkin[2]*1.15, smoothstep(-.25,.05,t)); c = mix(c, uSkin[2], smoothstep(.05,.18,t));
        c = mix(c, uSkin[1], smoothstep(.22,.42,t)); c = mix(c, uSkin[0], smoothstep(.50,.70,t)); c = mix(c, uSkin[3], smoothstep(.95,1.3,t));
        return vec4(c*(.82+.36*brushed), metal);
      }
      if (kind < 9.5){                                             // gold with scrollwork cut into it
        vec3 s = p*vec3(1.1,1.5,1.1); s += vec3(0., skNoise(p*1.3+2.), skNoise(p*1.3+8.))*1.3;
        float n = skNoise(s)*6., d = abs(fract(n)-.5), w = max(fwidth(n), .001);
        float field = smoothstep(.40,.45, skCloud(p*vec3(.7,.8,.5)+23.)), cut = (1.-smoothstep(.075, .075+w, d))*clamp(.4/w, 0., 1.)*field;
        float lip = (1.-smoothstep(.13, .13+w, d))*field;
        c = mix(c*(.80+.34*brushed), uSkin[2], lip*.6);
        return vec4(mix(c, uSkin[1], cut), metal*(1.-.6*cut));
      }
      /* stripes with a hard-worn, oily finish */
      float stripe = skEdge(abs(fract((q.x+q.y)*.5)-.5)*2., .5), dirt = smoothstep(.45,.75, skCloud(p*vec3(1.3,1.6,.9)+5.));
      return vec4(mix(uSkin[1], mix(c, uSkin[2], dirt*.65), stripe), metal);
    }
    /* where the paint has gone: chips in some areas, and thin scratches along the gun */
    float skinWorn(vec3 at, vec3 dir){
      vec3 p = at*25., a = abs(dir); vec2 q = a.x > max(a.y,a.z) ? p.zy : a.y > a.z ? p.zx : p.xy;
      float area = skNoise(p*1.3+40.), chip = skNoise(p*5.)*.55+skNoise(p*14.)*.45;
      float gone = skEdge(chip+area*.30, 1.10-.22*uSkinSize.y);
      float line = skNoise(vec3((q.x+q.y*.35)*.9, (q.y-q.x*.06)*46., 6.));
      return max(gone, skEdge(line+area*.12, 1.11-.13*uSkinSize.y)*.75);
    }`;
  /* Runs after the gun's own colour is read. Its light and dark carry over, so lettering and seams stay,
   * and what was nearly black (rubber, holes) stays black. */
  const COLOR=`
    if (vSkinPart > .5){
      float skWas = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722)), skKeep = smoothstep(.006, .028, skWas);
      vec4 skPaint = vSkinPart > 1.5 && uSkinSize.z < .5 ? vec4(uSkin[3], uSkinHow.y) : skinColor(vSkinAt, vSkinDir, uSkinHow.x, uSkinHow.y);
      skPaint.rgb *= clamp(.45+.55*skWas/uSkinHow.w, .45, 1.6);
      skPaint = mix(skPaint, vec4(.16,.165,.17,.8), uSkinSize.y > .01 ? skinWorn(vSkinAt, vSkinDir) : 0.);
      diffuseColor.rgb = mix(diffuseColor.rgb, skPaint.rgb, skKeep); skinOn = skKeep; skinMetal = skPaint.a;
    }`;
  /** Paints a gun's material, on top of any change already made to its shader. Skin 0 takes the paint off.
   *  scale: of the pattern, smaller for a small gun. */
  function paint(m,n,THREE,scale=1){
    const s=SKINS[n]&&SKINS[n].pattern?SKINS[n]:null,on=m.userData.paint;
    if(!s){
      /* three.js keeps old shaders without their settings, so they are thrown away at each change */
      if(on){delete m.userData.paint;m.onBeforeCompile=on.patch;m.customProgramCacheKey=on.key;m.dispose();m.needsUpdate=true;}
      return;
    }
    const uniforms=on?on.uniforms:{uSkin:{value:s.colors.map(()=>new THREE.Color())},uSkinHow:{value:new THREE.Vector4()},uSkinSize:{value:new THREE.Vector3()}};
    uniforms.uSkin.value.forEach((c,i)=>c.set(s.colors[i]).convertSRGBToLinear());
    uniforms.uSkinHow.value.set(PATTERNS.indexOf(s.pattern),s.metal,s.rough,.075);uniforms.uSkinSize.value.set(s.size*scale,s.wear,s.all?1:0);
    if(on){on.n=n;on.scale=scale;return;}          // one skin for another only changes the numbers
    const was={patch:m.onBeforeCompile,key:m.customProgramCacheKey};
    /* not listed, so that copying the material leaves it behind */
    Object.defineProperty(m.userData,'paint',{value:{uniforms,...was,n,scale},enumerable:false,configurable:true});
    m.dispose();
    m.onBeforeCompile=function(sh,renderer){
      was.patch.call(m,sh,renderer);Object.assign(sh.uniforms,uniforms);
      sh.vertexShader=('attribute float skinPart; varying vec3 vSkinAt; varying vec3 vSkinDir; varying float vSkinPart;\n'+sh.vertexShader)
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vSkinAt = position; vSkinDir = normal; vSkinPart = skinPart;');
      sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+HEAD)
        .replace('#include <map_fragment>','#include <map_fragment>\n float skinOn = 0., skinMetal = 0.;'+COLOR)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor *= mix(1., uSkinHow.z, skinOn);')
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, skinMetal, skinOn);');
    };
    m.customProgramCacheKey=()=>'skin-'+was.key.call(m);m.needsUpdate=true;
  }
  /** Makes some other change to a gun's shader, with the paint off while it happens and back on top after. */
  function under(m,THREE,change){
    const on=m.userData.paint;paint(m,0,THREE);change();if(on)paint(m,on.n,THREE,on.scale);
  }
  /** Marks which parts of a loaded gun take paint. Once for each model, before its first skin. */
  function markParts(gun,THREE,id){
    gun.traverse(o=>{
      if(!o.isMesh||o.geometry.attributes.skinPart)return;
      let part=o;while(part&&!/_(Static|Animated|Adjustable)$|^Optic/.test(part.name))part=part.parent;
      const name=part?part.name:'',list=new Float32Array(o.geometry.attributes.position.count).fill(partOf(name));
      if(HANDGUARDS[id]&&/Barrel/.test(name))paintShells(o.geometry,list,...HANDGUARDS[id]);
      o.geometry.setAttribute('skinPart',new THREE.BufferAttribute(list,1));
    });
  }
  /** Gives the pattern to each separate shell that lies wholly between two points along the gun. */
  function paintShells(geometry,list,from,to){
    const at=geometry.attributes.position,index=geometry.index,n=at.count,group=new Int32Array(n).map((_,i)=>i),same=new Map();
    const find=i=>{while(group[i]!==i)i=group[i]=group[group[i]];return i;},join=(a,b)=>{group[find(a)]=find(b);};
    for(let i=0;i<n;i++){                     // corners in the same place belong together
      const key=[at.getX(i),at.getY(i),at.getZ(i)].map(v=>Math.round(v*1e4)).join();
      if(same.has(key))join(i,same.get(key));else same.set(key,i);
    }
    const count=index?index.count:n,corner=i=>index?index.getX(i):i;
    for(let i=0;i<count;i+=3){join(corner(i),corner(i+1));join(corner(i),corner(i+2));}
    const outside=new Set();
    for(let i=0;i<n;i++)if(at.getZ(i)<from||at.getZ(i)>to)outside.add(find(i));
    for(let i=0;i<n;i++)if(!outside.has(find(i)))list[i]=1;
  }
  const isGunMaterial=m=>/^M_(Gun|M4)_Atlas$/.test(m.name);
  return Object.freeze({SKINS,PATTERNS,SLOTS,validSkin,validSkins,skinInHand,partOf,paint,under,markParts,isGunMaterial});
});
