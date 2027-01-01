/* Reflections, used on High and Ultra together with the baked light.
 *
 *   sky    a small picture all round of the sky and skyline, taken once. Smooth paint, metal and glass
 *          show it, blurred by how rough they are. The baked light says how much of it reaches a spot,
 *          so nothing indoors mirrors open sky.
 *   pools  the yard drawn a second time, upside down, for the water on the ground: only the part of the
 *          screen that has water in it, and not at all when none is near. Water shows the sky behind it.
 *
 * Low and Medium run exactly the shaders they always had: all of this sits behind the same switch as the
 * baked light, a second black sky light. The gun in your hands has a scene of its own, which gets three.
 * Must be loaded after baked-light.js and before any material is made. */
(function(){
  'use strict';
  /* where water can lie in the yard, [x0, z0, x1, z1] in metres, from tools/art/high/puddles.py. Other maps name their own. */
  const PUDDLES = [[-38,-10,-29,1],[-36,-26,-27,-17],[-29,-5,-28,-4],[-29,13,-25,18],[-27,6,-25,8],[-22,3,-15,7],[-19,-36,-13,-28],
    [-19,-15,-12,-7],[-18,-2,-15,1],[-18,1,-16,2],[-14,0,-8,4],[-14,26,-12,28],[-13,20,-11,24],[-10,18,-8,19],[-6,22,-3,23],
    [-5,-23,-3,-22],[-5,-19,-1,-16],[-4,8,-2,10],[-3,-21,-2,-20],[-2,-12,5,-1],[0,7,2,11],[3,-28,9,-22],[4,14,8,17],[4,21,6,23],
    [7,-3,13,2],[12,-25,17,-21],[15,15,20,21],[17,-2,28,4],[18,13,19,14],[20,-23,23,-21],[22,-19,28,-6],[25,-27,27,-25],
    [26,11,28,13],[28,-37,34,-31],[28,18,37,31]];
  const maps = window.IronholdMaps, WATER = maps?.get(maps.mapId(location.search)).puddles || PUDDLES;
  const FAR = 34, FADE = 10;                 // metres to the furthest water that mirrors the yard, and over how many it fades
  const SKY = 256, YARD_LAYER = 1, SKY_LAYER = 2;
  const off = {uniforms:{}, use(){}, draw(){}, resize(){}};
  window.IronholdMirror = off;
  if (typeof THREE==='undefined' || !THREE.DataTexture3D) return;

  const shared = v => { v.clone = () => v; return v; };       // three.js copies uniforms per material; one must do for all
  const target = (Kind, w, h) => new Kind(w, h, {type:THREE.HalfFloatType, format:THREE.RGBAFormat, minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter});
  const sky = target(THREE.WebGLCubeRenderTarget, SKY);
  sky.texture.generateMipmaps = true; sky.texture.minFilter = THREE.LinearMipmapLinearFilter;
  shared(sky.texture);
  /* turns a direction seen from the gun's own camera into the yard's; its last number is how much light is here */
  const gun = shared(new THREE.Matrix4());
  Object.assign(THREE.ShaderLib.physical.uniforms, {mirrorSky:{value:sky.texture}, mirrorGun:{value:gun}});

  const chunk = THREE.ShaderChunk;
  chunk.lights_physical_pars_fragment += `
    #if NUM_HEMI_LIGHTS > 1
    uniform samplerCube mirrorSky; uniform mat4 mirrorGun;
    /* below the horizon the picture has pale haze, where the yard's own ground is darker */
    vec3 skyToward( vec3 dir, float rough ) {
      return textureCubeLodEXT( mirrorSky, dir, 7.0 * rough * ( 1.7 - 0.7 * rough ) ).rgb * mix( 0.45, 1.0, smoothstep( - 0.25, 0.15, dir.y ) ); }
    #endif`;
  /* rough things scatter it too widely to show, so they skip the look-up */
  chunk.lights_fragment_end = `
    #if NUM_HEMI_LIGHTS > 1 && defined( RE_IndirectSpecular ) && ! defined( OWN_MIRROR )
    { float rough = material.specularRoughness;
      #if NUM_HEMI_LIGHTS > 2
        rough *= 0.55;                        // guns are made very dull, for lamps that would burn out on them
      #endif
      float gloss = 1.0 - smoothstep( 0.55, 0.8, rough );
      if ( gloss > 0.0 ) {
        vec3 dir = reflect( - geometry.viewDir, geometry.normal );
        #if NUM_HEMI_LIGHTS == 2
          dir = dir * mat3( viewMatrix ); vec3 open = bakedToward( dir );
        #else
          /* held against your chest: you hide what is behind and below, so its edges catch the sky and its sides stay dark */
          float facing = dir.z; dir = mat3( mirrorGun ) * dir;
          vec3 open = vec3( mirrorGun[ 3 ].w * 2.4 * smoothstep( - 0.3, 0.55, dir.y ) * ( 1.0 - 0.35 * max( facing, 0.0 ) ) );
        #endif
        radiance += gloss * open * skyToward( dir, rough );
      } }
    #endif\n` + chunk.lights_fragment_end;

  const flags = [0,1,2].map(() => new THREE.HemisphereLight(0, 0, 1));
  const eye = new THREE.PerspectiveCamera(), place = shared(new THREE.Matrix4()), turn = new THREE.Matrix4(), v = new THREE.Vector3();
  eye.layers.set(YARD_LAYER);
  /* The pools' own outline, laid down first: only where it is can anything else be drawn. The picture starts out
     as near as can be, so everything is hidden, and the outline pushes it as far away as can be. */
  const outline = new THREE.Scene(), water = {value:null};
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(WATER.flatMap(([a,b,c,d]) => [a,0,b, c,0,b, c,0,d, a,0,b, c,0,d, a,0,d]), 3));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms:{water}, side:THREE.DoubleSide, colorWrite:false, depthFunc:THREE.AlwaysDepth,
      vertexShader:'varying vec2 at; void main(){ at = vec2(position.x, -position.z)/76.0+0.5; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.0); gl_Position.z = gl_Position.w*0.999999; }',
      fragmentShader:'uniform sampler2D water; varying vec2 at; void main(){ if (texture2D(water, at).g < 0.44) discard; gl_FragColor = vec4(0.0); }'}));
    m.frustumCulled = false; m.layers.set(YARD_LAYER); outline.add(m);
  }
  let pools = null, on = false, taken = false, wide = 0, high = 0, samples = 0, sinceMarked = 0;

  /** The part of the picture with near water in it, as [left, top, right, bottom] from 0 to 1, or null. */
  function waterInView(from){
    let l=1, t=1, r=0, b=0;
    const {elements:p} = eye.projectionMatrix, near = eye.near;
    for (const [x0,z0,x1,z1] of WATER){
      const dx = Math.max(x0-from.x, 0, from.x-x1), dz = Math.max(z0-from.z, 0, from.z-z1);
      if (dx*dx+dz*dz > FAR*FAR) continue;
      const c = [[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(([x,z]) => v.set(x,0,z).applyMatrix4(eye.matrixWorldInverse).toArray());
      const seen = [];
      c.forEach((a, i) => {                                   // cut off what is behind the eye
        const n = c[(i+1)%4], in0 = a[2] < -near, in1 = n[2] < -near;
        if (in0) seen.push(a);
        if (in0!==in1){ const k = (-near-a[2])/(n[2]-a[2]); seen.push(a.map((q, j) => q+(n[j]-q)*k)); }
      });
      if (!seen.length) continue;
      let L=9, T=9, R=-9, B=-9;
      for (const [x,y,z] of seen){
        const X = .5-(p[0]*x+p[8]*z)/z/2, Y = .5+(p[5]*y+p[9]*z)/z/2;
        L = Math.min(L,X); R = Math.max(R,X); T = Math.min(T,Y); B = Math.max(B,Y);
      }
      if (R<=0 || L>=1 || B<=0 || T>=1) continue;
      l = Math.min(l,L); r = Math.max(r,R); t = Math.min(t,T); b = Math.max(b,B);
    }
    return r>l && b>t ? [l,t,r,b].map(n => Math.max(0, Math.min(1, n))) : null;
  }
  /* What water shows: lit, solid things, and lamps. Effects, name tags and anything see-through are left out. */
  function mark(scene){
    scene.traverse(o => {
      const m = o.material, g = o.geometry;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh){       // litter is too small to make out in water
        if (!g.boundingSphere) g.computeBoundingSphere();
        if (g.boundingSphere.radius*o.matrixWorld.getMaxScaleOnAxis() < 0.3) return;
      }
      if (o.isLight || (o.isMesh && m && (m.isMeshStandardMaterial || m.userData.glows) && !m.transparent && !m.userData.mesh)) o.layers.enable(YARD_LAYER);
    });
  }

  window.IronholdMirror = {
    /** Whether the pools are drawn at all. A map that always has baked light goes without on Low and Medium. */
    pools:true,
    /** For the ground's own shader: the drawn yard, and where a spot on the water lies in it. */
    uniforms:{mirrorPools:{value:shared(new THREE.Texture())}, mirrorPlace:{value:place}},
    /** Together with the baked light. gunScene: the scene of the gun in your hands. */
    use(want, gunScene){
      on = want; sinceMarked = 0;
      for (const f of flags) want ? gunScene.add(f) : gunScene.remove(f);
      if (!want){ sky.dispose(); if (pools) pools.dispose(); pools = null; }
      taken = false;
    },
    /** The picture of where water lies, from the ground's own shader. Until there is one, no water mirrors anything. */
    water(picture){ water.value = picture; },
    /** How big the pools' picture is against the screen's, and how many times each dot is sampled. */
    resize(w, h, n){ w = Math.ceil(w); h = Math.ceil(h); if (w!==wide || h!==high || n!==samples){ wide = w; high = h; samples = n; if (pools) pools.dispose(); pools = null; } },
    /** Before the yard itself is drawn. see(camera) gets things ready for another camera; far: what the sky picture shows. */
    draw(renderer, scene, camera, light, far, see){
      if (!on) return;
      gun.extractRotation(camera.matrixWorld); gun.elements[15] = light;
      const {autoUpdate, needsUpdate} = renderer.shadowMap, was = scene.autoUpdate;
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
      if (!taken){
        taken = true;
        for (const o of far) o.layers.enable(SKY_LAYER);
        const round = new THREE.CubeCamera(1, 400, sky);
        round.position.copy(camera.position); round.layers.set(SKY_LAYER);
        see(null); round.update(renderer, scene); see(camera);
      }
      place.elements.fill(0);                                 // says there is nothing to see in the water
      /* the same eye under the ground, looking up: turned over twice, so that faces still face the right way */
      camera.updateMatrixWorld();
      turn.copy(camera.matrixWorld);
      for (const i of [1,4,6,9,13]) turn.elements[i] *= -1;
      turn.decompose(eye.position, eye.quaternion, eye.scale);
      eye.fov = camera.fov; eye.aspect = camera.aspect; eye.near = camera.near; eye.far = camera.far; eye.zoom = camera.zoom;
      eye.clearViewOffset(); eye.updateMatrixWorld();
      const part = this.pools && wide && water.value && camera.position.y > 0.05 && waterInView(camera.position);
      if (part){
        if (!pools){
          pools = target(samples && THREE.WebGLMultisampleRenderTarget || THREE.WebGLRenderTarget, wide, high);
          if (samples) pools.samples = samples;
          pools.scissorTest = true;
        }
        const room = Math.ceil(high*.03), x = Math.max(0, Math.floor(part[0]*wide)-room), y = Math.max(0, Math.floor(part[1]*high)-room);
        const w = Math.min(wide, Math.ceil(part[2]*wide)+room)-x, h = Math.min(high, Math.ceil(part[3]*high)+room)-y;
        place.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
        eye.setViewOffset(wide, high, x, y, w, h);
        pools.viewport.set(x, high-y-h, w, h); pools.scissor.copy(pools.viewport);
        this.uniforms.mirrorPools.value = shared(pools.texture);
        if (sinceMarked-- <= 0){ mark(scene); sinceMarked = 120; }
        const alpha = renderer.getClearAlpha();
        renderer.setClearAlpha(0); renderer.setRenderTarget(pools);
        const {depth} = renderer.state.buffers;
        depth.setClear(0); renderer.clear(); depth.setClear(1);
        renderer.render(outline, eye);
        scene.autoUpdate = false;
        see(eye); renderer.render(scene, eye); see(camera);
        scene.autoUpdate = was; renderer.setClearAlpha(alpha);
      }
      Object.assign(renderer.shadowMap, {autoUpdate, needsUpdate});
    },
    /** After a graphics reset: take the sky again. */
    lost(){ taken = false; },
    GLSL:`
      uniform sampler2D mirrorPools; uniform mat4 mirrorPlace;
      /* what still water shows at a spot on it; way: from the eye; stir: how far ripples push it */
      vec3 waterShows( vec3 at, vec3 way, vec2 stir, float open ) {
        float solid = 0.0; vec4 seen = vec4( 0.0 );
        vec4 q = mirrorPlace * vec4( at.x, 0.0, at.z, 1.0 );
        if ( q.w > 0.0 ) {
          float near = 1.0 - smoothstep( ${(FAR-FADE).toFixed(1)}, ${FAR.toFixed(1)}, distance( at.xz, cameraPosition.xz ) );
          seen = texture2D( mirrorPools, q.xy / q.w + stir ) * near; open = mix( open, 1.0, near );
        }
        return seen.rgb + skyToward( normalize( vec3( way.x + stir.x, - way.y, way.z + stir.y ) ), 0.08 ) * open * ( 1.0 - seen.a );
      }`
  };
})();
