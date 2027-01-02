/* Rain, and what keeps it out.
 *
 * The same drops fall for everyone, at every graphics level: how far one can see is part of the game.
 * Each is a thin streak in a box around the camera, lit by the lamps near it, and left out wherever
 * something is above it. Where that is comes from one look at the finished map from straight above,
 * so a new roof keeps the rain out by itself. Splashes are extras.
 */
(function(){
  'use strict';
  const f = n => Number(n).toFixed(4), STEP = .1;              // heights in steps of 10 cm, up to 25.5 m

  /** How high the highest thing is at each spot of the map. */
  function roofs(half){
    const N = 512, wide = half+6, data = new Uint8Array(N*N*4), picture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    picture.minFilter = picture.magFilter = THREE.NearestFilter; picture.generateMipmaps = false; picture.flipY = false;
    /** Draws it, once. moving: whatever doesn't belong to the map, such as soldiers. */
    function look(renderer, scene, moving){
      const LAYER = 7, cam = new THREE.OrthographicCamera(-wide, wide, wide, -wide, 1, 80), rt = new THREE.WebGLRenderTarget(N, N, {minFilter:THREE.NearestFilter, magFilter:THREE.NearestFilter, format:THREE.RGBAFormat});
      cam.position.set(0, 60, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.layers.set(LAYER);
      const mine = new Set(), marked = []; for (const m of moving) m.traverse(o => mine.add(o));
      scene.traverse(o => { const m = o.material; if (o.isMesh && !o.isSkinnedMesh && !mine.has(o) && m && m.isMeshStandardMaterial && !m.transparent){ o.layers.enable(LAYER); marked.push(o); } });
      const was = {over:scene.overrideMaterial, target:renderer.getRenderTarget(), shadow:renderer.shadowMap.enabled, colour:renderer.getClearColor(new THREE.Color()), alpha:renderer.getClearAlpha()};
      scene.overrideMaterial = new THREE.ShaderMaterial({side:THREE.DoubleSide,
        vertexShader:'varying float up; void main(){\n#include <begin_vertex>\n#include <project_vertex>\nup = 60.0+mvPosition.z; }',
        fragmentShader:`varying float up; void main(){ gl_FragColor = vec4(clamp(up/${f(STEP*255)}, 0.0, 1.0), 0.0, 0.0, 1.0); }`});
      renderer.shadowMap.enabled = false; renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(true, true, false); renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, N, N, data);
      scene.overrideMaterial.dispose(); scene.overrideMaterial = was.over; renderer.shadowMap.enabled = was.shadow; renderer.setClearColor(was.colour, was.alpha); renderer.setRenderTarget(was.target); rt.dispose();
      for (const o of marked) o.layers.disable(LAYER);
      picture.needsUpdate = true;
    }
    /* the picture's first row is the south end: z grows downwards on it */
    const height = (x, z) => { const i = Math.floor((x+wide)/wide/2*N), j = Math.floor((wide-z)/wide/2*N); return i<0||j<0||i>=N||j>=N ? 0 : data[(j*N+i)*4]*STEP; };
    /** How much of the sky over this spot is roof, 0 to 1. */
    function cover(p){ let n = 0; for (let i=0;i<9;i++) if (height(p.x+(i%3-1)*1.3, p.z+((i/3|0)-1)*1.3)>p.y+.4) n++; return n/9; }
    return {look, height, cover, picture, wide};
  }

  function create({MAP, scene, camera, flash, time}){
    const roof = {value:null}, eye = {value:new THREE.Vector3()}, thick = {value:1}, smoke = window.IronholdSmoke;
    const lamps = MAP.lamps.filter(l => !['pendant','tube','signal'].includes(l.kind)), L = lamps.length;      // those out in the open
    const way = l => { const d = l.dir || [0,-1,0], n = Math.hypot(...d); return new THREE.Vector4(d[0]/n, d[1]/n, d[2]/n, l.dir ? Math.cos(l.cone*Math.PI/180) : -2); };
    const uniforms = {...smoke.uniforms(), roof, eye, thick, flash, time, lampAt:{value:lamps.map(l => new THREE.Vector3(...l.at))}, lampWay:{value:lamps.map(way)}, lampLight:{value:lamps.map(l => new THREE.Vector3(...l.color).multiplyScalar(l.strength))}};
    const SHARED = wide => `
      uniform sampler2D roof; uniform vec3 eye, lampAt[${L}], lampLight[${L}]; uniform vec4 lampWay[${L}]; uniform float time, flash, thick;
      varying vec4 vC;
      ${smoke.FADE}
      float top(vec2 at){ return texture2D(roof, vec2(at.x, -at.y)/${f(wide*2)}+0.5).r*${f(STEP*255)}; }
      /* what a drop catches: a little of the sky, and lamps, most of all with one behind it */
      vec3 caught(vec3 p){
        vec3 sum = vec3(0.075,0.088,0.115)+vec3(0.55,0.65,0.85)*flash, v = normalize(p-eye);
        for (int i=0; i<${L}; i++){ vec3 to = lampAt[i]-p; float d2 = dot(to,to); to /= sqrt(d2);
          float cone = smoothstep(lampWay[i].w-0.06, lampWay[i].w+0.10, dot(-to, lampWay[i].xyz)), past = max(dot(v,to), 0.0);
          sum += lampLight[i]*cone*(0.010+0.045*past*past*past)/(0.6+d2*0.16); }
        return sum;
      }`;
    /* ---- drops ---- */
    const DROPS = 4200, WIDE = 15, HIGH = 11, seed = (() => { let s = 11; return () => (s = s*16807%2147483647)/2147483647; })();
    const at = new Float32Array(DROPS*12), corner = new Float32Array(DROPS*8), index = [];
    for (let i=0;i<DROPS;i++){ const x = seed(), y = seed(), z = seed(); for (let k=0;k<4;k++){ at.set([x,y,z], (i*4+k)*3); corner.set([k&1 ? 1 : -1, k>>1], (i*4+k)*2); } index.push(i*4,i*4+1,i*4+2, i*4+1,i*4+3,i*4+2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('corner', new THREE.BufferAttribute(corner, 2)); g.setIndex(index);
    const see = {transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, uniforms};
    const drops = wide => new THREE.ShaderMaterial({...see, side:THREE.DoubleSide, vertexShader:`attribute vec2 corner; ${SHARED(wide)}
      void main(){
        vec3 box = vec3(${f(WIDE*2)}, ${f(HIGH)}, ${f(WIDE*2)}); float own = fract(position.x*91.7+position.z*37.3), quick = 8.6+2.2*own;
        vec3 fall = vec3(1.05+0.35*sin(time*0.31), -quick, -0.55);
        /* wrapped into a box that goes with the camera, a little more above it than below */
        vec3 p = position*box; p += fall*time; p = eye+mod(p-eye, box)-vec3(box.x*0.5, box.y*0.36, box.z*0.5);
        vec3 tail = p-fall*0.040; float over = top(p.xz);
        vec3 v = p-eye; float away = length(v);
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = vec4(0.0);
        if (p.y < over || away < 0.7) return;
        vec3 side = normalize(cross(v, fall))*max(0.0024, away*0.00075);
        vec3 q = mix(p, tail, corner.y)+side*corner.x;
        float edge = (1.0-smoothstep(${f(WIDE*.6)}, ${f(WIDE)}, length(v.xz)))*smoothstep(0.7, 2.0, away);
        vec4 mv = viewMatrix*vec4(q, 1.0);
        vC = vec4(caught(p)*edge*(0.55+0.45*own)*(1.0-0.75*corner.y)*smokeThrough(mv.xyz), 1.0);
        gl_Position = projectionMatrix*mv;
      }`, fragmentShader:'varying vec4 vC; void main(){ gl_FragColor = vec4(min(vC.rgb*0.85, vec3(0.6)), 1.0); }'});
    /* ---- splashes, on whatever is on top ---- */
    const SPLASH = 420, sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({length:SPLASH*3}, seed), 3));
    const splashes = wide => new THREE.ShaderMaterial({...see, vertexShader:`uniform float tall; ${SHARED(wide)}
      void main(){
        float life = time*3.6+position.y*9.0, turn = floor(life), age = fract(life);
        vec2 dice = fract(sin(vec2(dot(position.xz+turn*0.0137, vec2(127.1,311.7)), dot(position.zx+turn*0.0173, vec2(269.5,183.3))))*43758.5453);
        vec3 p = vec3(eye.x+(dice.x-0.5)*20.0, 0.0, eye.z+(dice.y-0.5)*20.0); p.y = top(p.xz)+0.05+0.10*age*(1.0-age)*4.0*0.6;
        vec4 mv = viewMatrix*vec4(p, 1.0); float away = -mv.z;
        vC = vec4(caught(p)*(1.0-age)*(1.0-smoothstep(6.0, 10.0, length(p.xz-eye.xz)))*smokeThrough(mv.xyz), 1.0);
        gl_Position = projectionMatrix*mv; gl_PointSize = clamp(tall*(0.022+0.035*age)/max(away, 0.5), 1.0, 9.0);
      }`, uniforms:{...uniforms, tall:{value:innerHeight}}, fragmentShader:`varying vec4 vC;
      void main(){ vec2 d = gl_PointCoord-vec2(0.5, 0.62); float a = smoothstep(0.38, 0.05, abs(d.x))*smoothstep(0.36, 0.0, abs(d.y)); gl_FragColor = vec4(min(vC.rgb*a*0.8, vec3(0.5)), 1.0); }`});
    let rain = null, splash = null;
    return {
      /** The roofs that keep it out. */
      under(roofs){
        roof.value = roofs.picture;
        rain = new THREE.Mesh(g, drops(roofs.wide)); splash = new THREE.Points(sg, splashes(roofs.wide));
        for (const o of [rain, splash]){ o.frustumCulled = false; o.renderOrder = 5; scene.add(o); }
      },
      frame(extras){ eye.value.copy(camera.position); splash.visible = extras; }
    };
  }
  window.IronholdRoofs = Object.freeze({create:roofs}); window.IronholdRain = Object.freeze({create});
})();
