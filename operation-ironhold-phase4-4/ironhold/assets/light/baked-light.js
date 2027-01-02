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
  window.IronholdLight = {on:false, still:[], attach(){}, ready:() => Promise.resolve(), use:() => Promise.resolve(), fill:() => 1, colour:() => null, out(){}, frame(){}};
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

  /* ---- lamps shot out (see multiplayer/breakables-view.js) ----
     The file holds the light of all lamps together. What one of them gave a place directly can be worked out again, with
     the walls in its way, and is taken off; a little more goes for its light that had bounced. A part always stays, so
     that nobody can hide in black. A few thousandths of a second in each frame. */
  const FAR = 11, STAYS = .42;
  let full = null, floorDots = null, lampsOut = [], walls = null, work = null, waiting = [], lost = null;
  /** What lamp l gives a white surface at x, y, z that faces it, if nothing is in the way. */
  function direct(l, x, y, z){
    const dx = x-l.at[0], dy = y-l.at[1], dz = z-l.at[2], d2 = dx*dx+dy*dy+dz*dz; if (d2>=FAR*FAR) return 0;
    const d = Math.sqrt(d2), edge = l.edge ??= Math.cos((l.cone ?? 90)*Math.PI/180);
    let aim = 1;
    if (edge>-1){ const [ax,ay,az] = l.dir || [0,-1,0]; aim = Math.min(1, ((dx*ax+dy*ay+dz*az)/(d*Math.hypot(ax,ay,az)||1)-edge)/.12); if (aim<=0) return 0; }
    const e = l.strength/(d2+.02)*aim*Math.min(1, (1-d/FAR)*2.5); return e<.02*OPEN ? 0 : e;
  }
  /** Does a wall stand between lamp l and this place? Not right beside either of them. */
  function hidden(l, x, y, z){
    const {cells, N, H, S, o} = walls, [ax,ay,az] = l.at, dx = x-ax, dy = y-ay, dz = z-az, d = Math.hypot(dx,dy,dz), n = Math.floor((d-.9)/.25);
    for (let i=0; i<n; i++){
      const t = (.45+i*.25)/d, j = (ay+dy*t)*S|0; if (j>=H) continue;
      if (cells[(((az+dz*t+o)*S|0)*H+j)*N+((ax+dx*t+o)*S|0)]) return true;
    }
    return false;
  }
  /** Works through the part of the map round one lamp, which has just gone out (sign 1) or is whole again (-1). */
  function* redo(l, sign){
    const range = (v, from, step, n) => [Math.max(0, Math.ceil((v-FAR-from)/step)), Math.min(n-1, Math.floor((v+FAR-from)/step))];
    const [x0,x1] = range(l.at[0], FROM[0], STEP, X), [y0,y1] = range(l.at[1], FROM[1], STEP, Y), [z0,z1] = range(l.at[2], FROM[2], STEP, Z), half = X*Y*Z*4, [cr,cg,cb] = l.color;
    /* src: as it came; gone: what has been taken from it. Gives back how much of it is left. */
    const dim = (src, to, gone, i, m) => {
      let was = 0, now = 0, of = [1,1,1];
      for (let k=0; k<3; k++){ const v = src[i+k]*src[i+k]/65025*TOP; was += v; now += of[k] = v-gone[m+k]; of[k] = v ? Math.max(0, of[k]/v) : 1; }
      const all = was ? Math.max(0, now/was) : 1;
      for (let k=0; k<3; k++) to[i+k] = Math.round(src[i+k]*Math.sqrt(STAYS+(1-STAYS)*Math.min(1, (of[k]+all)/2)));
      return STAYS+(1-STAYS)*Math.min(1, all);
    };
    for (let z=z0; z<=z1; z++){
      for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++){
        const px = FROM[0]+x*STEP, py = FROM[1]+y*STEP, pz = FROM[2]+z*STEP, e = direct(l, px, py, pz); if (!e || hidden(l, px, py, pz)) continue;
        const c = (z*Y+y)*X+x, i = c*4, m = c*3, k = e*.33*sign;               // a place in the air gets a quarter of it, and some that had bounced
        lost.grid[m] += k*cr; lost.grid[m+1] += k*cg; lost.grid[m+2] += k*cb;
        const left = dim(full.grid, grid, lost.grid, i, m), lean = v => Math.round(127.5+(v-127.5)*left);   // it no longer comes from one side
        grid[i+3] = lean(full.grid[i+3]); for (let q=0; q<4; q++) grid[half+i+q] = lean(full.grid[half+i+q]);
      }
      yield;
    }
    const [W,D] = GROUND, px = SIZE[0]/W, pz = SIZE[2]/D, [i0,i1] = range(l.at[0], FROM[0]+px/2, px, W), [j0,j1] = range(l.at[2], FROM[2]+pz/2, pz, D), B = 3;
    for (let j=j0; j<=j1; j+=B){                      // in squares of three by three: walls aren't known any finer
      for (let i=i0; i<=i1; i+=B){
        const x = FROM[0]+(i+1.5)*px, z = FROM[2]+(j+1.5)*pz, e = direct(l, x, .01, z); if (!e || hidden(l, x, .01, z)) continue;
        const k = e*1.3*sign*Math.max(0, l.at[1]/Math.hypot(x-l.at[0], l.at[1], z-l.at[2]));
        for (let v=j; v<Math.min(j+B, D); v++) for (let u=i; u<Math.min(i+B, W); u++){ const c = v*W+u, m = c*3; lost.ground[m] += k*cr; lost.ground[m+1] += k*cg; lost.ground[m+2] += k*cb; dim(full.ground, floorDots, lost.ground, c*4, m); }
      }
      yield;
    }
    return {x0,y0,z0,x1,y1,z1,i0,i1:Math.min(W-1,i1+B),j0,j1:Math.min(D-1,j1+B)};
  }
  /** Only the part that has changed goes to the graphics card. */
  function send(renderer, r){
    const gl = renderer.getContext(), tex = t => renderer.properties.get(t).__webglTexture;
    if (!tex(probes) || !tex(ground)){ probes.needsUpdate = ground.needsUpdate = true; return; }
    for (const [k,v] of [[gl.UNPACK_FLIP_Y_WEBGL,false],[gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false],[gl.UNPACK_ALIGNMENT,4]]) gl.pixelStorei(k, v);
    const rows = (w, h) => { gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w); gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, h); };
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_3D, tex(probes)); rows(X, Y);
    for (const more of [0, Z]) gl.texSubImage3D(gl.TEXTURE_3D, 0, r.x0,r.y0,r.z0+more, r.x1-r.x0+1,r.y1-r.y0+1,r.z1-r.z0+1, gl.RGBA, gl.UNSIGNED_BYTE, grid, (((r.z0+more)*Y+r.y0)*X+r.x0)*4);
    renderer.state.bindTexture(gl.TEXTURE_2D, tex(ground)); rows(GROUND[0], 0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.i0,r.j0, r.i1-r.i0+1,r.j1-r.j0+1, gl.RGBA, gl.UNSIGNED_BYTE, floorDots, (r.j0*GROUND[0]+r.i0)*4);
    rows(0, 0); gl.generateMipmap(gl.TEXTURE_2D);
  }

  const flag = new THREE.HemisphereLight(0, 0, 1);
  let grid = null, scene = null, changed = null, wanted = false, loading = null;
  const load = () => loading || (loading = fetch('assets/light/'+baked.file).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(data => {
    const head = 4 + new DataView(data).getUint32(0, true), all = new Uint8Array(data, head), size = X*Y*Z*8;
    const {still, cells, from, step} = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, head-4)));
    if (String([cells,from,step])!==String([CELLS,FROM,STEP]) || all.length!==size+GROUND[0]*GROUND[1]*4) throw Error('made for another grid');
    light.still = still; grid = all.subarray(0, size); floorDots = all.subarray(size);
    probes.image = {data:grid, width:X, height:Y, depth:Z*2};
    ground.image = {data:floorDots, width:GROUND[0], height:GROUND[1]};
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
    /** These lamps (of the map's `lamps`) give no light any more. walls: {cells, N, H, S, o}, 1 for every cell with a wall
        in it, S of them to a metre, N along x and z from -o, and H up. */
    out(list, where){
      const back = lampsOut.filter(l => !list.includes(l)), gone = list.filter(l => !lampsOut.includes(l));
      lampsOut = list; walls = where;
      for (const [some, sign] of [[back,-1],[gone,1]]) for (const l of some){
        const n = waiting.findIndex(w => w[0]===l); n<0 ? waiting.push([l, sign]) : waiting.splice(n, 1);      // not begun yet, so there is nothing to undo
      }
    },
    /** Once a frame, for that. most: how long it may take, in milliseconds. */
    frame(renderer, most=5){
      if (!grid || !work && !waiting.length) return;
      if (!full){ full = {grid:grid.slice(), ground:floorDots.slice()}; lost = {grid:new Float32Array(X*Y*Z*3), ground:new Float32Array(GROUND[0]*GROUND[1]*3)}; }
      for (const until = performance.now()+most; performance.now()<until;){
        work = work || redo(...waiting.shift()); const step = work.next(); if (!step.done) continue;
        work = null; if (light.on) send(renderer, step.value); if (!waiting.length) return;
      }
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
