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
    {id:'thicket',name:'Thicket',blurb:'Woodland camouflage',pattern:'blotch',size:1.25,colors:['#42482a','#1a1f16','#56452f','#59623a'],metal:.05,rough:1,wear:.45,all:true},
    {id:'dune',name:'Dune',blurb:'Sprayed desert strokes',pattern:'brush',size:1.25,colors:['#6e5b3b','#3f2f20','#8a7a5e','#54462f'],metal:.05,rough:1,wear:.5,all:true},
    {id:'shard',name:'Shard',blurb:'City grey, cut with tape',pattern:'splinter',size:1.4,colors:['#4a5054','#1b1f22','#7a8181','#2b2f32'],metal:.12,rough:.92,wear:.3,all:true},
    {id:'whiteout',name:'Whiteout',blurb:'Snow wash, worn to steel',pattern:'frost',size:1.6,colors:['#7d8386','#959a99','#3c4448','#61686c'],metal:.05,rough:.95,wear:.8,all:true},
    {id:'ember',name:'Ember',blurb:'Hot claw marks on charcoal',pattern:'claws',size:1.25,colors:['#14110f','#a83c08','#e09a2a','#1a1613'],metal:.2,rough:.75,wear:.1},
    {id:'hive',name:'Hive',blurb:'Raised violet honeycomb',pattern:'hex',size:.62,colors:['#232228','#6a4a8c','#3a3742','#232228'],metal:.3,rough:.75,wear:.05},
    {id:'ridgeline',name:'Ridgeline',blurb:'A mountain map in green',pattern:'contour',size:1.7,colors:['#0c2422','#4f9c86','#1f5348','#0f2a27'],metal:.2,rough:.78,wear:.1},
    {id:'tempered',name:'Tempered',blurb:'Steel coloured by heat',pattern:'tempered',size:1.7,colors:['#96744a','#5c3a68','#3f6f8c','#5a5e64'],metal:.7,rough:.62,wear:0},
    {id:'gilt',name:'Gilt',blurb:'Gold cut with black fans',pattern:'engraved',size:1.15,colors:['#c08a30','#1d1307','#e0b45a','#191613'],metal:.62,rough:.62,wear:.05},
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
  const HANDGUARDS={wr62:[-.335,-.12],ds12:[-.38,-.1],h50:[-.17,-.04],sa8:[-.44,-.1],mp5:[-.31,-.14],ar10:[-.431,-.125]};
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
    /* set by the pattern: how far the surface stands up, in metres, and how much rougher than usual it is */
    float skHigh = 0., skRough = 1.;
    /* the way to the nearest line, in the pattern's own units, so that lines keep one width however slowly v changes */
    float skToLine(float d, float v, vec3 p){
      float dot1 = length(vec2(length(dFdx(p)), length(dFdy(p)))), slope = length(vec2(dFdx(v), dFdy(v)))/max(dot1, 1e-6);
      return d/max(slope, .05);
    }
    /* a line of half width w at distance d. dot: the size of a dot on the screen. Thin lines fade instead of breaking up */
    float skLine(float d, float w, float dot1){ return (1.-smoothstep(w-dot1*.6, w+dot1*.6, d))*clamp(w*2./dot1, 0., 1.); }
    /* the colour, and how much it is metal rather than paint */
    vec4 skinColor(vec3 at, vec3 dir, float kind, float metal){
      vec3 p = at/(.04*uSkinSize.x), a = abs(dir);
      /* across the flattest side: x runs along the gun */
      vec2 q = a.x > max(a.y,a.z) ? p.zy : a.y > a.z ? p.zx : p.xy;
      vec3 c = uSkin[0]; float dot1 = max(length(dFdx(p)), length(dFdy(p)))+1e-6;
      float brushed = skNoise(vec3(p.x*30., p.y*30., p.z*1.5));
      if (kind < .5) return vec4(c*(.9+.2*brushed), metal);
      if (kind < 1.5){                                             // woodland: patches, dark branches, leaf flecks
        float fine = (skNoise(p*9.)-.5)*.06+(skNoise(p*21.)-.5)*.025, earth, light, dark, leaf;
        earth = skEdge(skCloud(p*vec3(1.,1.15,.6)+11.)+fine, .59);
        light = skEdge(skCloud(p*vec3(1.6,1.9,1.)+53.)+fine, .67);
        dark = skEdge(skCloud(p*vec3(1.25,1.6,.7)+31.)+fine, .61);
        leaf = skEdge(skNoise(p*vec3(5.,5.,3.)+5.)+fine, .83);
        c = mix(c, uSkin[2], earth); c = mix(c, uSkin[3], light); c = mix(c, uSkin[1], dark);
        skHigh = (earth+light+dark*1.5)*.00004;
        return vec4(mix(c, uSkin[1], leaf*.85)*(.94+.12*skNoise(p*4.)), metal);
      }
      if (kind < 2.5){                                             // desert: sprayed, so soft at the edges
        vec3 s = p*vec3(1.,2.6,.5); s.y += p.z*.9+skNoise(p*.8)*1.6;
        float hair = (skNoise(p*vec3(3.,16.,.9))-.5)*.16, speck = (skNoise(at*1400.)-.5)*.07;
        c = mix(c, uSkin[2], smoothstep(.60,.70, skNoise(s+5.)+hair+speck));
        c = mix(c, uSkin[1], smoothstep(.62,.70, skNoise(s*vec3(1.,1.1,1.)+19.)+hair+speck));
        return vec4(c*(.93+.14*skNoise(p*vec3(3.,16.,.9)+4.)), metal);
      }
      if (kind < 3.5){                                             // masked with tape: straight-cut shapes, a thin pale line between colours
        vec2 s = vec2(q.x*.58+q.y*.42, q.y*1.02-q.x*.44), cell = floor(s), f = s-cell, r1 = vec2(9.), r2 = vec2(9.), own = cell, next = cell; float d1 = 99., d2 = 99.;
        for (int y=-1; y<=1; y++) for (int x=-1; x<=1; x++){
          vec2 o = vec2(float(x), float(y)), r = o-f+vec2(skHash(vec3(cell+o, 1.)), skHash(vec3(cell+o, 8.))); float d = dot(r,r);
          if (d < d1){ d2 = d1; r2 = r1; next = own; d1 = d; r1 = r; own = cell+o; } else if (d < d2){ d2 = d; r2 = r; next = cell+o; }
        }
        float h = skHash(vec3(own, 3.)), g = skHash(vec3(next, 3.)), kin = h < .38 ? 0. : h < .72 ? 1. : 2., other = g < .38 ? 0. : g < .72 ? 1. : 2.;
        float to = dot(.5*(r1+r2), normalize(r2-r1+1e-5)), seam = kin == other ? 0. : skLine(to, .022, dot1*.75);
        c = kin < .5 ? c : kin < 1.5 ? uSkin[1] : uSkin[2];
        /* some of the mid-grey shapes are filled with fine lines */
        float hatch = kin < .5 && h < .19 ? skLine(abs(fract((s.x-s.y)*3.5)-.5)/3.5, .035, dot1) : 0.;
        c = mix(c, uSkin[1], hatch*.75);
        skHigh = -seam*.00012-hatch*.00004; skRough = kin > .5 && kin < 1.5 ? .8 : 1.05;
        return vec4(mix(c, uSkin[2]*1.1, seam*.85), metal);
      }
      if (kind < 4.5){                                             // snow wash, brushed on thinly over grey
        float strokes = skNoise(p*vec3(5.,22.,1.1)), hair = skNoise(p*vec3(14.,60.,2.2)+9.), thin = skCloud(p*vec3(.9,1.1,.55)+17.)+(strokes-.5)*.30+(hair-.5)*.14;
        c = mix(uSkin[0], uSkin[1], smoothstep(.3,.7,strokes*.7+hair*.3));
        float bare = smoothstep(.47,.60, thin);
        skHigh = ((strokes*.6+hair*.4)*.7-bare)*.00008; skRough = mix(1.08, .8, bare);
        c = mix(c, uSkin[3], smoothstep(.38,.50, thin)*.55);
        return vec4(mix(c, uSkin[2], bare), metal);
      }
      if (kind < 5.5){                                             // claws: long cuts that taper out, hot inside, in charred black
        vec3 n = p*vec3(7.,7.,4.); float t = p.z*1.05+p.y*.62+skNoise(p*vec3(.6,1.1,.6))*1.5, id = floor(t), w = abs(fract(t)-.5)*2.;
        float strong = skHash(vec3(id, 5., 2.)), along = skNoise(vec3(id*7.3, p.y*.9+p.z*.25, p.x*.4));
        float cut = .52+.75*along+(strong < .35 ? .30 : 0.)+(skNoise(n)-.5)*.13+(skNoise(n*3.)-.5)*.05;
        w = 1.-w; cut = 1.-cut;                                    // w: 0 in the middle of a cut
        float heat = clamp((cut-w)/.34, 0., 1.), rim = smoothstep(cut+.22, cut, w), open = 1.-skEdge(w-cut, 0.);
        float crust = skNoise(n)*.6+skNoise(n*2.7)*.4;
        c *= .7+.75*crust;
        c = mix(c, uSkin[1]*.30, rim*step(.0, cut+.15)*(.5+.5*crust));
        /* sparks near the cuts */
        c = mix(c, uSkin[1], skEdge(skNoise(p*17.+3.), .90)*smoothstep(cut+.55, cut+.1, w)*.8);
        vec3 fire = mix(uSkin[1]*.75, uSkin[1]*1.15, smoothstep(0.,.35,heat)); fire = mix(fire, uSkin[2], smoothstep(.30,.95,heat));
        skHigh = (crust-.5)*.00012-open*.0003*smoothstep(0.,.4,heat); skRough = mix(.8+.5*crust, .9, open);
        return vec4(mix(c, fire, open), metal*(1.-open));
      }
      if (kind < 6.5){                                             // honeycomb: raised cells with a bevel, some in lacquer
        vec2 r = vec2(1., 1.7320508), u = mod(q, r)-r*.5, v = mod(q+r*.5, r)-r*.5, g = dot(u,u) < dot(v,v) ? u : v, id = floor((q-g)*2.+.5);
        vec2 e = abs(g); float rim = max(e.x, dot(e, vec2(.5,.8660254))), h = skHash(vec3(id, 1.));
        float lit = smoothstep(.42,.60, skNoise(vec3(id*.13, 4.))+(h-.5)*.34), groove = 1.-skLine(max(.5-rim, 0.), .038, dot1);
        c = mix(c, uSkin[2], h*.8); c = mix(c, uSkin[1]*(.62+.75*h), lit);
        /* a thin inner line on the lacquered ones */
        c = mix(c, uSkin[1]*1.55, skLine(abs(rim-.355), .012, dot1)*lit*.7);
        c *= 1.+.25*smoothstep(.36,.45,rim)*clamp(g.y*3.,-.8,1.);
        skHigh = -smoothstep(.385,.47,rim)*.00055*uSkinSize.x; skRough = mix(1.15, .62, lit);
        return vec4(mix(uSkin[0]*.2, c, groove), mix(metal, .7, lit)*groove);
      }
      if (kind < 7.5){                                             // a map: higher ground is paler, every fifth line heavier
        float n = (skNoise(p*vec3(.75,.85,.55)+3.)*.74+skNoise(p*1.5+9.)*.26)*15., line = floor(n+.5), to = skToLine(abs(n-line), n, p);
        float major = mod(line, 5.) < .5 ? 1. : 0., ink = skLine(to, .016+.020*major, dot1)*(.60+.40*major), high = floor(n);
        c = mix(uSkin[0], uSkin[2], smoothstep(4., 11., high)); c = mix(c, uSkin[2]*1.5, smoothstep(10., 13., high)*.6);
        /* each level is a cut sheet lying on the one below: a little shade at its foot */
        c *= 1.-.35*smoothstep(.10,0.,skToLine(1.-fract(n), n, p));
        skHigh = high*.00009; skRough = mix(1.1, .7, ink);
        return vec4(mix(c, uSkin[1], ink), mix(metal, .7, ink));
      }
      if (kind < 8.5){                                             // heat colours in bands round the hottest places: straw, bronze, violet, blue, steel
        float t = skNoise(p*vec3(.9,1.1,.62)+21.)*.80+skNoise(p*vec3(2.1,2.4,1.5)+2.)*.22+(skNoise(p*7.)-.5)*.035+(brushed-.5)*.03;
        t = clamp((t-.15)/.60, 0., 1.);
        c = mix(uSkin[3], uSkin[0]*1.15, smoothstep(.02,.20,t)); c = mix(c, uSkin[0]*vec3(.85,.55,.42), smoothstep(.24,.37,t));
        c = mix(c, uSkin[1], smoothstep(.36,.47,t)); c = mix(c, uSkin[2]*vec3(.55,.60,.80), smoothstep(.49,.60,t));
        c = mix(c, uSkin[2], smoothstep(.62,.76,t)); c = mix(c, uSkin[3]*1.15, smoothstep(.80,.98,t));
        skHigh = brushed*.00002; skRough = .85+.4*brushed;
        return vec4(c*(.84+.32*brushed), metal);
      }
      if (kind < 9.5){                                             // gold, engraved with rows of overlapping fans, some filled in black
        /* each fan is half a circle standing on its middle; the row below lies in front */
        vec2 s = q*vec2(.62,.70); float row = floor(s.y*4.)-1.; vec2 f = vec2(fract(s.x+mod(row,2.)*.5)-.5, s.y-row*.25);
        if (length(f) > .5){ row += 1.; f = vec2(fract(s.x+mod(row,2.)*.5)-.5, s.y-row*.25); }
        float r = length(f), a = atan(f.x, f.y), h = skHash(vec3(floor(s.x+mod(row,2.)*.5), row, 4.));
        float cut = max(skLine(.5-r, .026, dot1*.7), max(skLine(abs(r-.425), .011, dot1*.7), skLine(abs(r-.235), .010, dot1*.7)));
        /* rays between the two inner rings, and the heart of the fan */
        float rays = skLine(abs(fract(a*2.8648)-.5)/2.8648*r, .007+.012*smoothstep(.24,.42,r), dot1*.7)*skEdge(r, .235)*(1.-skEdge(r, .425));
        cut = max(cut, h < .30 ? skEdge(r, .235)*(1.-skEdge(r, .425))*(1.-rays) : rays);
        cut = max(cut, skLine(abs(r-.13), .008, dot1*.7));
        float plain = skEdge(skCloud(p*vec3(.35,.4,.25)+23.), .60); cut *= 1.-plain;
        c *= .82+.32*brushed;
        skHigh = -cut*.00022; skRough = mix(.85+.35*brushed, 1.5, cut);
        return vec4(mix(c, uSkin[1], cut*.94), metal*(1.-.7*cut));
      }
      /* stripes with a hard-worn, oily finish */
      float at1 = abs(fract((q.x+q.y)*.5)-.5)*2.+(skNoise(p*16.)-.5)*.035, stripe = skEdge(at1, .5), dirt = skCloud(p*vec3(1.3,1.6,.9)+5.);
      float oil = smoothstep(.50,.72, dirt+(skNoise(p*vec3(9.,3.,9.))-.5)*.16);
      c = mix(c*(.94+.12*skNoise(p*3.)), uSkin[2], oil*.75);
      skHigh = stripe*.00006; skRough = mix(1.05, .7, oil);
      return vec4(mix(uSkin[1]*(.85+.3*dirt), c, stripe), metal);
    }
    /* where the paint has gone: chips in some areas, and thin scratches along the gun.
     * x: down to the steel, y: down to the primer or further */
    vec2 skinWorn(vec3 at, vec3 dir){
      vec3 p = at*25., a = abs(dir); vec2 q = a.x > max(a.y,a.z) ? p.zy : a.y > a.z ? p.zx : p.xy;
      float area = skNoise(p*1.3+40.), chip = skNoise(p*5.)*.50+skNoise(p*14.)*.36+skNoise(p*33.)*.14+area*.30, at1 = 1.08-.22*uSkinSize.y;
      float line = skNoise(vec3((q.x+q.y*.35)*.9, (q.y-q.x*.06)*46., 6.))+area*.12, at2 = 1.11-.12*uSkinSize.y;
      return vec2(max(skEdge(chip, at1), skEdge(line, at2+.02)*.7), max(skEdge(chip, at1-.03), skEdge(line, at2)*.6));
    }`;
  /* Runs after the gun's own colour is read. Its light and dark carry over, so lettering and seams stay,
   * and what was nearly black (rubber, holes) stays black. */
  const COLOR=`
    if (vSkinPart > .5){
      float skWas = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722)), skKeep = smoothstep(.006, .028, skWas);
      vec4 skPaint = vSkinPart > 1.5 && uSkinSize.z < .5 ? vec4(uSkin[3], uSkinHow.y) : skinColor(vSkinAt, vSkinDir, uSkinHow.x, uSkinHow.y);
      skPaint.rgb *= clamp(.55+.45*skWas/uSkinHow.w, .5, 1.25);
      vec2 skGone = uSkinSize.y > .01 ? skinWorn(vSkinAt, vSkinDir) : vec2(0.);
      skPaint = mix(mix(skPaint, vec4(skPaint.rgb*.35+.02, 0.), skGone.y), vec4(.15,.155,.16,.8), skGone.x);
      skHigh = mix(skHigh, -.00012, skGone.y); skRough = mix(skRough, .8, skGone.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, skPaint.rgb, skKeep); skinOn = skKeep; skinMetal = skPaint.a;
    }`;
  /* Tilts the light over raised and cut parts, by how fast the height changes from dot to dot.
   * Gone by the time a dot covers more than a millimetre, where it would only sparkle. */
  const RELIEF=`
    if (vSkinPart > .5){
      vec3 skX = dFdx(-vViewPosition), skY = dFdy(-vViewPosition); float skDot = max(length(dFdx(vSkinAt)), length(dFdy(vSkinAt)));
      vec3 skA = cross(skY, normal), skB = cross(normal, skX); float skDet = dot(skX, skA), skNear = skinOn*(1.-smoothstep(.0004, .0012, skDot));
      vec2 skD = clamp(vec2(dFdx(skHigh), dFdy(skHigh)), -skDot*.7, skDot*.7)*skNear*length(skX)/max(length(dFdx(vSkinAt)), 1e-7);
      normal = normalize(abs(skDet)*normal-sign(skDet)*(skD.x*skA+skD.y*skB));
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
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, max(roughnessFactor*uSkinHow.z*skRough, mix(.52, .22, skinMetal)*min(skRough, 1.)), skinOn);')
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, skinMetal, skinOn);')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+RELIEF);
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
