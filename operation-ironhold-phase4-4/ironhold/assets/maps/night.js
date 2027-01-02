/* RAILHEAD: a freight station at night, just after rain.
 *
 *        west                                                            east
 *   alley | goods shed | platform | track 1 | track 2 | track 3 | yard, signal box (north), engine shed (south)
 *
 * Tracks run north-south. The platform, the goods shed's floor and the open boxcar on track 1 are all 1.1 m up, so
 * that one can be walked through from the next. A footbridge crosses all three tracks. Everything stands in the same
 * place in every room, because the lamps' light and shadows are worked out beforehand (tools/art/light).
 *
 * What the game checks (walking, bullets, sight lines) is plain boxes; what you see is built around them, and no more
 * than a few centimetres away. One can shoot, but not crawl, under the wagons.
 */
(function(){
'use strict';
const P = 1.1;                                  // platform, shed and wagon floors
const DECK = 4.9;                               // the footbridge
const TRACKS = [-6, 0, 6];

/* The lamps, for what hangs there, for the light worked out beforehand, and for their shine on wet ground.
   at, colour, strength, and for spots which way and how wide (degrees from the middle to the edge). */
const SODIUM = [1, .50, .16], COOL = [.70, .88, 1], WARM = [1, .66, .34], HEAD = [1, .88, .66];
const LAMPS = [
  ...[-18.5, -13].map(z => ({at:[-13,5.35,z], color:SODIUM, strength:39, kind:'canopy'})),
  ...[5, 9.8].map(z => ({at:[-13,5.35,z], color:SODIUM, strength:39, kind:'canopy'})),
  {at:[-22.5,4.9,-13], color:WARM, strength:41.6, kind:'pendant'},
  {at:[-22.5,4.9,-1.5], color:WARM, strength:41.6, kind:'pendant'},
  {at:[3,8.6,-25.5], color:COOL, strength:105, kind:'mast', dir:[0,-1,.35], cone:66},
  {at:[9.0,8.6,3.0], color:COOL, strength:95, kind:'mast', dir:[-.25,-1,-.1], cone:66},
  {at:[-9.4,8.6,20.5], color:SODIUM, strength:135, kind:'mast', dir:[.1,-1,0], cone:66},
  {at:[28.6,7.6,-7], color:SODIUM, strength:125, kind:'mast', dir:[-.5,-1,0], cone:68},
  {at:[11.5,7.6,26.5], color:COOL, strength:70, kind:'mast', dir:[.1,-1,-.3], cone:68},
  {at:[-28.6,7.6,14], color:SODIUM, strength:95, kind:'mast', dir:[.5,-1,.1], cone:68},
  ...[[17,8.5],[23,8.5],[17,17],[23,17]].map(([x,z]) => ({at:[x,5.55,z], color:COOL, strength:40.8, kind:'tube'})),
  {at:[19.5,5.95,-21], color:WARM, strength:22.4, kind:'pendant', drop:.2},
  {at:[-13,7.3,-6.35], color:SODIUM, strength:23.4, kind:'bracket'},
  {at:[10.5,7.3,-6.35], color:SODIUM, strength:23.4, kind:'bracket'},
  {at:[-27.55,4.0,-6.2], color:SODIUM, strength:20.8, kind:'bulkhead', face:[-1,0]},
  {at:[-21,4.0,6.55], color:SODIUM, strength:23.4, kind:'bulkhead', face:[0,1]},
  {at:[-.62,1.75,14.35], color:HEAD, strength:81.6, kind:'head', dir:[-.05,-.10,1], cone:24},
  {at:[.62,1.75,14.35], color:HEAD, strength:81.6, kind:'head', dir:[.05,-.10,1], cone:24},
  {at:[-3,4.55,-22.9], color:[1,.04,.02], strength:3.5, kind:'signal'},
  {at:[3,4.55,25.9], color:[1,.04,.02], strength:3.5, kind:'signal'}
];

/* where water stands, x, z and how wide */
const POOLS = [[10.8,-3.5,2.2],[12.0,11.5,1.5],[-12,18.5,3.0],[-20.5,12.5,2.6],[-25.5,20,2.9],[-15.5,25.5,2.5],[9.8,23.8,2.4],[16.5,26,2.3],[24.5,25.6,2.2],[14.5,-9.5,2.5],[23.5,-16.5,2.4],
  [12.5,-22,2.4],[26.2,-25.5,2.5],[-28.6,-12,1.5],[-28.5,0.5,1.4],[-16,-27,2.5],[-24,-25,2.6],[2.9,20.5,1.8],[-2.9,25.8,1.9],[3.0,-15.5,1.3],[-3,-3,1.1],[3,7.5,1.2],[10.4,-26.5,2.0],[12.2,18.3,1.3]];

function build(kit){
  const {THREE, scene, MAT, TEX, HALF, wayThrough, noWay, colliders, worldSolid, groundMesh, ceilMesh, mapRects, extraShadows,
         addCollider, mergeGeoms, metreUVs, sRGB, plainTex, loadPicture, finishTex, cvs, relief} = kit;
  const {seededRandom} = window.IronholdMapSeed;
  const PI = Math.PI, V3 = (x,y,z) => new THREE.Vector3(x,y,z);
  const dice = seededRandom('railhead'), rand = (a,b) => a+dice()*(b-a);

  /* ---- materials ---- */
  const std = (name, color, roughness, metalness, more) => Object.assign(new THREE.MeshStandardMaterial({color:sRGB(color), roughness, metalness, ...more}), {name});
  const picture = (name, srgb) => loadPicture(plainTex(srgb===false ? '#8080ff' : '#777777', srgb), 'night/'+name);
  const M = {
    brick : std('wall',  0xffffff, .93, .02, {map:picture('brick')}),
    sheet : std('metal', 0xaeb6b4, .55, .16, {map:picture('sheet')}),
    red   : std('container', 0x9a5442, .56, .12, {map:picture('wagon')}),
    rail  : std('metal', 0xa9adb0, .28, .30),
    iron  : std('metal', 0x50565a, .62, .18, {map:TEX.paint}),
    rust  : std('rust',  0x5d4234, .90, .06, {map:TEX.paint}),
    sleeper: std('wood', 0x83705c, .95, .02, {map:TEX.wood}),
    wood  : std('wood',  0x9a8160, .93, .02, {map:TEX.wood}),
    cream : std('wood',  0xc9bb98, .80, .02, {map:TEX.paint}),
    yellow: std('metal', 0xc79a22, .60, .08, {map:TEX.paint}),
    white : std('metal', 0xd2d2ca, .62, .05, {map:TEX.paint}),
    signal: std('metal', 0xa3261c, .55, .08, {map:TEX.paint}),
    tar   : std('concrete', 0xa2a5a6, .88, .03, {map:TEX.cast}),
    gravel: std('concrete', 0x8d8a84, .97, .0, {map:picture('ballast')}),
    glass : std('glass', 0x26323a, .12, .10, {transparent:true, opacity:.42, side:THREE.DoubleSide})
  };
  for (const [m, n] of [[M.brick,'brick'],[M.sheet,'sheet'],[M.red,'wagon'],[M.gravel,'ballast']]) relief.push([m, picture(n+'_n', false)]);
  const also = (name, of, color, more) => { const m = M[name] = of.clone(); Object.assign(m, {name:of.name, ...more}); m.color = sRGB(color); const r = relief.find(r => r[0]===of); if (r) relief.push([m, r[1]]); };
  also('green', M.red, 0x64825e); also('grey', M.red, 0x8b9090); also('blue', M.red, 0x3d6a98, {roughness:.42}); also('black', M.red, 0x646a6e, {roughness:.38});
  M.tankBlack = std('metal', 0x3a3f43, .36, .14, {map:TEX.paint}); M.tankGrey = std('metal', 0x9aa0a0, .42, .12, {map:TEX.paint});
  for (const k of ['rail','iron','rust','tankBlack','tankGrey']) M[k].userData.matter = 'thick-metal';   // beams, axles and full tanks: see multiplayer/materials.js
  /* lamps burn well above white, so that they glow */
  const glow = (r,g,b) => new THREE.MeshBasicMaterial({color:new THREE.Color(r,g,b), toneMapped:false, userData:{glows:true}});
  const lit = {sodium:glow(7.5,3.5,.9), cool:glow(5,6.2,7), warm:glow(6,3.7,1.7), head:glow(16,13.5,9.5), red:glow(9,.25,.12), pane:glow(.95,.58,.24), dim:glow(.34,.22,.10)};
  /* metres of surface that one copy of a picture covers */
  const TILE = new Map([[M.brick,1.9],[M.sheet,2.7],[M.gravel,1.6],[M.sleeper,1.6],[M.wood,1.6],[MAT.concrete,2.4],[M.tar,2.4]]);
  for (const k of ['red','green','grey','blue','black']) TILE.set(M[k], 2.2);

  /* ---- building with them ---- */
  const looks = new Map();                       // material -> shapes, merged at the end
  const _q = new THREE.Quaternion(), _e = new THREE.Euler();
  function look(g, mat, x, y, z, rx=0, ry=0, rz=0, cast=true){
    g.applyMatrix4(new THREE.Matrix4().compose(V3(x,y,z), _q.setFromEuler(_e.set(rx,ry,rz,'YXZ')), V3(1,1,1)));
    const key = cast ? mat : mat.uuid+'-';
    if (!looks.has(key)) looks.set(key, {mat, cast, list:[]});
    g.computeBoundingBox(); const s = g.boundingBox.getSize(V3()).toArray().sort((a,b) => a-b);
    g.userData.large = s[1]*s[2] > 1.6;          // worth drawing early, so that what is behind is left out
    looks.get(key).list.push(g); return g;
  }
  const block = (w,h,d,mat) => { const g = new THREE.BoxGeometry(w,h,d); metreUVs(g, w,h,d, TILE.get(mat)||2); return g; };
  /** A box by its middle; y is its foot. Only looks. */
  const bit = (w,h,d, x,y,z, mat, rx,ry,rz, cast) => look(block(w,h,d,mat), mat, x,y+h/2,z, rx,ry,rz, cast);
  const rod = (r,len, x,y,z, mat, axis='y', sides=10, r2=r) => look(new THREE.CylinderGeometry(r2,r,len,sides), mat, x,y,z, axis==='z'?PI/2:0, 0, axis==='x'?PI/2:0);
  const unseen = new Map();
  /** What the game checks. Options: collide, ground, ceiling, solid (bullets), map (its colour on the minimap). */
  function hull(w,h,d, x,y,z, mat, {collide=true, ground=true, ceiling=false, solid=true, map}={}){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
    m.position.set(x,y+h/2,z); m.visible = false; m.updateMatrixWorld(); scene.add(m);
    if (collide) addCollider(x,y,z,w,h,d);
    if (solid) worldSolid.push(m);
    if (ground) groundMesh.push(m);
    if (ceiling) ceilMesh.push(m);
    if (map) mapRects.push({x,z,w,d,c:map});
    return m;
  }
  const WALLS = '#3b4147', CARS = '#5a6068', LOW = '#3f464d', RAISED = '#2c3238';
  /** Seen and solid alike. */
  const wall = (w,h,d, x,y,z, mat, opt) => { bit(w,h,d, x,y,z, mat); return hull(w,h,d, x,y,z, mat, opt); };
  /* draws a footprint without anything there */
  const plan = (x0,z0,x1,z1,c) => mapRects.push({x:(x0+x1)/2, z:(z0+z1)/2, w:x1-x0, d:z1-z0, c});

  /** Steps along z from (z0, y0) up to (z1, y1). One walks on a smooth slope. Closed underneath, and railed if asked. */
  function steps(x0, x1, z0, z1, y0, y1, mat, {foot=0, rail=null, sides=true}={}){
    const w = x1-x0, n = Math.round((y1-y0)/.19), run = (z1-z0)/n, rise = (y1-y0)/n, x = (x0+x1)/2, up = Math.sign(run);
    for (let i=0;i<n;i++){ const top = y0+rise*(i+1); bit(w, sides ? top-foot : .07, Math.abs(run)+.02, x, sides ? foot : top-.07, z0+run*(i+.5), mat); }
    const pos = [], quad = (a,b,c,d) => pos.push(...a,...b,...c, ...a,...c,...d);
    const A=[x0,y0+.02,z0], B=[x1,y0+.02,z0], C=[x1,y1,z1], D=[x0,y1,z1], a=[x0,foot,z0], b=[x1,foot,z0], c=[x1,foot,z1], d=[x0,foot,z1];
    if (up<0){ quad(A,B,C,D); quad(b,c,C,B); quad(d,a,A,D); quad(c,d,D,C); } else { quad(D,C,B,A); quad(B,C,c,b); quad(D,A,a,d); quad(C,D,d,c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.visible = false; scene.add(m); worldSolid.push(m); groundMesh.push(m);
    const len = Math.abs(z1-z0), mid = (z0+z1)/2;
    if (rail){
      /* closed sides, so that one can only get on at the ends */
      addCollider(x0-.05, foot, mid, .1, y1+.3-foot, len); addCollider(x1+.05, foot, mid, .1, y1+.3-foot, len);
      const lean = Math.atan2(y1-y0, len)*-up, hyp = Math.hypot(len, y1-y0);
      for (const s of rail===2 ? [x0-.05, x1+.05] : [rail<0 ? x0-.05 : x1+.05]){
        for (const r of [.5,.98]) look(new THREE.BoxGeometry(.05,.05,hyp), M.iron, s, (y0+y1)/2+r, mid, lean);
        look(block(.05,.34,hyp,M.iron), M.iron, s, (y0+y1)/2-.06, mid, lean);
        for (let i=0;i<=n;i+=5) bit(.05,1,.05, s, y0+rise*i, z0+run*i, M.iron);
      }
    }
    if (y1-foot>1.6) addCollider(x, foot, z1-up*.12, w, y1-.2-foot, .24);    // the tall end
    plan(x0, Math.min(z0,z1), x1, Math.max(z0,z1), '#5d666e');
  }

  /* =========================================================================
     Ground: tarmac, stone under the tracks, and water standing where it is worn
     ========================================================================= */
  {
    const SPAN = HALF*2+16, S = 1024, [c,x] = cvs(S), at = m => (m+SPAN/2)/SPAN*S, k = S/SPAN;
    x.fillStyle = '#000'; x.fillRect(0,0,S,S);
    /* red: stone. Ragged along its edges. */
    const stone = (x0,z0,x1,z1) => { x.fillStyle = '#f00'; x.fillRect(at(x0),at(z0),(x1-x0)*k,(z1-z0)*k);
      for (let z=z0;z<z1;z+=.25) for (const e of [x0,x1]){ x.beginPath(); x.arc(at(e+rand(-.12,.12)),at(z),rand(.05,.24)*k,0,7); x.fill(); } };
    stone(-7.9,-38,7.9,38); stone(18.5,-13,21.5,3.2);
    /* green: how wet. Broad damp patches with pools in their middles. */
    x.globalCompositeOperation = 'lighter';
    const wet = (px,pz,r,much) => { const g = x.createRadialGradient(at(px),at(pz),0,at(px),at(pz),r*k); g.addColorStop(0,`rgba(0,255,0,${much})`); g.addColorStop(.55,`rgba(0,255,0,${much*.72})`); g.addColorStop(1,'rgba(0,255,0,0)'); x.fillStyle = g; x.fillRect(0,0,S,S); };
    for (const [px,pz,r] of POOLS){ wet(px,pz,r*1.25,.72); for (let i=0;i<5;i++) wet(px+rand(-r,r),pz+rand(-r,r)*.8,r*rand(.35,.8),.35); }
    for (let i=0;i<70;i++) wet(rand(-32,32),rand(-32,32),rand(1.2,4.5),rand(.06,.20));
    /* blue: worn and oily */
    for (let i=0;i<220;i++){ const px=rand(0,S),pz=rand(0,S),r=rand(4,46),g=x.createRadialGradient(px,pz,0,px,pz,r); g.addColorStop(0,`rgba(0,0,255,${rand(.06,.22)})`); g.addColorStop(1,'rgba(0,0,255,0)'); x.fillStyle=g; x.fillRect(px-r,pz-r,2*r,2*r); }
    const zones = finishTex(c,null,false); zones.wrapS = zones.wrapT = THREE.ClampToEdgeWrapping;
    /* paint on the tarmac */
    const PS = 2048, [pc,p] = cvs(PS), pa = m => (m+SPAN/2)/SPAN*PS, pk = PS/SPAN;
    const line = (x0,z0,x1,z1,w,col) => { p.strokeStyle=col; p.lineWidth=w*pk; p.beginPath(); p.moveTo(pa(x0),pa(z0)); p.lineTo(pa(x1),pa(z1)); p.stroke(); };
    const Y='rgba(214,168,44,.85)', W='rgba(214,214,206,.75)';
    line(8.4,-29,8.4,29,.12,Y); line(-8.4,15,-8.4,29,.12,Y);
    for (let i=0;i<5;i++) line(-29.5+i*3.1,20,-29.5+i*3.1,28.5,.10,W);
    for (let z=-28.4;z<-24.9;z+=.95) line(-8,z,8,z,.34,'rgba(214,214,206,.5)');       // the crossing
    p.fillStyle=W; p.textAlign='center'; p.textBaseline='middle';
    const words = (t,wx,wz,size,turn) => { p.save(); p.translate(pa(wx),pa(wz)); p.rotate(turn); p.font=`bold ${size*pk}px "Arial Narrow", Arial, sans-serif`; p.fillText(t,0,0); p.restore(); };
    words('GOODS IN',-23.5,15.6,1.5,0); words('KEEP CLEAR',11.0,7,1.0,-PI/2); words('STOP',10.0,-26.8,1.3,PI/2); words('NO SMOKING',17.5,-5.5,.95,0);
    p.globalCompositeOperation='destination-over'; p.fillStyle='rgba(92,94,93,.85)'; p.fillRect(pa(13),pa(3.2),14*pk,18.6*pk); p.globalCompositeOperation='destination-out';
    for (let i=0;i<620;i++){ const px=rand(0,PS),pz=rand(0,PS),r=rand(5,58),g=p.createRadialGradient(px,pz,0,px,pz,r); g.addColorStop(0,`rgba(0,0,0,${rand(.2,.9)})`); g.addColorStop(1,'rgba(0,0,0,0)'); p.fillStyle=g; p.fillRect(px-r,pz-r,2*r,2*r); }
    const paint = finishTex(pc,null,true); paint.wrapS = paint.wrapT = THREE.ClampToEdgeWrapping;

    const tarmac = picture('asphalt'), tarmacN = picture('asphalt_n', false), gravel = picture('ballast');
    const ground = M.ground = std('floor', 0xffffff, .94, .0, {map:tarmac});
    relief.push([ground, tarmacN]);
    /* on High and Ultra pools show the station upside down; otherwise only the lamps, worked out in the shader */
    const mirror = window.IronholdMirror, MIRROR = !!mirror.GLSL;
    if (MIRROR){ mirror.water(zones); ground.defines.OWN_MIRROR = ''; }
    const SHINE = LAMPS.filter(l => !['pendant','tube','signal'].includes(l.kind));      // those out in the open
    const shineLight = SHINE.map(l => V3(...l.color).multiplyScalar(l.strength)); SHINE.forEach((l,i) => kit.breaks.shines.push({lamp:LAMPS.indexOf(l), light:shineLight[i]}));
    ground.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, MIRROR ? mirror.uniforms : {}, {rainTime:window.IronholdWar.shown.time, tZones:{value:zones}, tStone:{value:gravel}, tLines:{value:paint},
        lampAt:{value:SHINE.map(l => V3(...l.at))}, lampLight:{value:shineLight}});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vAt; uniform sampler2D tZones, tStone, tLines; uniform float rainTime; uniform vec3 lampAt[${SHINE.length}], lampLight[${SHINE.length}];
          float pool, damp, stone;
          /* rings where drops land in a pool: one at a time in each cell of a grid */
          vec2 rings(vec2 at){
            vec2 cell = floor(at), h = fract(sin(vec2(dot(cell, vec2(127.1,311.7)), dot(cell, vec2(269.5,183.3))))*43758.5), d = at-cell-0.3-0.4*h;
            float age = fract(rainTime*1.7+h.x*7.0+h.y), r = length(d)+1e-4, off = r-age*0.5;
            return d/r*sin(off*42.0)*exp(-off*off*220.0)*(1.0-age);
          }`)
        .replace('void main() {', MIRROR ? `#if NUM_HEMI_LIGHTS == 2\n${mirror.GLSL}\n#endif\nvoid main() {` : 'void main() {')
        .replace('#include <map_fragment>', `
          vec2 spot = vec2( vAt.x, -vAt.z )/${SPAN.toFixed(1)}+0.5;
          vec3 zone = texture2D(tZones, spot).rgb; vec4 lines = texture2D(tLines, spot);
          vec3 tar = pow(texture2D(map, vAt.xz/3.0).rgb, vec3(2.2)), grit = pow(texture2D(tStone, vAt.xz/1.6).rgb, vec3(2.2));
          float lump = dot(grit, vec3(0.333));
          stone = smoothstep(0.35, 0.65, zone.r + (lump-0.09)*2.2);
          diffuseColor.rgb = mix(mix(tar*1.5, lines.rgb*lines.rgb*0.9, lines.a*0.85), grit*1.45, stone) * (1.0-0.55*zone.b);
          float low = zone.g - stone*0.34 - (lump-0.09)*stone*2.5;
          damp = smoothstep(0.05, 0.42, low); pool = smoothstep(0.50, 0.60, low);
          diffuseColor.rgb *= 1.0 - 0.50*damp - 0.34*pool;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.94, 0.42, damp*(1.0-stone*0.6)), 0.08, pool);')
        .replace('#include <normal_fragment_maps>', `
          #ifdef USE_NORMALMAP
            vec3 bump = (texture2D(normalMap, vAt.xz/3.0).xyz*2.0-1.0)*(1.0-stone);
            bump.xy += (vec2(dFdx(lump), dFdy(lump))*-3.0)*stone;
            vec2 ring = pool > 0.01 && distance(vAt, cameraPosition) < 22.0 ? (rings(vAt.xz*3.1)+rings(vAt.zx*4.3+7.0))*pool*0.30 : vec2(0.0);
            normal = normalize((viewMatrix*vec4(normalize(vec3(bump.x*0.9, 1.0, -bump.y*0.9)*vec3(1.0-pool,1.0,1.0-pool)+vec3(ring.x,0.0,ring.y)), 0.0)).xyz);
          #endif`)
        /* wet ground draws lamps out into long streaks towards you */
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          vec3 wetShine = vec3(0.0);
          if (damp > 0.10){
            vec3 way = normalize(vAt-cameraPosition), face = normalize(normal*mat3(viewMatrix));
            vec3 back = reflect(way, normalize(mix(vec3(0.0,1.0,0.0), face, 0.35*(1.0-pool))));
            float tight = mix(26.0, 900.0, pool);
            float skim = 0.03 + 0.97*pow(1.0-clamp(-way.y, 0.0, 1.0), 5.0);
            for (int i=0; i<${SHINE.length}; i++){
              vec3 to = lampAt[i]-vAt; float d = length(to); to /= d;
              /* measured apart: across the view it is narrow, along it wide */
              vec3 off = to-back; float side = dot(off, normalize(vec3(-way.z,0.0,way.x)));
              float along2 = max(dot(off,off)-side*side, 0.0);
              wetShine += lampLight[i]*exp(-tight*(side*side*1.6+along2*mix(0.10,0.8,pool)))/(6.0+d*d*0.18);
            }
            /* no lamp shows in the water where none shines, and the rest is sky */
            #if NUM_HEMI_LIGHTS == 2
              wetShine *= smoothstep(0.10, 0.45, max(bakedAll.r, bakedAll.b));
            #endif
            wetShine *= skim*mix(0.10*(damp-0.10), 1.0, pool);
            vec3 sky = vec3(0.030,0.040,0.060);
            ${MIRROR ? `#if NUM_HEMI_LIGHTS == 2
              float drawn = pool*mirrorPlace[3][3] == 0.0 ? 0.0 : pool*(1.0-smoothstep(24.0, 34.0, distance(vAt.xz, cameraPosition.xz)));
              if (pool > 0.01) sky = waterShows(vAt, way, face.xz*0.010, bakedSky);
              wetShine *= 1.0-drawn;
            #endif` : ''}
            wetShine += sky*(0.10+0.90*pow(1.0-clamp(-way.y, 0.0, 1.0), 3.4))*pool;
          }`)
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb += wetShine;\n#include <tonemapping_fragment>');
    };
    ground.customProgramCacheKey = () => 'railhead-ground';
    const g = new THREE.PlaneGeometry(SPAN,SPAN); g.rotateX(-PI/2);
    const m = new THREE.Mesh(g, ground); m.receiveShadow = true; scene.add(m);
    ground.userData.mesh = m; worldSolid.push(m); groundMesh.push(m);
  }

  /* ---- tracks ---- */
  const track = (x, z0, z1) => {
    for (const s of [-.72,.72]){
      bit(.15,.03,z1-z0, x+s,.055,(z0+z1)/2, M.rust); bit(.035,.10,z1-z0, x+s,.07,(z0+z1)/2, M.rust); bit(.072,.045,z1-z0, x+s,.155,(z0+z1)/2, M.rail);
    }
    for (let z=z0+.3;z<z1;z+=.68) bit(2.5,.13,.25, x+rand(-.03,.03),-.055,z+rand(-.03,.03), M.sleeper, 0,rand(-.012,.012),0, false);
  };
  for (const x of TRACKS) track(x,-37.5,37.5);
  track(20,-11.5,21);

  /* =========================================================================
     Wagons, lying along z. Each is a frame on two bogies, with a body on top.
     ========================================================================= */
  const wheel = (() => { const g = new THREE.CylinderGeometry(.46,.46,.13,22); const f = new THREE.CylinderGeometry(.50,.50,.035,22); f.translate(0,-.075,0); const h = new THREE.CylinderGeometry(.13,.15,.19,10);
    const m = mergeGeoms([g,f,h]); m.rotateZ(PI/2); return m; })();
  function bogie(x, z, mat=M.iron){
    for (const dz of [-.92,.92]){
      for (const s of [-1,1]){ const g = wheel.clone(); if (s<0) g.rotateY(PI); look(g, M.rust, x+s*.72,.64,z+dz); bit(.16,.24,.30, x+s*.96,.52,z+dz, mat); rod(.09,.05, x+s*1.06,.64,z+dz, M.rust,'x'); }
      rod(.07,1.5, x,.64,z+dz, M.rust,'x',8);
    }
    for (const s of [-1,1]){
      bit(.10,.16,2.5, x+s*.96,.74,z, mat); bit(.12,.34,.62, x+s*.98,.42,z, mat);
      for (const k of [-.16,0,.16]) rod(.055,.26, x+s*1.03,.60,z+k, M.rust,'y',8);
    }
    bit(1.9,.16,.5, x,.66,z, mat);
    hull(1.74,.94,2.84, x,.16,z, M.rust, {collide:false, ground:false});
  }
  function frame(x, z, len, mat=M.iron){
    for (const s of [-1.28,1.28]) bit(.12,.26,len, x+s,.82,z, mat);
    for (let k=-len/2+.5;k<len/2;k+=1.4) bit(2.5,.12,.12, x,.86,z+k, mat);
    for (const e of [-1,1]){
      bit(2.7,.34,.14, x,.76,z+e*(len/2), mat);
      for (const s of [-.87,.87]){ rod(.10,.42, x+s,.98,z+e*(len/2+.24), mat,'z',12); rod(.23,.05, x+s,.98,z+e*(len/2+.46), M.rail,'z',18); }
      bit(.16,.20,.34, x,.84,z+e*(len/2+.2), M.rust); rod(.035,.42, x+.22,.62,z+e*(len/2+.10), M.rust,'y',6);
      for (const s of [-1.22,1.22]){ bit(.34,.04,.30, x+s,.42,z+e*(len/2-.25), mat); for (const q of [-.15,.15]) bit(.03,.44,.03, x+s+q,.42,z+e*(len/2-.25), mat); }
    }
    for (const e of [-1,1]) bogie(x, z+e*(len/2-2.05), mat);
    /* brake gear between the bogies */
    rod(.20,1.0, x-.55,.66,z+.3, mat,'z',12); bit(.6,.34,.8, x+.7,.50,z-.5, mat);
    hull(2.66,.34,len, x,.76,z, M.iron, {collide:false, ground:false});
  }
  const ladder = (x, z, y0, y1, out, mat=M.iron) => { for (const s of [-.2,.2]) bit(.035,y1-y0,.035, x+(out?0:s),y0,z+(out?s:0), mat); for (let y=y0+.15;y<y1;y+=.3) bit(out?.03:.4,.03,out?.4:.03, x,y,z, mat); };
  /** Lettering on a side: text in white, weathered. */
  const signs = [];
  function sign(lines, w, h, x, y, z, ry, {color='rgba(226,224,214,.86)', back=null, wear=90}={}){ signs.push({lines,w,h,x,y,z,ry,color,back,wear}); }

  function boxcar(x, z, len, paint, {open=false, name}={}){
    frame(x, z, len);
    const W=2.9, y0=P, y1=3.72, half=len/2, DOOR=2.8;
    bit(W,.10,len, x,y0-.10,z, M.sleeper);
    /* sides: panels between posts, and a doorway in the middle */
    for (const s of [-1,1]){
      const sx = x+s*(W/2-.05), run = half-DOOR/2;
      for (const e of [-1,1]){
        bit(.08,y1-y0,run, sx,y0,z+e*(DOOR/2+run/2), paint);
        for (let k=0;k<=5;k++) bit(.07,y1-y0,.09, sx+s*.06,y0,z+e*(DOOR/2+.05+k*(run-.1)/5), paint);
      }
      for (const y of [y0,y1-.12]) bit(.10,.14,len, sx+s*.05,y,z, paint);
      bit(.09,.09,len*.82, sx+s*.14,y1-.06,z, M.iron); bit(.06,.07,len*.82, sx+s*.12,y0-.04,z, M.iron);       // door rails
      const dz = open ? z+s*(DOOR+.02) : z;
      bit(.07,y1-y0-.16,DOOR+.12, sx+s*.13,y0+.04,dz, paint);
      for (const k of [-1,-.33,.33,1]) bit(.05,y1-y0-.2,.08, sx+s*.18,y0+.06,dz+k*DOOR/2, paint);
      for (const y of [y0+.7,y0+1.7]) bit(.05,.08,DOOR, sx+s*.18,y,dz, paint);
      rod(.022,1.5, sx+s*.235,y0+1.2,dz+DOOR/2-.25, M.rail,'y',6);
    }
    for (const e of [-1,1]){ bit(W-.1,y1-y0,.08, x,y0,z+e*(half-.05), paint); for (const k of [-.95,-.32,.32,.95]) bit(.09,y1-y0,.07, x+k,y0,z+e*(half+.01), paint); bit(W,.12,.1, x,y1-.1,z+e*half, paint); }
    ladder(x+1.05, z+half+.1, .55, y1+.1, false); ladder(x-1.05, z-half-.1, .55, y1+.1, false);
    /* a shallow round roof */
    { const a = new THREE.CylinderGeometry(3.2,3.2,len+.1,14,1,false,-.475,.95); a.rotateX(-PI/2); const p = a.attributes.position; let top=-9; for (let i=0;i<p.count;i++) top=Math.max(top,p.getY(i)); a.translate(0,-top,0); look(a, M.tar, x,y1+.36,z); }
    for (let k=-half+.6;k<half;k+=1.6) bit(1.7,.03,.06, x,y1+.30,z+k, M.iron);
    bit(.5,.03,len-.3, x,y1+.37,z, M.wood);
    if (open){
      const t=.14, run = half-DOOR/2;
      for (const s of [-1,1]){ for (const e of [-1,1]) hull(t,y1-P,run, x+s*(W/2-.03),P,z+e*(DOOR/2+run/2), paint, {ground:false}); addCollider(x+s*(W/2+.07),P,z+s*(DOOR+.02),.12,2.3,DOOR); }
      for (const e of [-1,1]) hull(W,y1-P,t, x,P,z+e*(half-.05), paint, {ground:false});
      hull(W,.30,len, x,P-.30,z, M.wood, {collide:false}); addCollider(x,0,z,W,P,len);
      hull(W,.34,len, x,y1,z, M.tar, {collide:false, ceiling:true}); addCollider(x,y1,z,W,.3,len);
      for (const s of [-1,1]) wayThrough('z',x+s*(W/2-.05),[z-DOOR/2,z+DOOR/2,P,y1],.12);
      mapRects.push({x,z,w:W,d:DOOR,c:RAISED}); for (const e of [-1,1]) mapRects.push({x,z:z+e*(DOOR/2+run/2),w:W,d:run,c:CARS});
      for (let i=0;i<3;i++) bit(.9,.14,1.1, x-.7,P+i*.14,z-half+1.1, M.wood, 0,rand(-.1,.1),0);
      hull(1,.44,1.2, x-.7,P,z-half+1.1, M.wood);
    } else {
      hull(W+.1,y1+.3-P,len, x,P,z, paint); addCollider(x,0,z,W+.1,P,len); plan(x-W/2,z-half,x+W/2,z+half,CARS);
    }
    extraShadows.push({x,z,hw:1.3,hd:half,s:.5});
    for (const s of [-1,1]){ const sx = x+s*(W/2+.095); sign([name||'IHF 20417', 'TARE 21-400   MAX 58 T'], 2.3,.62, sx,y0+1.95,z-s*(half-1.5)*-1, s*PI/2); }
  }
  function tank(x, z, len, paint){
    frame(x, z, len);
    const r=1.28, y=2.52, L=len-.7;
    const body = new THREE.CylinderGeometry(r,r,L-.7,30,1,true); body.rotateX(PI/2); { const uv=body.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getY(i)*4,uv.getX(i)*3.6); } look(body, paint, x,y,z);
    for (const e of [-1,1]){ const cap = new THREE.SphereGeometry(r,30,8,0,PI*2,0,PI/2); cap.scale(1,.28,1); cap.rotateX(e*PI/2); { const uv=cap.attributes.uv, q=cap.attributes.position; for (let i=0;i<uv.count;i++) uv.setXY(i,q.getX(i)/2.2,q.getY(i)/2.2); } look(cap, paint, x,y,z+e*(L/2-.35)); }
    for (const k of [-.36,-.12,.12,.36]){ const b = new THREE.CylinderGeometry(r+.025,r+.025,.09,30,1,true); b.rotateX(PI/2); look(b, M.iron, x,y,z+k*L); }
    for (const k of [-.36,.36]){ bit(2.3,.6,.35, x,1.0,z+k*L, M.iron); }
    rod(.42,.34, x,y+r+.1,z, paint,'y',20); rod(.46,.06, x,y+r+.28,z, M.iron,'y',20);
    bit(.55,.04,L-1, x+.62,y+r-.12,z, M.iron); bit(.55,.04,L-1, x-.62,y+r-.12,z, M.iron);
    for (const s of [-.9,.9]) for (let k=-L/2+.8;k<=L/2-.7;k+=1.35) bit(.03,.72,.03, x+s,y+r-.14,z+k, M.iron);
    for (const s of [-.9,.9]) for (const h of [.34,.7]) bit(.03,.03,L-1.3, x+s,y+r-.14+h,z, M.iron);
    for (const s of [-1,1]){ ladder(x+s*1.36, z+s*.9, .8, y+r, true); sign(['FUEL OIL', 'NO NAKED LIGHTS'], 2.6,.74, x+s*(r+.03),y+.1,z-s*2.2, s*PI/2); }
    /* eight-sided for bullets, a box for feet */
    { const g = new THREE.CylinderGeometry(r,r,L,12); g.rotateX(PI/2); const m = new THREE.Mesh(g, paint); m.position.set(x,y,z); m.visible=false; m.updateMatrixWorld(); scene.add(m); worldSolid.push(m); groundMesh.push(m); }
    hull(.8,.5,.8, x,y+r-.15,z, paint, {collide:false});
    addCollider(x,0,z,2.66,y+r,len); plan(x-r,z-len/2,x+r,z+len/2,CARS); extraShadows.push({x,z,hw:1.2,hd:len/2,s:.5});
  }
  function flat(x, z, len){
    frame(x, z, len); bit(2.8,.10,len, x,P-.10,z, M.sleeper);
    for (const s of [-1.44,1.44]) for (let k=-len/2+.7;k<len/2;k+=1.9) bit(.07,.34,.10, x+s,P-.16,z+k, M.iron);
    hull(2.84,.3,len, x,P-.3,z, M.wood, {collide:false}); addCollider(x,0,z,2.84,P,len);
    plan(x-1.42,z-len/2,x+1.42,z+len/2,RAISED); extraShadows.push({x,z,hw:1.3,hd:len/2,s:.5});
  }
  function hopper(x, z, len, paint){
    frame(x, z, len);
    const y1=3.0, half=len/2, W=2.86;
    for (const s of [-1,1]){ bit(.08,y1-P,len, x+s*(W/2-.04),P,z, paint); for (let k=-half+.1;k<=half;k+=1.18) bit(.09,y1-P,.10, x+s*(W/2+.03),P,z+k, paint); bit(.16,.13,len+.06, x+s*(W/2),y1-.06,z, paint);
      sign(['IHF 7731', 'STONE'], 1.7,.62, x+s*(W/2+.085),P+.95,z+s*(half-2.35), s*PI/2); }
    for (const e of [-1,1]){ bit(W,y1-P,.08, x,P,z+e*(half-.04), paint); bit(W+.1,.13,.16, x,y1-.06,z+e*half, paint); for (const k of [-.7,0,.7]) bit(.10,y1-P,.08, x+k,P,z+e*(half+.03), paint); }
    bit(2.3,.5,len-2.6, x,.78,z, paint);
    ladder(x-1.1, z+half+.1, .55, y1, false);
    /* heaped stone */
    const g = new THREE.PlaneGeometry(W-.16,len-.16,10,44); g.rotateX(-PI/2); const p=g.attributes.position;
    for (let i=0;i<p.count;i++){ const a=p.getX(i)/(W/2), b=p.getZ(i); p.setY(i, .42*(1-a*a)*(.62+.38*Math.cos(b*1.55+.6))+rand(-.035,.035)); }
    { const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*1.8,uv.getY(i)*len/1.6); } g.computeVertexNormals(); look(g, M.gravel, x,y1-.30,z);
    hull(W+.06,y1-P,len, x,P,z, paint); addCollider(x,0,z,W+.06,P,len); plan(x-W/2,z-half,x+W/2,z+half,CARS); extraShadows.push({x,z,hw:1.3,hd:half,s:.5});
  }
  /** A diesel shunter, nose towards +z. */
  function engine(x, z, len){
    frame(x, z, len, M.iron);
    const half=len/2, hz=z+1.3, HL=len-3.6, CZ=z-half+2.25;
    bit(2.8,.14,len, x,P-.14,z, M.iron);
    bit(1.9,1.62,HL, x,P,hz+.35, M.blue); bit(1.96,.12,HL+.06, x,P+1.5,hz+.35, M.blue);
    bit(1.5,.12,HL-.3, x,P+1.62,hz+.35, M.blue);
    for (let i=0;i<7;i++){ for (const s of [-1,1]){ bit(.03,1.15,.9, x+s*.965,P+.2,hz-HL/2+1.0+i*1.02>hz+HL/2 ? hz : hz-HL/2+1.0+i*.9, M.blue); for (let j=0;j<5;j++) bit(.035,.045,.66, x+s*.985,P+.38+j*.19,hz-HL/2+1.0+i*.9, M.iron); } }
    const nose = hz+.35+HL/2;
    bit(1.3,1.0,.05, x,P+.35,nose+.01, M.iron); for (let i=0;i<9;i++) bit(1.24,.035,.05, x,P+.42+i*.105,nose+.04, M.rail);
    for (let i=-4;i<5;i++) bit(.2,.34,.03, x+i*.3,.76,z+half+.085, i&1?M.yellow:M.iron, 0,0,.5);              // wasp stripes
    bit(2.72,.10,.05, x,P+1.15,0, M.yellow).translate(0,-50,0);
    for (const s of [-1,1]) bit(.03,.12,HL, x+s*.97,P+1.30,hz+.35, M.yellow);
    for (const s of [-.62,.62]){ rod(.20,.16, x+s,1.75,nose+.05, M.iron,'z',18); rod(.155,.05, x+s,1.75,nose+.14, lit.head,'z',18); }
    rod(.14,.5, x+.4,P+1.95,hz+1.5, M.iron,'y',12); bit(.5,.2,.9, x-.3,P+1.74,hz-.6, M.iron);
    /* cab */
    const cw=2.72, ch=2.62, cd=2.5;
    bit(cw,1.15,cd, x,P,CZ, M.blue); bit(cw+.16,.12,cd+.3, x,P+ch,CZ, M.tar);
    for (const sx of [-1,1]) for (const sz of [-1,1]) bit(.16,ch-1.15,.16, x+sx*(cw/2-.08),P+1.15,CZ+sz*(cd/2-.08), M.blue);
    bit(cw,.26,cd, x,P+ch-.26,CZ, M.blue); bit(.12,ch-1.15,.08, x,P+1.15,CZ+cd/2-.04, M.blue); bit(.12,ch-1.15,.08, x,P+1.15,CZ-cd/2+.04, M.blue);
    for (const s of [-1,1]){ kit.breaks.panes.push({along:'z', at:x+s*(cw/2-.03), hole:[CZ-cd/2+.15,CZ+cd/2-.15,P+1.14,P+2.36], cols:1}, {along:'x', at:CZ+s*(cd/2-.03), hole:[x-cw/2+.15,x+cw/2-.15,P+1.14,P+2.36], cols:2}); }
    bit(1.2,.9,.5, x,P+.55,CZ+.7, M.iron); bit(.5,.06,.4, x+.1,P+1.46,CZ+.7, lit.dim);
    /* walkway rails */
    for (const s of [-1,1]){ for (let k=0;k<5;k++) bit(.035,.95,.035, x+s*1.34,P,hz-HL/2+.6+k*(HL-.5)/4, M.white); bit(.035,.035,HL-.4, x+s*1.34,P+.93,hz+.35, M.white); ladder(x+s*1.38, CZ-.2, .3, P+.1, true, M.white);
      sign(['IRONHOLD FREIGHT'], 3.4,.42, x+s*.985,P+1.02,hz+.6, s*PI/2, {wear:30}); sign(['08 117'], 1.1,.36, x+s*(cw/2+.02),P+.66,CZ, s*PI/2, {wear:20}); }
    hull(1.96,1.74,HL, x,P,hz+.35, M.blue).userData.matter='thick-metal'; hull(cw,ch+.1,cd, x,P,CZ, M.blue); hull(2.8,.3,len, x,P-.3,z, M.iron, {collide:false}); addCollider(x,0,z,2.8,P,len);
    plan(x-1.4,z-half,x+1.4,z+half,CARS); extraShadows.push({x,z,hw:1.3,hd:half,s:.55});
  }

  boxcar(-6,-14.9,10.6, M.red, {name:'IHF 20417'});
  boxcar(-6,-.9,10.6, M.grey, {open:true, name:'IHF 20388'});
  tank(-6,13.1,9.6, M.tankBlack);
  tank(0,-20,9.6, M.tankGrey);
  flat(0,-5.6,11);
  engine(0,8.9,10.4);
  hopper(6,-13.2,10.2, M.green);
  boxcar(6,1.4,10.6, M.green, {name:'IHF 20562'});
  boxcar(6,16.3,10.6, M.red, {name:'IHF 20449'});

  /* ---- small things that stand about ---- */
  const CRATE = 1.25, TINTS = [0xd8c39c, 0xc2a679, 0xa98d64], crates = [];
  const crate = (x,y,z,turn=0) => { crates.push({x,y:y+CRATE/2,z,rotY:turn,color:TINTS[crates.length%3]}); const w = CRATE*(1+.25*Math.abs(Math.sin(2*turn))); addCollider(x,y,z,w,CRATE,w); if (y<.1||y===P) mapRects.push({x,z,w:CRATE,d:CRATE,c:'#4a4238'}); };
  const drums = [], DRUM = [0xb8402c, 0x6f7d64, 0x7d8288, 0x8a6a3c];
  const drum = (x,y,z,c=0) => { drums.push({x,y:y+.475,z,rotY:x*7+z,color:DRUM[c]}); addCollider(x,y,z,.76,.95,.76); if (y<2) mapRects.push({x,z,w:.72,d:.72,c:'#4a4a48'}); };
  function pallet(x,y,z,turn=0,n=1){
    const c=Math.cos(turn), s=Math.sin(turn);
    for (let k=0;k<n;k++){ const py=y+k*.155;
      for (let i=-1;i<2;i++) bit(1.18,.09,.10, x+s*i*.44,py,z+c*i*.44, M.sleeper, 0,turn,0);
      for (let i=-2;i<3;i++) bit(1.18,.03,.18, x+s*i*.24,py+.10,z+c*i*.24, M.wood, 0,turn,0); }
    hull(1.2,n*.155,1.2, x,y,z, M.wood, {collide:n>2}); extraShadows.push({x,z,hw:.6,hd:.6,s:y<.1?.5:0});
  }
  /** Timber or rails in a neat pile along z. */
  function pile(x,y,z,len,mat,{w=.26,h=.16,across=7,high=4,map=true}={}){
    for (let j=0;j<high;j++){ const n=across-(j>1?j-1:0); for (let i=0;i<n;i++) bit(w-.015,h-.01,len+rand(-.12,.12), x+(i-(n-1)/2)*w,y+j*(h+.05)+.06,z+rand(-.05,.05), mat); for (const k of [-.34,.34]) bit(across*w,.05,.09, x,y+j*(h+.05),z+k*len, M.wood); }
    hull(across*w,high*(h+.05)+.02,len, x,y,z, mat, {map:map?LOW:undefined}); extraShadows.push({x,z,hw:across*w/2,hd:len/2,s:y<.1?.6:0});
  }
  function barrier(x,z,turn){                    // a concrete road barrier
    const sh = new THREE.Shape([[-.30,0],[.30,0],[.30,.12],[.13,.38],[.09,.95],[-.09,.95],[-.13,.38],[-.30,.12]].map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(sh,{depth:2.5,bevelEnabled:false}); g.translate(0,0,-1.25); { const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2.4,uv.getY(i)/2.4); }
    look(g, MAT.concrete, x,0,z, 0,turn,0); for (const k of [-.8,0,.8]) bit(.62,.10,.30, x+Math.sin(turn)*k,.10,z+Math.cos(turn)*k, M.yellow, 0,turn,0);
    const side = Math.abs(Math.sin(turn))>.5; hull(side?2.5:.5,.95,side?.5:2.5, x,0,z, MAT.concrete, {map:'#4e555c'}); extraShadows.push({x,z,hw:side?1.25:.3,hd:side?.3:1.25,s:.6});
  }

  /* flat wagon's load: crates and timber, with a gap to fight from */
  crate(-.65,P,-9.9,.06); crate(.7,P,-9.7,-.04); crate(-.55,P+CRATE,-9.8,.1); pile(0,P,-5.2,3.2,M.wood,{across:9,high:5,w:.28}); crate(.1,P,-1.5,.2);

  /* =========================================================================
     Platform, canopies, footbridge
     ========================================================================= */
  {
    const X0=-18, X1=-8, Z0=-22, Z1=12, cx=(X0+X1)/2, cz=(Z0+Z1)/2;
    bit(X1-X0-.5,P-.02,Z1-Z0, cx-.25,0,cz, M.tar); bit(.55,.16,Z1-Z0, X1-.27,P-.16,cz, MAT.concrete); bit(.35,P-.16,Z1-Z0, X1-.35,0,cz, M.brick);
    bit(.34,.012,Z1-Z0, X1-.72,P-.003,cz, M.yellow, 0,0,0, false); bit(.16,.012,Z1-Z0, X1-1.15,P-.003,cz, M.white, 0,0,0, false);
    for (const z of [Z0,Z1]) bit(X1-X0,P,.3, cx,0,z+(z<0?.1:-.1), M.brick);
    hull(X1-X0,P,Z1-Z0, cx,0,cz, MAT.concrete); plan(X0,Z0,X1,Z1,RAISED);
    /* ways up: a ramp at the south end, steps at the north, and steps from the track between two wagons */
    {
      const w=4.4, x=-15.6, len=4.2, g = new THREE.BufferGeometry(), a=x-w/2, b=x+w/2, z0=Z1+len, z1=Z1-.02;
      const q=(A,B,C,D)=>[...A,...B,...C,...A,...C,...D];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...q([a,.01,z0],[b,.01,z0],[b,P,z1],[a,P,z1]), ...q([b,0,z0],[b,0,z1],[b,P,z1],[b,.01,z0]), ...q([a,0,z1],[a,0,z0],[a,.01,z0],[a,P,z1])],3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0,0,w/2.4,0,w/2.4,len/2.4, 0,0,w/2.4,len/2.4,0,len/2.4, ...[1,2].flatMap(()=>[0,0,len/2.4,0,len/2.4,P/2.4, 0,0,len/2.4,P/2.4,0,0])],2));
      g.computeVertexNormals(); const m = new THREE.Mesh(g, MAT.concrete); m.receiveShadow = m.castShadow = true; scene.add(m); worldSolid.push(m); groundMesh.push(m);
      for (const s of [a-.06,b+.06]){ addCollider(s,0,Z1+len*.38,.12,P+.9,len*.72); for (const r of [.5,.98]) look(new THREE.BoxGeometry(.05,.05,Math.hypot(len,P)), M.iron, s,P/2+r,Z1+len/2, Math.atan2(P,len)); for (let k=0;k<4;k++) bit(.05,1,.05, s,P-P*k/3.2,Z1+len*k/3.2, M.iron); }
      plan(a,Z1,b,z0,'#5d666e');
    }
    steps(-16,-12.6, Z0-2.1,Z0, 0,P, MAT.concrete, {rail:2});
    { /* wooden steps, across the track's stones */
      const n=5; for (let i=0;i<n;i++) bit(.34,.06,1.5, -6.15-i*.34,P*(i+1)/(n+.0)-.06,5.95, M.wood); for (const s of [5.22,6.68]) look(new THREE.BoxGeometry(2.1,.2,.06), M.sleeper, -6.95,P/2-.02,s, 0,0,-Math.atan2(P,1.75));
      const g = new THREE.BufferGeometry(), a=5.2, b=6.7, f=-6.0, t=-7.98; g.setAttribute('position', new THREE.Float32BufferAttribute([f,.02,a, t,P,a, t,P,b, f,.02,a, t,P,b, f,.02,b],3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, M.wood); m.visible=false; scene.add(m); worldSolid.push(m); groundMesh.push(m); plan(-8,5.2,-6,6.7,'#5d666e');
    }
    /* plates into the open boxcar */
    bit(.95,.05,2.2, -7.7,P-.02,-.9, M.iron, 0,0,.0); hull(1.1,.06,2.4, -7.7,P-.05,-.9, M.iron, {collide:false}); addCollider(-7.75,0,-.9,.6,P-.06,2.4);

    /* canopies: iron posts, a shallow roof in sheet, lamps along the middle */
    for (const [z0,z1] of [[-21.4,-10.2],[2.6,11.4]]){
      const len=z1-z0, mz=(z0+z1)/2, y=P+4.6;
      for (const s of [-1,1]) look(block(3.95,.07,len,M.sheet), M.sheet, -13.3+s*1.95,y+.18,mz, 0,0,s*.10);
      for (const s of [-1,1]){ bit(.09,.42,len, -13.3+s*3.9,y-.34,mz, M.cream); for (let z=z0+.12;z<z1;z+=.24) bit(.05,.14,.13, -13.3+s*3.9,y-.47,z, M.cream); }
      for (const z of [z0,z1]) bit(7.8,.34,.07, -13.3,y-.14,z, M.cream);
      for (let i=0;i<4;i++){ const z=z0+.7+i*(len-1.4)/3;
        bit(7.7,.14,.10, -13.3,y-.06,z, M.iron);
        for (const x of [-16.2,-10.4]){ rod(.085,4.5, x,P+2.25,z, M.iron,'y',12); rod(.15,.5, x,P+.25,z, M.iron,'y',12); rod(.13,.10, x,P+4.0,z, M.iron,'y',12); for (const s of [-1,1]) look(new THREE.BoxGeometry(.06,.95,.06), M.iron, x+s*.33,P+4.15,z, 0,0,-s*.78);
          hull(.24,4.5,.24, x,P,z, M.iron, {ground:false}); } }
      hull(7.9,.16,len, -13.3,y+.05,mz, M.sheet, {collide:false, ceiling:true});
    }
    /* what waits on it */
    const bench = (x,z,turn) => { const c=Math.cos(turn), s=Math.sin(turn); for (let i=0;i<4;i++) bit(1.7,.035,.095, x+s*(i*.115-.17),P+.44,z+c*(i*.115-.17), M.wood, 0,turn,0); for (let i=0;i<3;i++) bit(1.7,.10,.03, x-s*.25,P+.58+i*.14,z-c*.25, M.wood, 0,turn,0); for (const k of [-.7,.7]) bit(.06,.9,.5, x+c*k,P,z-s*k, M.iron, 0,turn,0); const q=Math.abs(s)>.5; hull(q?.6:1.75,.95,q?1.75:.6, x,P,z, M.wood); };
    bench(-17.45,-8.2,PI/2); bench(-17.45,8.8,PI/2); bench(-10.4,-15.8,PI/2);
    crate(-10.1,P,8.2,.05); crate(-10.2,P,9.55,-.07); crate(-10.15,P+CRATE,8.9,.02); crate(-12.2,P,-20.2,.1); crate(-10.9,P,-20.5,-.06); crate(-11.5,P,2.9,.3);
    drum(-16.6,P,-19.9,1); drum(-15.8,P,-20.3,0); drum(-16.3,P,3.6,2); pallet(-9.9,P,-12.0,.1,5); pallet(-16.9,P,1.0,.05,2); pile(-9.6,P,-4.6,2.0,M.wood,{across:4,high:4});
    /* a luggage trolley */
    { const x=-15.4,z=-11.6; bit(1.0,.06,1.9, x,P+.45,z, M.wood); for (const s of [-1,1]) for (const k of [-.65,.65]){ rod(.19,.06, x+s*.44,P+.19,z+k, M.iron,'x',14); } bit(.95,.8,.05, x,P+.5,z-.9, M.iron); bit(.7,.45,.6, x,P+.51,z+.3, M.cream, 0,.1,0); bit(.5,.35,.7, x-.05,P+.51,z-.45, M.rust); hull(1.0,.95,1.9, x,P,z, M.wood); }
    sign(['RAILHEAD'], 3.4,.62, -13.3,P+3.72,11.48, 0, {back:'#10283c', color:'#e8e4d6', wear:16}); sign(['RAILHEAD'], 3.4,.62, -13.3,P+3.72,-21.48, PI, {back:'#10283c', color:'#e8e4d6', wear:16});
    sign(['PLATFORM  1'], 1.8,.44, -13.3,P+3.55,2.5, PI, {back:'#10283c', color:'#e8e4d6', wear:12});
  }
  {
    /* footbridge: z -8.75..-6.75 across everything, with steps down to the platform and to the east yard */
    const z=-7.75, w=2.0, X0=-14, X1=11.4, len=X1-X0, cx=(X0+X1)/2;
    for (const s of [-1,1]) bit(len,.42,.10, cx,DECK-.42,z+s*(w/2), M.iron);
    for (let x=X0+.12;x<X1;x+=.25) bit(.22,.05,w, x,DECK-.05,z, M.wood, 0,0,0, x%1<.25);
    for (let x=X0+.4;x<X1;x+=1.6) bit(.08,.16,w, x,DECK-.22,z, M.iron);
    hull(len,.3,w, cx,DECK-.3,z, M.wood, {collide:false, ceiling:true});
    /* plated parapets: cover to the waist when crouched. Open where the steps arrive. */
    const side = (x0,x1,s) => { const l=x1-x0, mx=(x0+x1)/2; bit(l,.72,.04, mx,DECK,z+s*w/2, M.green); for (let x=x0;x<=x1+.01;x+=l/Math.round(l/1.5)) bit(.07,1.12,.09, x,DECK,z+s*w/2, M.iron); for (const h of [.72,1.08]) bit(l,.055,.07, mx,DECK+h,z+s*w/2, M.iron);
      hull(l,.76,.10, mx,DECK,z+s*w/2, M.green, {ground:false}); addCollider(mx,DECK,z+s*w/2,l,1.12,.10); };
    side(-11.95,X1,1); side(X0,9.35,-1);
    for (const [x,s] of [[X0,1],[X1,1]]){ bit(.04,.72,w, x,DECK,z, M.green); for (const h of [.72,1.08]) bit(.07,.055,w, x,DECK+h,z, M.iron); hull(.1,.76,w, x,DECK,z, M.green, {ground:false}); addCollider(x,DECK,z,.1,1.12,w); }
    for (const [x,y] of [[-9,P],[-3,0],[3,0],[8.85,0]]) for (const s of [-.8,.8]){ rod(.11,DECK-.4-y, x,(DECK-.4+y)/2,z+s, M.iron,'y',12); bit(.4,.12,.4, x,y,z+s, MAT.concrete); hull(.24,DECK-.4-y,.24, x,y,z+s, M.iron, {ground:false}); }
    steps(-13.95,-12.05, 1.3,z+1.0, P,DECK, M.iron, {foot:P, rail:2}); steps(9.45,11.35, -19.6,z-1.0, 0,DECK, M.iron, {rail:2});
    plan(X0,z-1,X1,z+1,'#6a737b');
  }

  /* =========================================================================
     Goods shed (west): brick, two doorways to the platform, one to the alley, one to the road
     ========================================================================= */
  {
    const X0=-27.2, X1=-18, Z0=-18, Z1=6, T=.36, H=5.2, top=P+H, cx=(X0+X1)/2, cz=(Z0+Z1)/2;
    bit(X1-X0,P-.03,Z1-Z0, cx,0,cz, M.tar); bit(X1-X0-T,.03,Z1-Z0-T, cx,P-.03,cz, M.sleeper, 0,0,0, false);
    hull(X1-X0,P,Z1-Z0, cx,0,cz, M.wood); plan(X0,Z0,X1,Z1,RAISED);
    /* a wall with doorways and windows cut out. along: 'x' or 'z'. holes: [from, to, bottom, top] */
    const cut = (along, at, a, b, holes, mat=M.brick, y0=P, y1=top, t=T) => {
      const put = (p,q,lo,hi) => { if (q-p<.01||hi-lo<.01) return; const l=q-p, m=(p+q)/2; along==='z' ? wall(t,hi-lo,l, at,lo,m, mat, {ground:false, map:lo<=y0+.1&&hi>y0+1?WALLS:undefined}) : wall(l,hi-lo,t, m,lo,at, mat, {ground:false, map:lo<=y0+.1&&hi>y0+1?WALLS:undefined}); };
      let p=a; for (const [f,e,lo,hi] of holes){ put(p,f,y0,y1); put(f,e,y0,lo); put(f,e,hi,y1); p=e; } put(p,b,y0,y1);
    };
    const win = (along, at, f, e, lo, hi, light) => {                     // bars and glass; nobody gets through
      const m=(f+e)/2, l=e-f; const b=(w,h,d,u,y,mat)=> along==='z' ? bit(d,h,w, at,y,u, mat) : bit(w,h,d, u,y,at, mat);
      b(l,.10,.46,m,lo-.06,MAT.concrete); b(l+.2,.21,.42,m,hi-.01,MAT.concrete);
      for (let i=0;i<=3;i++) b(.05,hi-lo,.06,f+l*i/3,lo,M.cream); for (const h of [lo,(lo+hi)/2,hi-.05]) b(l,.05,.06,m,h,M.cream);
      if (light) look(new THREE.PlaneGeometry(l,hi-lo), light, along==='z'?at:m,(lo+hi)/2,along==='z'?m:at, 0,along==='z'?PI/2:0,0, false);
      else kit.breaks.panes.push({along, at, hole:[f,e,lo,hi], cols:3});
      along==='z' ? addCollider(at,lo,m,.1,hi-lo,l) : addCollider(m,lo,at,l,hi-lo,.1);
    };
    const W0=P+2.1, W1=P+3.7;
    cut('z', X1, Z0,Z1, [[-15.4,-12.2,P,P+3.2],[-9.8,-7.2,W0,W1],[-3.4,-.4,P,P+3.2],[1.6,4.2,W0,W1]]);
    win('z',X1,-9.8,-7.2,W0,W1); win('z',X1,1.6,4.2,W0,W1);
    cut('z', X0, Z0,Z1, [[-15.5,-13,W0,W1],[-7.1,-5.3,P,P+2.5],[-2,.5,W0,W1]]); win('z',X0,-15.5,-13,W0,W1); win('z',X0,-2,.5,W0,W1);
    cut('x', Z1, X0,X1, [[-23.9,-21.5,P,P+2.9]]); cut('x', Z0, X0,X1, [[-25.6,-23.6,W0,W1],[-21.6,-19.6,W0,W1]]); win('x',Z0,-25.6,-23.6,W0,W1); win('x',Z0,-21.6,-19.6,W0,W1);
    for (const g of [[-15.4,-12.2,P,P+3.2],[-3.4,-.4,P,P+3.2]]) wayThrough('z',X1,g,T); wayThrough('z',X0,[-7.1,-5.3,P,P+2.5],T); wayThrough('x',Z1,[-23.9,-21.5,P,P+2.9],T); wayThrough('x',-7.6,[-25.4,-20.4,P,P+3.4],.24);
    /* plinth below the floor, and a concrete band */
    for (const x of [X0,X1]) bit(T,P,Z1-Z0+T, x,0,cz, M.brick); for (const z of [Z0,Z1]) bit(X1-X0,P,T, cx,0,z, M.brick);
    for (const x of [X0,X1]) bit(T+.1,.22,Z1-Z0+.5, x,top-.5,cz, MAT.concrete); for (const z of [Z0,Z1]) bit(X1-X0,.22,T+.1, cx,top-.5,z, MAT.concrete);
    /* doorways: concrete heads, 1 cm below the brick so the two don't flicker; sliding doors pushed back */
    for (const z of [-13.8,-1.9]){ bit(T+.12,.31,3.5, X1,P+3.19,z, MAT.concrete); bit(.10,3.1,2.9, X1+.30,P+.05,z-3.15, M.green); bit(.07,.10,6.6, X1+.32,P+3.2,z-1.6, M.iron); hull(.12,3.1,2.9, X1+.30,P+.05,z-3.15, M.green, {ground:false}); }
    bit(2.7,.29,T+.12, -22.7,P+2.89,Z1, MAT.concrete); bit(T+.12,.27,2.1, X0,P+2.49,-6.2, MAT.concrete);
    /* inside: a wall across with a wide gap, racks, sacks, a weighbridge desk */
    cut('x', -7.6, X0+T/2,X1-T/2, [[-25.4,-20.4,P,P+3.4]], M.brick, P, top, .24);
    const rack = (x,z,l) => { for (const k of [-l/2,0,l/2]) for (const s of [-.45,.45]) bit(.07,2.5,.07, x+s,P,z+k, M.iron); for (const y of [.35,1.2,2.05]){ bit(1,.05,l, x,P+y,z, M.wood); for (let i=0;i<l/.75;i++) if (dice()<.8) bit(rand(.4,.8),rand(.25,.55),rand(.35,.6), x,P+y+.05,z-l/2+.4+i*.75, [M.cream,M.wood,M.rust,M.green][dice()*4|0], 0,rand(-.1,.1),0); } hull(1.05,2.55,l, x,P,z, M.wood, {map:CARS}); };
    rack(-26.2,-11.9,4.4); rack(-26.2,2.6,4.6);
    crate(-21.3,P,-11.0,.05); crate(-22.6,P,-10.7,.12); crate(-21.9,P+CRATE,-10.9,-.05); crate(-20.1,P,-16.6,-.1); crate(-21.0,P,2.9,.08); crate(-19.6,P,3.3,-.04); drum(-24.6,P,-16.8,0); drum(-23.8,P,-17,2); drum(-24.2,P,-16.1,3);
    pallet(-22.9,P,-3.0,.05,6); pile(-23.2,P,1.9,1.5,M.sheet,{across:4,high:3});
    /* roof: shallow, sheeted, with trusses below */
    for (const s of [-1,1]) look(block((X1-X0)/2+.55,.08,Z1-Z0+.9,M.sheet), M.sheet, cx+s*((X1-X0)/4+.1),top+.52,cz, 0,0,-s*.215);
    for (let z=Z0+2;z<Z1;z+=4){ bit(X1-X0,.14,.12, cx,top-.16,z, M.iron); for (const s of [-1,1]){ look(new THREE.BoxGeometry((X1-X0)/2,.10,.10), M.iron, cx+s*(X1-X0)/4,top+.42,z, 0,0,-s*.215); bit(.07,.7,.07, cx+s*1.4,top-.1,z, M.iron); } }
    for (const z of [Z0,Z1]){ const sh=new THREE.Shape([[X0-T/2,0],[X1+T/2,0],[cx,1.02]].map(p=>new THREE.Vector2(...p))), g=new THREE.ExtrudeGeometry(sh,{depth:T,bevelEnabled:false}); const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/1.9,uv.getY(i)/1.9); look(g, M.brick, 0,top,z-T/2); }
    hull(X1-X0+.6,.3,Z1-Z0+.6, cx,top,cz, M.sheet, {collide:false, ceiling:true});
    /* outside steps */
    { const x0=X0-1.75, x1=X0-.18; steps(x0+.1,x1, -2.7,-5.25, 0,P, MAT.concrete); hull(1.57,P,1.9, (x0+x1)/2+.05,0,-6.2, MAT.concrete); bit(1.57,P,1.9, (x0+x1)/2+.05,0,-6.2, MAT.concrete); }
    steps(-24.1,-21.3, Z1+2.2,Z1+.17, 0,P, MAT.concrete, {rail:2});
    sign(['IRONHOLD  GOODS'], 6.4,1.0, -22.6,P+4.15,Z1+.20, 0, {wear:130}); sign(['GOODS SHED'], 3.2,.5, X1+.20,P+3.95,-7.9, PI/2, {wear:60});
    for (const [x,z] of [[X0-.24,-9.4],[X1+.24,5.2]]){ rod(.06,top, x,top/2,z, M.iron,'y',10); for (const y of [.8,2.6,4.4]) bit(.16,.05,.16, x,y,z, M.iron); }
  }

  /* =========================================================================
     Engine shed (south-east): sheet walls on a brick foot, open at both ends and to the west
     ========================================================================= */
  {
    const X0=13, X1=27, Z0=3.2, Z1=21.8, H=6.4, FOOT=1.2, cx=20, cz=(Z0+Z1)/2, T=.3;
    const part = (along,at,a,b,lo,hi) => { if (b-a<.01) return; const l=b-a, m=(a+b)/2, low=lo<.1;
      const put=(y0,y1,mat,t)=>{ if(y1-y0<.01)return; along==='z' ? bit(t,y1-y0,l, at,y0,m, mat) : bit(l,y1-y0,t, m,y0,at, mat); };
      if (low){ put(0,Math.min(FOOT,hi),M.brick,T); put(FOOT,hi,M.sheet,.14); } else put(lo,hi,M.sheet,.14);
      const o={ground:false, map:low?WALLS:undefined}; along==='z' ? hull(T,hi-lo,l, at,lo,m, low?M.brick:M.sheet, o) : hull(l,hi-lo,T, m,lo,at, low?M.brick:M.sheet, o); };
    const side = (along,at,a,b,holes) => { let p=a; for (const [f,e,lo,hi] of holes){ part(along,at,p,f,0,H); if (lo) part(along,at,f,e,0,lo); part(along,at,f,e,hi,H); p=e; } part(along,at,p,b,0,H); };
    side('z',X0,Z0,Z1,[[9.2,12.8,0,3.4]]); side('z',X1,Z0,Z1,[[5,10.5,2.3,4.4],[14.5,20,2.3,4.4]]);
    side('x',Z0,X0,X1,[[14.4,15.9,0,2.4],[17.7,22.3,0,4.6]]); side('x',Z1,X0,X1,[[17.7,22.3,0,4.6],[24.2,25.7,0,2.4]]);
    for (const [f,e] of [[5,10.5],[14.5,20]]){ for (let i=0;i<=6;i++) bit(.07,2.1,.05, X1,2.3,f+(e-f)*i/6, M.cream); for (const y of [2.3,3.3,4.35]) bit(.07,.05,e-f, X1,y,(f+e)/2, M.cream); kit.breaks.panes.push({along:'z', at:X1, hole:[f,e,2.3,4.4], cols:3}); addCollider(X1,2.3,(f+e)/2,.1,2.1,e-f); }
    wayThrough('z',X0,[9.2,12.8,0,3.4],T); for (const g of [[14.4,15.9,0,2.4],[17.7,22.3,0,4.6]]) wayThrough('x',Z0,g,T); for (const g of [[17.7,22.3,0,4.6],[24.2,25.7,0,2.4]]) wayThrough('x',Z1,g,T);
    /* frames every 4.6 m, and the roof: two bays of sawtooth glass are too dear, so one broad slope each way */
    for (let i=0;i<5;i++){ const z=Z0+.25+i*(Z1-Z0-.5)/4; for (const x of [X0+.3,X1-.3]){ bit(.22,H,.16, x,0,z, M.iron); } for (const s of [-1,1]) look(new THREE.BoxGeometry(7.2,.24,.14), M.iron, cx+s*3.5,H+.55,z, 0,0,-s*.17); bit(X1-X0,.14,.12, cx,H-.1,z, M.iron); for (const k of [-3.5,0,3.5]) bit(.07,k?.55:1.1,.07, cx+k,H-.05,z, M.iron); }
    for (const s of [-1,1]) look(block(7.35,.07,Z1-Z0+.9,M.sheet), M.sheet, cx+s*3.58,H+.74,cz, 0,0,-s*.17);
    for (const z of [Z0,Z1]){ const g=new THREE.ExtrudeGeometry(new THREE.Shape([[X0-.1,0],[X1+.1,0],[cx,1.25]].map(p=>new THREE.Vector2(...p))),{depth:.14,bevelEnabled:false}); const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2.7,uv.getY(i)/2.7); look(g,M.sheet,0,H,z-.07); }
    hull(X1-X0+.5,.3,Z1-Z0+.5, cx,H+.05,cz, M.sheet, {collide:false, ceiling:true});
    /* tall doors folded back */
    for (const [z,out] of [[Z0,-1],[Z1,1]]) for (const s of [-1,1]){ bit(.10,4.5,2.1, cx+s*2.42,.08,z+out*1.15, M.green); for (const y of [.3,2.2,4.1]) bit(.14,.12,2.1, cx+s*2.42,y,z+out*1.15, M.iron); hull(.14,4.5,2.1, cx+s*2.42,.08,z+out*1.15, M.green, {ground:false}); }
    /* a wagon frame up on stands, being mended */
    { const z=12.6, x=20, len=8.4; for (const s of [-1.1,1.1]) bit(.14,.30,len, x+s,.94,z, M.rust); for (let k=-len/2+.2;k<=len/2;k+=1.35) bit(2.3,.14,.14, x,1.0,z+k, M.rust); bit(2.5,.07,len*.52, x,1.24,z-len*.22, M.wood);
      for (const s of [-1.1,1.1]) for (const k of [-3.2,3.2]){ bit(.5,.10,.5, x+s,0,z+k, M.iron); bit(.18,.86,.18, x+s,.08,z+k, M.yellow); hull(.4,.9,.4, x+s,0,z+k, M.iron, {collide:false, ground:false}); }
      hull(2.5,.38,len, x,.94,z, M.rust, {collide:false}); addCollider(x,0,z,2.5,1.32,len); plan(x-1.25,z-len/2,x+1.25,z+len/2,CARS); extraShadows.push({x,z,hw:1.2,hd:len/2,s:.55}); }
    for (const [x,z] of [[16.1,13.9],[16.1,15.75]]) { for (const s of [-.72,.72]) look(wheel.clone(), M.rust, x+s,.5,z); rod(.08,1.5, x,.5,z, M.rust,'x',8); hull(1.75,1.0,1.0, x,0,z, M.rust, {map:LOW}); }        // wheelsets
    /* benches and tools along the east wall */
    for (const z of [7.6,16.8]){ bit(.85,.07,3.6, 26.2,.86,z, M.wood); for (const k of [-1.6,0,1.6]) bit(.75,.86,.08, 26.2,0,z+k, M.iron); bit(.5,.3,.45, 26.15,.93,z-.9, M.iron); bit(.4,.22,.7, 26.2,.93,z+.7, M.signal); hull(.9,.95,3.6, 26.2,0,z, M.wood, {map:LOW}); }
    bit(.9,1.9,.6, 14.0,0,20.9, M.green); hull(.95,1.9,.65, 14.0,0,20.9, M.green, {map:LOW}); bit(.9,1.9,.6, 15.0,0,20.9, M.grey); hull(.95,1.9,.65, 15.0,0,20.9, M.grey, {map:LOW});
    crate(24.3,0,12.2,.1); crate(24.5,0,13.6,-.05); crate(24.4,CRATE,12.9,.2); crate(14.7,0,6.2,.0); drum(14.1,0,17.9,0); drum(14.0,0,18.7,2); drum(14.9,0,18.4,3); pallet(24.3,0,19.2,.1,5);
    sign(['ENGINE SHED  2'], 4.4,.7, 20,5.35,Z0-.10, PI, {wear:70}); sign(['ENGINE SHED  2'], 4.4,.7, 20,5.35,Z1+.10, 0, {wear:70});
  }

  /* =========================================================================
     Signal box (north-east): one room below, one glazed room above
     ========================================================================= */
  {
    const X0=17, X1=22.2, Z0=-24, Z1=-18, F=3.5, T=.3, cx=(X0+X1)/2, cz=(Z0+Z1)/2;
    /* below: a doorway to the south, one to the west under the steps would be blocked, so east */
    const put=(w,h,d,x,y,z,mat=M.brick,map=WALLS)=>wall(w,h,d,x,y,z,mat,{ground:false,map});
    put(X1-X0+T,F-.25,T, cx,0,Z0); put(T,F-.25,Z1-Z0, X0,0,cz);
    put(1.7,F-.25,T, X0+.85,0,Z1); put(X1-X0-3.2,F-.25,T, X1-(X1-X0-3.2)/2,0,Z1); put(1.5,F-2.45,T, X0+2.45,2.2,Z1,M.brick,null);
    put(T,F-.25,3.2, X1,0,Z0+1.6); put(T,F-.25,1.2, X1,0,Z1-.6); put(T,F-2.45,1.6, X1,2.2,Z1-2,M.brick,null);
    bit(X1-X0+.5,.25,Z1-Z0+.5, cx,F-.25,cz, MAT.concrete); hull(X1-X0+.5,.25,Z1-Z0+.5, cx,F-.25,cz, M.wood, {collide:false, ceiling:true});
    wayThrough('x',Z1,[X0+1.7,X0+3.2,0,2.2],T); wayThrough('z',X1,[Z0+3.2,Z1-1.2,0,2.2],T); wayThrough('z',X0,[Z0+.06,Z1-4.26,F,F+2.35],.12);
    /* above: boarded to the waist, open window band, posts, and a roof with deep eaves. The door is on the west side. */
    const low=.95, hi=2.45;
    const board=(w,d,x,z)=>{ bit(w,low,d, x,F,z, M.cream); hull(w,low,d, x,F,z, M.cream, {ground:false}); bit(w,.30,d, x,F+hi-.1,z, M.cream); hull(w,.30,d, x,F+hi-.1,z, M.cream, {ground:false}); };
    board(X1-X0+.1,.12,cx,Z0); board(X1-X0+.1,.12,cx,Z1); board(.12,Z1-Z0,X1,cz); board(.12,4.2,X0,Z1-2.1);
    for (const x of [X0,X0+1.73,X0+3.47,X1]) for (const z of [Z0,Z1]) bit(.10,hi-low,.10, x,F+low,z, M.cream); for (const z of [Z0+1.5,Z0+3,Z0+4.5]) bit(.10,hi-low,.10, X1,F+low,z, M.cream); for (const z of [Z0+1.8,Z0+3.9]) bit(.10,hi-low,.10, X0,F+low,z, M.cream);
    for (let i=1;i<13;i++) bit(.012,low-.1,.135, X0+i*.4,F+.05,Z1, M.sleeper);
    for (const s of [-1,1]) look(block(3.5,.09,Z1-Z0+1.4,M.tar), M.tar, cx+s*1.68,F+3.05,cz, 0,0,-s*.24); for (const z of [Z0-.1,Z1+.1]) look(new THREE.ExtrudeGeometry(new THREE.Shape([[X0,0],[X1,0],[cx,.62]].map(p=>new THREE.Vector2(...p))),{depth:.1,bevelEnabled:false}), M.cream, 0,F+2.64,z-.05);
    hull(X1-X0+1.2,.25,Z1-Z0+1.2, cx,F+2.66,cz, M.tar, {collide:false, ceiling:true});
    /* levers, desk, stove */
    for (let i=0;i<14;i++) bit(.035,1.0,.05, 18.5+i*.17,F+.15,-18.9, i%5===2?M.signal:i%3?M.rail:M.blue, -.18,0,0); bit(2.7,.28,.5, 19.6,F,-18.95, M.iron); hull(2.7,.7,.5, 19.6,F,-18.95, M.iron, {ground:false});
    bit(1.6,.06,.7, 20.9,F+.78,-23.4, M.wood); bit(1.5,.75,.6, 20.9,F,-23.4, M.sleeper); hull(1.6,.84,.7, 20.9,F,-23.4, M.wood);
    /* steps up the west side */
    steps(15.35,16.85, -12.6,-21.3, 0,F, M.iron, {rail:-1}); bit(1.65,.10,2.6, 16.05,F-.1,-22.55, M.iron); hull(1.65,.2,2.6, 16.05,F-.2,-22.55, M.iron, {collide:false, ceiling:true}); addCollider(16.90,0,-16.95,.1,F+.3,8.7);
    for (const s of [0,1]) { const a = s ? [15.25,-22.55,.05,2.6] : [16.05,-23.85,1.65,.05]; for (const h of [.5,1.02]) bit(a[2]||.05,.05,a[3], a[0],F+h,a[1], M.iron); addCollider(a[0],F,a[1],Math.max(.1,a[2]),1.05,Math.max(.1,a[3])); } for (const [x,z] of [[15.25,-23.85],[15.25,-21.3],[16.8,-23.85]]){ bit(.06,F+1.02,.06, x,0,z, M.iron); }
    sign(['RAILHEAD  NORTH'], 3.6,.52, cx,F+.52,Z1+.075, 0, {back:'#10283c', color:'#e8e4d6', wear:16}); sign(['RAILHEAD  NORTH'], 3.6,.52, cx,F+.52,Z0-.075, PI, {back:'#10283c', color:'#e8e4d6', wear:16});
    crate(20.9,0,-22.6,.05); drum(18.1,0,-23.2,3);
  }

  /* =========================================================================
     East yard: stone bays, sleepers, pipes, a water tank; the road in the south-west
     ========================================================================= */
  for (const z of [-14.6,-9.9,-5.2,-.5]) { wall(5.2,1.9,.35, 26.6,0,z, MAT.concrete, {map:WALLS}); }
  wall(.35,1.9,14.4, 29.2,0,-7.55, MAT.concrete, {map:WALLS});
  for (const [z,mat] of [[-12.25,M.gravel],[-7.55,M.rust]]) {
    const g = new THREE.ConeGeometry(2.15,1.55,30,5,false), p=g.attributes.position; for (let i=0;i<p.count;i++){ const k=(.775-p.getY(i))/1.55; p.setX(i,p.getX(i)*(1+.05*Math.sin(i*3.1))); p.setZ(i,p.getZ(i)*(1+.05*Math.sin(i*1.7))); p.setY(i,p.getY(i)-.28*Math.sin(k*PI)+rand(-.02,.02)); } { const uv=g.attributes.uv; for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*6,uv.getY(i)*1.5); } g.computeVertexNormals(); look(g, mat, 26.85,.77,z);
    hull(3.1,.5,3.1, 26.85,0,z, M.gravel, {map:LOW}); hull(1.9,.55,1.9, 26.95,.5,z, M.gravel); extraShadows.push({x:26.85,z,hw:1.7,hd:1.7,s:.5});
  }
  pile(27.0,0,-2.85,2.5,M.sleeper,{across:7,high:4,w:.3}); pile(14.6,0,-5.6,4.4,M.sleeper,{across:6,high:5,w:.27});
  { /* concrete pipes on their sides, large enough to hide behind */
    for (const [x,y] of [[12.5,.62],[13.85,.62],[13.18,1.79]]){ const s=new THREE.Shape(); s.absarc(0,0,.62,0,PI*2); const h=new THREE.Path(); h.absarc(0,0,.49,0,PI*2,true); s.holes.push(h); const g=new THREE.ExtrudeGeometry(s,{depth:2.6,bevelEnabled:false,curveSegments:18}); look(g, MAT.concrete, x,y,-13.6); }
    for (const [x,y] of [[12.5,.62],[13.85,.62],[13.18,1.79]]) for (const z of [-13.55,-11.05]) noWay('x',z,[x-.47,x+.47,y,y],.05,[-.085]); hull(2.6,1.2,2.6, 13.18,0,-12.3, MAT.concrete, {map:LOW}); hull(1.24,1.2,2.6, 13.18,1.2,-12.3, MAT.concrete); extraShadows.push({x:13.18,z:-12.3,hw:1.3,hd:1.3,s:.6}); }
  { /* buffer stop at the end of the siding */
    bit(2.3,.34,.34, 20,.92,-11.6, M.signal); for (const s of [-.72,.72]){ bit(.16,1.1,.16, 20+s,.1,-11.75, M.iron); look(new THREE.BoxGeometry(.12,.12,1.9), M.iron, 20+s,.62,-12.35, -.62); } for (const s of [-.7,.7]) bit(.30,.345,.02, 20+s,.92,-11.42, M.white); hull(2.3,1.28,.5, 20,0,-11.7, M.iron, {map:LOW}); }
  { /* water tank on brick piers */
    const x=23.4,z=-.9; }
  { /* a flat trolley and wheelsets on the siding */
    bit(2.0,.14,3.0, 20,.62,-4.6, M.wood); for (const k of [-.95,.95]) for (const s of [-.72,.72]){ rod(.26,.1, 20+s,.42,-4.6+k, M.rust,'x',16); } hull(2,.5,3, 20,.26,-4.6, M.wood, {map:LOW}); crate(19.8,.76,-5.1,.15); drum(20.4,.76,-3.6,1); extraShadows.push({x:20,z:-4.6,hw:1,hd:1.5,s:.55}); }
  drum(23.0,0,-16.6,0); drum(23.8,0,-16.9,0); drum(23.4,0,-16.1,2); drum(12.3,0,-24.6,3); drum(13.0,0,-24.9,1);
  crate(25.4,0,-20.2,.1); crate(26.7,0,-20.4,-.12); crate(26.0,CRATE,-20.3,.05); crate(12.4,0,-18.2,.2); pallet(27.6,0,-24.0,.2,6); barrier(13.4,-27.6,PI/2); barrier(16.2,-27.6,PI/2); barrier(13.0,-1.4,0); barrier(23.6,-28.0,PI/2);

  /* north strip and alley */
  crate(-21.6,0,-21.4,.1); crate(-22.9,0,-21.1,-.1); crate(-22.2,CRATE,-21.3,.15); drum(-19.2,0,-20.0,1); drum(-18.5,0,-19.4,2); pallet(-28.6,0,-16.8,.1,6); barrier(-11.0,-27.2,PI/2); barrier(-19.4,-27.0,PI/2); pile(-26.4,0,-25.4,2.6,M.sleeper,{across:6,high:4,w:.28});
  drum(-29.1,0,3.2,3); drum(-29.0,0,-9.2,0); crate(-28.9,0,9.4,.1);

  /* the lorry, by the goods door */
  {
    const x=-27.0, z=18.4, W=2.4;
    bit(.9,.22,7.4, x,.62,z, M.iron); bit(W,.14,5.0, x,1.05,z+1.15, M.sleeper); for (const s of [-1,1]){ bit(.06,.55,5.0, x+s*(W/2),1.12,z+1.15, M.green); for (let k=0;k<5;k++) bit(.09,.6,.08, x+s*(W/2+.02),1.08,z-1.25+k*1.2, M.iron); } bit(W,.55,.06, x,1.12,z+3.65, M.green); bit(W,1.15,.07, x,1.12,z-1.35, M.green);
    bit(W-.1,1.05,1.75, x,.72,z-2.45, M.green); bit(W-.2,.95,1.55, x,1.77,z-2.40, M.green); bit(W-.16,.07,1.65, x,2.70,z-2.4, M.green); bit(W-.45,.62,.04, x,1.95,z-3.19, M.glass, -.0); for (const s of [-1,1]) bit(.03,.55,.95, x+s*(W/2-.10),1.98,z-2.5, M.glass);
    bit(W-.15,.55,.75, x,.72,z-3.6, M.green); bit(1.5,.34,.05, x,.84,z-3.99, M.iron); bit(W,.18,.14, x,.50,z-4.02, M.iron); for (const s of [-.9,.9]) rod(.13,.06, x+s,.98,z-3.99, M.rail,'z',14);
    for (const [k,d] of [[-3.1,1],[2.2,2]]) for (const s of [-1,1]) { rod(.47,.26, x+s*.98,.47,z+k, MAT.rubber,'x',22); rod(.24,.28, x+s*.98,.47,z+k, M.iron,'x',14); }
    hull(W,1.35,7.9, x,.35,z-.05, M.green, {collide:false}); hull(W,1.1,1.9, x,1.7,z-2.45, M.green); addCollider(x,0,z-.05,W,1.7,7.9); hull(W,.1,5, x,1.6,z+1.15, M.green, {collide:false}); plan(x-1.2,z-4,x+1.2,z+3.9,CARS); extraShadows.push({x,z,hw:1.1,hd:3.8,s:.6});
    drum(x-.5,1.7,z+.4,0); drum(x+.35,1.7,z+.7,1); crate(x-.1,1.7,z+2.5,.06);
    sign(['IRONHOLD FREIGHT'], 2.4,.34, x+W/2+.045,1.36,z+1.3, PI/2, {wear:30});
  }
  crate(-20.0,0,16.4,.12); crate(-18.7,0,16.7,-.05); crate(-19.4,CRATE,16.5,.1); barrier(-19.2,23.6,0); barrier(-14.2,21.6,PI/2); barrier(-23.2,27.4,PI/2); drum(-13.0,0,27.2,2); drum(-12.3,0,27.6,0); drum(-12.5,0,26.8,3); pallet(-17.0,0,20.4,.3,6); pallet(-23.1,0,12.2,.1,3);
  /* south strip, by the engine shed */
  pile(13.6,0,25.2,3.4,M.sleeper,{across:6,high:5,w:.28}); crate(20.6,0,26.3,.1); crate(21.9,0,26.0,-.1); crate(21.2,CRATE,26.2,0); barrier(26.0,24.6,0); barrier(9.9,20.0,0); drum(27.9,0,23.0,1); drum(28.3,0,23.8,0); crate(28.6,0,15.0,.1); pallet(28.5,0,5.2,0,5); barrier(10.6,14.2,0);
  barrier(-27.5,26,0); barrier(19,23,PI/2);      // no bullet goes through these: see "Cover" in README.md
  /* between the tracks */
  drum(-3.3,0,-13.6,2); drum(2.8,0,1.7,0); drum(3.4,0,2.3,3); pallet(3.75,0,-17.6,.15,4); crate(3.7,0,13.1,.1); crate(-2.3,0,3.6,-.08); pile(-3.6,0,-21.5,3.0,M.sleeper,{across:5,high:4,w:.27}); pile(3.65,0,-10.9,2.6,M.rail,{across:6,high:3,w:.17,h:.14});

  /* =========================================================================
     Lamps and signals
     ========================================================================= */
  for (const l of LAMPS){
    const [x,y,z] = l.at;
    if (l.kind==='canopy'){ rod(.02,.35, x,y+.30,z, M.iron,'y',6); rod(.06,.16, x,y+.14,z, M.iron,'y',14,.05); const g=new THREE.CylinderGeometry(.07,.30,.16,22,1,true); look(g, M.iron, x,y+.03,z); rod(.085,.10, x,y-.03,z, lit.sodium,'y',14); }
    else if (l.kind==='pendant'){ rod(.014,l.drop||.9, x,y+.14+(l.drop||.9)/2,z, M.iron,'y',5); const g=new THREE.CylinderGeometry(.06,.27,.20,20,1,true); look(g, M.green, x,y+.07,z); look(new THREE.SphereGeometry(.07,12,8), lit.warm, x,y-.01,z); }
    else if (l.kind==='mast'){
      const d=V3(...l.dir).normalize(), bx=x-d.x*.9, bz=z-d.z*.9, cool=l.color===COOL;
      rod(.13,y+.1, bx,(y+.1)/2,bz, M.iron,'y',12,.08); bit(.5,.24,.5, bx,0,bz, MAT.concrete); look(new THREE.CylinderGeometry(.035,.035,1.0,8), M.iron, (x+bx)/2,y+.06,(z+bz)/2, Math.atan2(z-bz,0)*0+(Math.abs(z-bz)>.01?Math.sign(z-bz)*PI/2*Math.abs(d.z)/Math.hypot(d.x,d.z):0),0,-Math.sign(x-bx||1)*PI/2*Math.abs(d.x)/(Math.hypot(d.x,d.z)||1));
      const yaw=Math.atan2(d.x,d.z), tip=Math.acos(-d.y)*.8; look(block(.62,.14,.42,M.iron), M.iron, x,y+.09,z, -tip,yaw,0); look(new THREE.BoxGeometry(.52,.03,.32), cool?lit.cool:lit.sodium, x+Math.sin(yaw)*.02,y,z+Math.cos(yaw)*.02, -tip,yaw,0);
      hull(.26,y,.26, bx,0,bz, M.iron, {ground:false}); extraShadows.push({x:bx,z:bz,hw:.25,hd:.25,s:.6});
    }
    else if (l.kind==='tube'){ bit(.24,.09,2.4, x,y+.04,z, M.white); for (const s of [-.06,.06]) rod(.022,2.25, x+s,y+.01,z, lit.cool,'z',8); for (const k of [-.9,.9]) rod(.01,.75, x,y+.5,z+k, M.iron,'y',4); }
    else if (l.kind==='bracket'){ const s=1; rod(.05,y-DECK+.35, x,(y+.35+DECK)/2,z-.42, M.iron,'y',8); bit(.05,.05,.5, x,y+.30,z-.20, M.iron); const g=new THREE.CylinderGeometry(.06,.22,.14,18,1,true); look(g, M.iron, x,y+.14,z); look(new THREE.SphereGeometry(.075,12,8), lit.sodium, x,y+.04,z); hull(.1,y-DECK,.1, x,DECK,z-.42, M.iron, {ground:false}); }
    else if (l.kind==='bulkhead'){ const [fx,fz]=l.face; bit(fx?.10:.34,.22,fz?.10:.34, x-fx*.12,y-.11,z-fz*.12, M.iron); bit(fx?.06:.26,.15,fz?.06:.26, x-fx*.05,y-.075,z-fz*.05, lit.sodium); bit(fx?.30:.42,.03,fz?.30:.42, x-fx*.02,y+.13,z-fz*.02, M.iron); }
    else if (l.kind==='signal'){ const s=Math.sign(z); rod(.07,5.2, x,2.6,z+s*.35, M.white,'y',10); bit(.36,.95,.16, x,y-.55,z+s*.22, M.iron); look(new THREE.CircleGeometry(.10,16), lit.red, x,y,z+s*.13, 0,s>0?PI:0,0, false); look(new THREE.CircleGeometry(.10,16), M.glass, x,y-.34,z+s*.13, 0,s>0?PI:0,0, false); rod(.13,.16, x,y+.02,z+s*.06, M.iron,'z',14).translate(0,.14,0); ladder(x,z+s*.52,.3,4.9,false); hull(.2,5.2,.2, x,0,z+s*.35, M.iron, {ground:false}); }
  }

  /* =========================================================================
     The fence: a concrete wall with wire on top, and gates where the tracks leave
     ========================================================================= */
  {
    const H=2.3, post=[];
    const run = (along, at, a, b) => { const l=b-a, m=(a+b)/2; along==='x' ? bit(l,H,.16, m,0,at, MAT.concrete) : bit(.16,H,l, at,0,m, MAT.concrete); const h = along==='x' ? hull(l,H,.16, m,0,at, MAT.concrete, {collide:false, ground:false}) : hull(.16,H,l, at,0,m, MAT.concrete, {collide:false, ground:false});
      for (let k=a;k<=b+.01;k+=3) { const w = along==='x' ? [k,at] : [at,k]; bit(.28,H+.12,.28, w[0],0,w[1], MAT.concrete); look(new THREE.BoxGeometry(.05,.7,.05), M.iron, w[0],H+.42,w[1]); }
      for (const y of [.25,.45,.65]) along==='x' ? rod(.012,l, m,H+.1+y,at, M.iron,'x',4) : rod(.012,l, at,H+.1+y,m, M.iron,'z',4); };
    for (const z of [-HALF,HALF]){ run('x',z,-HALF,-8.6); run('x',z,8.6,HALF);
      for (const s of [-1,1]){ const g=new THREE.PlaneGeometry(8.5,3.0); { const uv=g.attributes.uv; for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*5.1,uv.getY(i)*1.8); } look(g, MAT.fence, s*4.3,1.6,z, 0,0,0, false); for (const y of [.12,1.55,3.05]) bit(8.5,.07,.07, s*4.3,y,z, M.iron); for (const k of [0,8.5]) bit(.09,3.1,.09, s*(k+.05),.05,z, M.iron); bit(.2,3.4,.2, s*8.6,0,z, M.iron); sign(['DANGER', 'TRAINS'], 1.1,.62, s*4.3,1.9,z-Math.sign(z)*.06, z>0?PI:0, {back:'#c9a21f', color:'#15130d', wear:24}); } }
    for (const x of [-HALF,HALF]) run('z',x,-HALF,HALF);
    const none = new THREE.MeshBasicMaterial({visible:false}), t=1.2, w=HALF*2+t*2;
    for (const [x,z,a,b] of [[0,-HALF-t/2,w,t],[0,HALF+t/2,w,t],[-HALF-t/2,0,t,w],[HALF+t/2,0,t,w]]){ const m=new THREE.Mesh(new THREE.BoxGeometry(a,14,b),none); m.position.set(x,7,z); m.updateMatrixWorld(); scene.add(m); worldSolid.push(m); addCollider(x,0,z,a,14,b); }
  }

  { /* damp air catches the light under the masts and in front of the shunter */
    const smoke = window.IronholdSmoke, beams = [];
    for (const l of LAMPS){
      const how = {mast:[24,7.6,.030], head:[7,11,.050], canopy:[30,3.0,.022]}[l.kind]; if (!how) continue;
      const [angle, len, much] = how, g = new THREE.CylinderGeometry(.14, .14+len*Math.tan(angle*PI/180), len, 28, 1, true), n = g.attributes.position.count;
      g.translate(0,-len/2,0); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0,-1,0), V3(...(l.dir||[0,-1,0])).normalize()))); g.translate(...l.at);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({length:n}, () => l.color.map(c => c*much)).flat(), 3));
      g.userData.lamp = LAMPS.indexOf(l); beams.push(g);
    }
    /* max: at a beam's very edge a smoothed picture reads vFar a little past 1, and a power of less than 0 is no number */
    const m = new THREE.Mesh(mergeGeoms(beams), new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide, uniforms:smoke.uniforms(),
      vertexShader:`attribute vec3 color; varying vec3 vAt, vFace, vTint; varying float vFar;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vAt = mv.xyz; vFace = normalMatrix*normal; vTint = color; vFar = 1.0-uv.y; gl_Position = projectionMatrix*mv; }`,
      fragmentShader:`varying vec3 vAt, vFace, vTint; varying float vFar; ${smoke.FADE}
        void main(){ float soft = abs(dot(normalize(vFace), normalize(vAt)));
          gl_FragColor = vec4(vTint*soft*soft*pow(max(1.0-vFar, 0.0), 1.6)*smoothstep(0.5, 4.0, -vAt.z)*smokeThrough(vAt), 1.0); }`}));
    m.renderOrder = 4; m.matrixAutoUpdate = false; scene.add(m);
    let from = 0; for (const g of beams){ const count = (g.index||g.attributes.position).count; kit.breaks.beams.push({mesh:m, lamp:g.userData.lamp, from, count}); from += count; }
  }

  /* ---- put it together ---- */
  kit.instancedByColor(new THREE.BoxGeometry(CRATE,CRATE,CRATE), MAT.crate, crates);
  kit.instancedByColor(new THREE.CylinderGeometry(.36,.36,.95,24,1), MAT.barrel, drums);
  for (const {mat, cast, list} of looks.values()){
    const m = new THREE.Mesh(mergeGeoms(list), mat), glows = mat.isMeshBasicMaterial;
    const large = list.filter(g => g.userData.large); if (large.length) m.userData.hides = mergeGeoms(large);
    m.castShadow = cast && !glows && !mat.transparent; m.receiveShadow = !glows; scene.add(m);
  }
  { /* every sign in one picture */
    const S=2048, [c,x]=cvs(S), parts=[]; let cx=0, cy=0, row=0;
    for (const s of signs){
      const ppm=Math.min(150, 1000/s.w), w=Math.ceil(s.w*ppm), h=Math.ceil(s.h*ppm); if (cx+w+4>S){ cx=0; cy+=row+4; row=0; } if (cy+h>S) break; row=Math.max(row,h);
      x.save(); x.beginPath(); x.rect(cx,cy,w,h); x.clip(); if (s.back){ x.fillStyle=s.back; x.fillRect(cx,cy,w,h); x.strokeStyle=s.color; x.lineWidth=h*.03; x.strokeRect(cx+h*.05,cy+h*.05,w-h*.1,h*.9); }
      x.fillStyle=s.color; x.textAlign='center'; x.textBaseline='middle'; const n=s.lines.length;
      s.lines.forEach((t,i)=>{ let size=h*(n>1?(i?.26:.50):.74); x.font=`bold ${size}px "Arial Narrow", Arial, sans-serif`; const tw=x.measureText(t).width, most=w*.9; if (tw>most) x.font=`bold ${size*most/tw}px "Arial Narrow", Arial, sans-serif`; x.fillText(t,cx+w/2,cy+h*(n>1?(i?.80:.34):.53)); });
      x.globalCompositeOperation=s.back?'source-atop':'destination-out';
      for (let i=0;i<s.wear;i++){ const px=cx+rand(0,w),py=cy+rand(0,h),r=rand(2,h*.16),g=x.createRadialGradient(px,py,0,px,py,r), a=rand(.2,.85); g.addColorStop(0,s.back?`rgba(70,52,38,${a*.6})`:`rgba(0,0,0,${a})`); g.addColorStop(1,'rgba(0,0,0,0)'); x.fillStyle=g; x.fillRect(px-r,py-r,2*r,2*r); } x.restore();
      const g=new THREE.PlaneGeometry(s.w,s.h), uv=g.attributes.uv; for (let i=0;i<4;i++) uv.setXY(i,(cx+uv.getX(i)*w)/S,1-(cy+(1-uv.getY(i))*h)/S);
      g.applyMatrix4(new THREE.Matrix4().compose(V3(s.x,s.y,s.z), _q.setFromEuler(_e.set(0,s.ry,0)), V3(1,1,1))); parts.push(g); cx+=w+4;
    }
    const t=finishTex(c,null,true); t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
    const m=new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({map:t, transparent:true, alphaTest:.06, roughness:.8, metalness:0, polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3})); m.receiveShadow=true; scene.add(m);
  }
}
window.IronholdMaps.define('night', {
  /* the moon, high in the south-east. It is the one live light, so soldiers cast shadows by it. */
  chargeSites:[[-3,17.5],[23.5,4.5]], holdZones:[[4,-5],[-25,25],[-24.5,-25],[19,25],[25,-25],[-3,17.5],[-3,-25],[23.5,4.5]],
  sun:{dir:[.50,.66,.40], color:0x9fb9ea, strength:.85},
  hemi:{sky:0x5c6f92, ground:0x3a3c40, strength:.30},          // only where the lamps' light can't be loaded
  bounce:{color:0x58647c, strength:.10}, fill:{color:0x5f7396, strength:.10},
  sky:{zenith:'#0d1015', high:'#12151b', mid:'#181c23', low:'#21252d', haze:'#2b2f36', ground:'#14171b', cloudDark:'#14171b', cloudLight:'#30343b', night:1, cover:.30},
  fog:{color:0x07090e, density:.0085},
  exposure:1.35,
  lamps:LAMPS, puddles:POOLS.map(([x,z,r]) => [x-r*2.2, z-r*2.2, x+r*2.2, z+r*2.2].map(Math.round)), slab:false, fence:false, surfaces:['concrete','crates','guns','fence','far','rust'],
  dust:.3,
  /* every leg is clear to walk; the soldiers only go straight */
  routes:[
    [[2.5,-23],[2.5,-14],[2,-6.5],[3,-4],[1.5,2.5],[2,3.5],[2.5,9],[2.5,20],[2.5,9],[2,3],[1.5,1],[2,0],[3,-4],[2,-8.5],[2.5,-14]],   // between tracks 2 and 3
    [[-12,-18],[-14,-10],[-14.5,-10],[-11,-6.5],[-11,-3],[-10,-3],[-9.5,4],[-11.5,5.5],[-12,7],[-15,1],[-15,-9],[-14,-10.5]],   // platform (up)
    [[-2.5,-26],[-2,-17],[-2.5,-16],[-2,-6.5],[-3,-5],[-3.5,4],[-3.5,8],[-3,20],[-3.5,8],[-3.5,-4],[-3,-5],[-2,-7.5],[-2.5,-16],[-2,-25]],   // between tracks 1 and 2
    [[11,24],[11,18],[9.5,16],[9.5,8],[10,1],[10,-4],[10,7],[9.5,8],[9.5,16],[9,20],[9,22]],   // west of the engine shed
    [[-14,-25],[-3,-27],[8,-27],[14,-26],[1,-26.5]],   // north crossing
    [[20,-15],[19.5,-19],[23,-20],[24,-18],[23,-25],[16.5,-25],[14.5,-21],[14,-16],[14.5,-22],[16.5,-25],[23,-25],[23,-20],[19.5,-19],[20,-15],[22,-11.5],[22,-9],[22,-12.5]],   // below the signal box
    [[-21,-14],[-20,-12],[-20,-9.5],[-21,-8],[-21,-7],[-20,-5],[-22.5,-1],[-24.5,1],[-24.5,3.5],[-20,5],[-24.5,3.5],[-24,-12]],   // goods shed (up)
    [[-22,16],[-20,19],[-16,19],[-10,22],[-18,26],[-12,22],[-10.5,16],[-18.5,18],[-21.5,17.5]],   // road
    [[17,19],[18,13.5],[18,7.5],[22.5,8],[17.5,6],[18,17.5],[22.5,20]],   // engine shed
    [[9,-22],[8,-4.5],[9,-2],[12.5,0.5],[18,0],[23,0.5],[24,1],[23,0.5],[12,0.5],[8,-7]]   // roamer
  ],
  upper:[1,6], deck:P,
  words:{sector:'SECTOR 9', place:'FREIGHT STATION 02', title:['RAILHEAD','STATION'], end:'SECTOR 9 — RAILHEAD STATION'},
  sound:{tail:1.3, wet:.5, wind:.035, hum:.006},
  build
});
})();
