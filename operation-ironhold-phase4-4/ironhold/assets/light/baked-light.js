/* Bounced light worked out beforehand (tools/art/light), used on High and Ultra.
 *
 * Sun and its shadows stay live. This replaces only the flat fill light: the sky dome, the
 * fake ground bounce and the sky counter-light. Two things hold the result:
 *   probes  a grid in the air: how much light passes there and which way it leans. Everything
 *           uses it, so soldiers and loose props match their surroundings.
 *   ground  a picture of the light on the floor, for soft shadows under things.
 * It only reads world position and direction, so it works with any standard material as it is.
 * Must be loaded before any material is made.
 *
 * The switch is a second, black sky light in the scene: three.js builds every material's shader
 * for the number of lights there are, so with one sky light all of them are exactly as before. */
(function(){
  'use strict';
  const FADE = 1.5;
  window.IronholdLight = {on:false, still:[], attach(){}, ready:() => Promise.resolve(), use:() => Promise.resolve(), fill:() => 1, colour:() => null};
  const baked = window.IronholdMaps?.get(window.IronholdMaps.mapId(location.search)).light;
  if (!baked || typeof THREE==='undefined' || !THREE.DataTexture3D) return;
  const {from:FROM, cells:CELLS, step:STEP, ground:GROUND, top:TOP, open:OPEN} = baked;           // see multiplayer/maps.js
  const SIZE = CELLS.map(n => (n-1)*STEP), [X,Y,Z] = CELLS;

  const shared = t => { t.clone = () => t; return t; };       // three.js copies uniforms per material; one picture must do for all
  const probes = shared(new THREE.DataTexture3D(null, 1, 1, 1));
  probes.format = THREE.RGBAFormat; probes.minFilter = probes.magFilter = THREE.LinearFilter;
  probes.wrapS = probes.wrapT = probes.wrapR = THREE.ClampToEdgeWrapping;
  const ground = shared(new THREE.DataTexture(null, 1, 1, THREE.RGBAFormat));
  ground.magFilter = THREE.LinearFilter; ground.minFilter = THREE.LinearMipmapLinearFilter; ground.generateMipmaps = true;
  Object.assign(THREE.ShaderLib.physical.uniforms, {bakedProbes:{value:probes}, bakedGround:{value:ground}, bakedPower:window.IronholdWar?.shown.power || {value:new Float32Array([1])}});

  const f = n => Number(n).toFixed(5), v3 = a => `vec3(${a.map(f)})`;
  const chunk = THREE.ShaderChunk;
  chunk.lights_physical_pars_fragment = `
    #if NUM_HEMI_LIGHTS == 2
    uniform mediump sampler3D bakedProbes; uniform sampler2D bakedGround; uniform float bakedPower[1];   // below 1 while the lamps dip, see assets/war
    float bakedSky = 1.0;                     // how much open sky wet ground has to mirror
    vec3 bakedAll = vec3( ${f(OPEN)} ), bakedLean = vec3( 0.0 );
    /* light arriving here from one direction, against that in the open: 1 is open sky. For mirror.js. */
    vec3 bakedToward( vec3 dir ) { return min( bakedAll * max( 1.0 + dot( bakedLean, vec3( dir.x, max( dir.y, 0.0 ), dir.z ) ), 0.0 ) / ${f(OPEN)}, 1.3 ); }
    /* rgb: light on this spot; a: 1 in the yard, fading to 0 just past its fence */
    vec4 bakedLight( vec3 viewPos, vec3 viewFace, vec3 viewNormal ) {
      vec3 at = ( viewPos - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) - ${v3(FROM)};
      vec2 edge = min( at.xz, ${v3(SIZE)}.xz - at.xz );
      float inside = clamp( min( edge.x, edge.y ) / ${f(FADE)}, 0.0, 1.0 );
      if ( inside == 0.0 ) return vec4( 0.0 );
      vec3 face = viewFace * mat3( viewMatrix );
      if ( at.y < 0.03 && face.y > 0.9 ) {
        vec3 g = texture2D( bakedGround, at.xz / ${v3(SIZE)}.xz ).rgb; g *= g * ${f(TOP)};
        bakedSky = mix( 1.0, smoothstep( 0.52, 0.95, dot( g, vec3( 0.2126, 0.7152, 0.0722 ) ) / ${f(OPEN)} ) * 0.85 + 0.15, inside );
        bakedAll = mix( bakedAll, g, inside );
        return vec4( g, inside );
      }
      vec3 q = ( ( at + face * ${f(STEP*.6)} ) / ${f(STEP)} + 0.5 ) / ${v3(CELLS)};
      q.z = clamp( q.z, ${f(.5/Z)}, ${f(1-.5/Z)} ) * 0.5;
      vec4 a = texture( bakedProbes, q ), b = texture( bakedProbes, q + vec3( 0.0, 0.0, 0.5 ) ) * 4.0 - 2.0;
      vec3 n = viewNormal * mat3( viewMatrix );
      bakedAll = mix( bakedAll, a.rgb * a.rgb * ${f(TOP)}, inside ); bakedLean = inside * vec3( b.a, dot( b.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), a.a * 4.0 - 2.0 );
      return vec4( max( a.rgb * a.rgb * ${f(TOP)} * ( 1.0 + b.rgb * n.y + b.a * n.x + ( a.a * 4.0 - 2.0 ) * n.z ), 0.0 ), inside );
    }
    #endif\n` + chunk.lights_physical_pars_fragment;
  const swap = (from, to) => {
    if (!chunk.lights_fragment_begin.includes(from)) throw Error('three.js changed: '+from);
    chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(from, to);
  };
  swap('IncidentLight directLight;', `IncidentLight directLight;
    #if NUM_HEMI_LIGHTS == 2
      vec4 baked = bakedLight( geometry.position, geometryNormal, geometry.normal );
      totalEmissiveRadiance *= bakedSky;
    #endif`);
  /* light 0 is the sun; the others are the fill that the baked light stands in for */
  const sunlit = 'getDirectionalDirectLightIrradiance( directionalLight, geometry, directLight );';
  swap(sunlit, sunlit+`
    #if NUM_HEMI_LIGHTS == 2 && UNROLLED_LOOP_INDEX > 0
      directLight.color *= 1.0 - baked.a;
    #endif`);
  chunk.lights_fragment_end = `
    #if NUM_HEMI_LIGHTS == 2 && defined( RE_IndirectDiffuse )
      irradiance = mix( irradiance, baked.rgb * bakedPower[0] * PI, baked.a );
    #endif\n` + chunk.lights_fragment_end;

  const flag = new THREE.HemisphereLight(0, 0, 1);
  let grid = null, scene = null, changed = null, wanted = false, loading = null;
  const load = () => loading || (loading = fetch('assets/light/'+baked.file).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(data => {
    const head = 4 + new DataView(data).getUint32(0, true), all = new Uint8Array(data, head), size = X*Y*Z*8;
    const {still, cells, from, step} = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, head-4)));
    if (String([cells,from,step])!==String([CELLS,FROM,STEP]) || all.length!==size+GROUND[0]*GROUND[1]*4) throw Error('made for another grid');
    light.still = still; grid = all.subarray(0, size);
    probes.image = {data:grid, width:X, height:Y, depth:Z*2};
    ground.image = {data:all.subarray(size), width:GROUND[0], height:GROUND[1]};
  }).catch(e => { loading = null; throw e; }));
  const light = window.IronholdLight = {
    /** Whether the yard is lit by it now, and the footprints [x, z] that cast a baked shadow. */
    on:false, still:[],
    attach(where, onChange){ scene = where; changed = onChange; },
    /** Fetches its file, so that use(true) then takes effect before the next frame. */
    ready:() => load().catch(() => {}),
    /** Turns it on or off. Its file is fetched the first time; if that fails, the light stays as it was. */
    async use(want){
      wanted = want;
      if (!scene) return;
      if (want) try { await load(); } catch(e){ console.warn('Baked light not used', e); return; }
      if (wanted!==want || light.on===want) return;           // chosen again meanwhile
      light.on = want;
      if (want){ scene.add(flag); probes.needsUpdate = ground.needsUpdate = true; }
      else { scene.remove(flag); probes.dispose(); ground.dispose(); }
      changed(want);
    },
    /** How bright it is here against open shade, for the gun in your hands. */
    fill(p){
      const c = light.colour(p);
      return c ? Math.min(1, (.21*c[0] + .72*c[1] + .07*c[2])/OPEN) : 1;
    },
    /** The light that passes here, as [r, g, b], or null while it is off. */
    colour(p){
      if (!light.on) return null;
      const at = [p.x, p.y, p.z].map((v, i) => Math.max(0, Math.min(CELLS[i]-1.001, (v-FROM[i])/STEP))), b = at.map(Math.floor);
      const sum = [0, 0, 0];
      for (let c=0; c<8; c++){
        const d = [c&1, c>>1&1, c>>2], i = ((b[2]+d[2])*Y+b[1]+d[1])*X+b[0]+d[0];
        const w = d.reduce((w, on, j) => w*(on ? at[j]-b[j] : 1-at[j]+b[j]), 1);
        for (let k=0; k<3; k++) sum[k] += w*grid[i*4+k]**2/65025*TOP;
      }
      return sum;
    }
  };
})();
