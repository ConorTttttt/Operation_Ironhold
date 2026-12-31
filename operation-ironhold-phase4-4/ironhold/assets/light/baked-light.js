/* Bounced light worked out beforehand (tools/art/light), on trial for the warehouse corner.
 *
 * Sun and its shadows stay live. This replaces only the flat fill light: the sky dome, the
 * fake ground bounce and the sky counter-light. Two things hold the result:
 *   probes  a grid in the air, half a metre apart: how much light passes there and which
 *           way it leans. Everything uses it, so soldiers and loose props match their surroundings.
 *   ground  a picture of the light on the floor, 16 dots to the metre, for soft shadows under things.
 * It only reads world position and direction, so it works with any standard material as it is.
 * Must be loaded before any material is made. Off unless the address has ?light=baked. */
(function(){
  'use strict';
  const FROM = [-33,0,-18], CELLS = [57,21,75], STEP = 0.5, GROUND = [448,592], TOP = 1.6, FADE = 2, OPEN = 0.62;
  const SIZE = CELLS.map(n => (n-1)*STEP), [X,Y,Z] = CELLS;
  const off = {on:false, fill:() => 1, near:() => 0};
  window.IronholdLight = off;
  if (typeof THREE==='undefined' || new URLSearchParams(location.search).get('light')!=='baked') return;
  if (!THREE.DataTexture3D || !document.createElement('canvas').getContext('webgl2')) return;

  const shared = t => { t.clone = () => t; return t; };       // three.js copies uniforms per material; one picture must do for all
  /* until the file is here, or if it can't be loaded: plain open shade */
  const probes = shared(new THREE.DataTexture3D(new Uint8Array([128,132,136,128, 154,150,146,128]), 1, 1, 2));
  probes.format = THREE.RGBAFormat; probes.minFilter = probes.magFilter = THREE.LinearFilter;
  probes.wrapS = probes.wrapT = probes.wrapR = THREE.ClampToEdgeWrapping; probes.needsUpdate = true;
  const ground = shared(new THREE.DataTexture(new Uint8Array([151,160,169,255]), 1, 1, THREE.RGBAFormat));
  ground.magFilter = THREE.LinearFilter; ground.minFilter = THREE.LinearMipmapLinearFilter; ground.needsUpdate = true;
  let grid = null;
  Object.assign(THREE.ShaderLib.physical.uniforms, {bakedProbes:{value:probes}, bakedGround:{value:ground}});

  const f = n => Number(n).toFixed(5), v3 = a => `vec3(${a.map(f)})`;
  const chunk = THREE.ShaderChunk;
  chunk.lights_physical_pars_fragment = `
    #if NUM_HEMI_LIGHTS > 0
    uniform mediump sampler3D bakedProbes; uniform sampler2D bakedGround;
    /* rgb: light on this spot; a: how far inside the corner it is, 0 to 1 */
    vec4 bakedLight( vec3 viewPos, vec3 viewFace, vec3 viewNormal ) {
      vec3 at = ( viewPos - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) - ${v3(FROM)};
      vec2 edge = min( at.xz, ${v3(SIZE)}.xz - at.xz );
      float inside = clamp( min( edge.x, edge.y ) / ${f(FADE)}, 0.0, 1.0 );
      if ( inside == 0.0 ) return vec4( 0.0 );
      vec3 face = viewFace * mat3( viewMatrix );
      if ( at.y < 0.03 && face.y > 0.9 ) { vec3 g = texture2D( bakedGround, at.xz / ${v3(SIZE)}.xz ).rgb; return vec4( g * g * ${f(TOP)}, inside ); }
      vec3 q = ( ( at + face * 0.3 ) / ${f(STEP)} + 0.5 ) / ${v3(CELLS)};
      q.z = clamp( q.z, ${f(.5/Z)}, ${f(1-.5/Z)} ) * 0.5;
      vec4 a = texture( bakedProbes, q ), b = texture( bakedProbes, q + vec3( 0.0, 0.0, 0.5 ) ) * 4.0 - 2.0;
      vec3 n = viewNormal * mat3( viewMatrix );
      return vec4( max( a.rgb * a.rgb * ${f(TOP)} * ( 1.0 + b.rgb * n.y + b.a * n.x + ( a.a * 4.0 - 2.0 ) * n.z ), 0.0 ), inside );
    }
    #endif\n` + chunk.lights_physical_pars_fragment;
  const swap = (from, to) => {
    if (!chunk.lights_fragment_begin.includes(from)) throw Error('three.js changed: '+from);
    chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(from, to);
  };
  swap('IncidentLight directLight;', `IncidentLight directLight;
    #if NUM_HEMI_LIGHTS > 0
      vec4 baked = bakedLight( geometry.position, geometryNormal, geometry.normal );
    #endif`);
  /* light 0 is the sun; the others are the fill that the baked light stands in for */
  const sunlit = 'getDirectionalDirectLightIrradiance( directionalLight, geometry, directLight );';
  swap(sunlit, sunlit+`
    #if NUM_HEMI_LIGHTS > 0 && UNROLLED_LOOP_INDEX > 0
      directLight.color *= 1.0 - baked.a;
    #endif`);
  chunk.lights_fragment_end = `
    #if NUM_HEMI_LIGHTS > 0 && defined( RE_IndirectDiffuse )
      irradiance = mix( irradiance, baked.rgb * PI, baked.a );
    #endif\n` + chunk.lights_fragment_end;

  const loaded = fetch('assets/light/corner.bin').then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(data => {
    const all = new Uint8Array(data), size = X*Y*Z*8;
    if (all.length !== size + GROUND[0]*GROUND[1]*4) throw Error('size');
    grid = all.subarray(0, size);
    probes.image = {data:grid, width:X, height:Y, depth:Z*2}; probes.needsUpdate = true;
    ground.image = {data:all.subarray(size), width:GROUND[0], height:GROUND[1]}; ground.generateMipmaps = true; ground.needsUpdate = true;
  });
  const inside = (x, z) => Math.max(0, Math.min(1, Math.min(x-FROM[0], z-FROM[2], FROM[0]+SIZE[0]-x, FROM[2]+SIZE[2]-z)/FADE));
  window.IronholdLight = {
    on:true, loaded, bytes:X*Y*Z*8 + GROUND[0]*GROUND[1]*4*4/3, near:inside,
    /** How bright it is here against open shade, for the gun in your hands. */
    fill(p){
      const k = grid ? inside(p.x, p.z) : 0; if (!k) return 1;
      const at = [p.x, p.y, p.z].map((v, i) => Math.max(0, Math.min(CELLS[i]-1.001, (v-FROM[i])/STEP))), b = at.map(Math.floor);
      let sum = 0;
      for (let c=0; c<8; c++){
        const d = [c&1, c>>1&1, c>>2], i = ((b[2]+d[2])*Y+b[1]+d[1])*X+b[0]+d[0];
        const w = d.reduce((w, on, j) => w*(on ? at[j]-b[j] : 1-at[j]+b[j]), 1);
        sum += w*(.21*grid[i*4]**2 + .72*grid[i*4+1]**2 + .07*grid[i*4+2]**2)/65025*TOP;
      }
      return 1-k + k*Math.min(1, sum/OPEN);
    }
  };
})();
