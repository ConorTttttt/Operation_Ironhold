/* KESSEL VALLEY: the map one travels through, made for the mission 'rescue' (multiplayer/missions.js). Before dawn.
 *
 *   south                                                                                                       north
 *   landing wood | checkpoint and its gate | fields, farmhouse and sniper tower | wall with the drain | compound | road out
 *   z  72 ..  50   49                        48 .. 13                             12 .. 2               2 .. -42   -42 .. -72
 *
 * It is 60 m across and 150 m long, between two cliffs that wind (LEFT and RIGHT below), so that one never sees the
 * whole way. Nothing beyond `see` metres is drawn: the map is cut into slices along z, and the fog covers the rest.
 * The gates are opened by what the mission has had done (kit.gate). The main gate never opens. It is there for the
 * soldiers' paths, which are worked out with all gates open.
 *
 * As on the other maps, what the game checks is plain boxes, and what you see is built around them. Nothing is dealt at
 * random. After moving anything, work the light out again (tools/art/light).
 */
(function(){
'use strict';
/* where the cliffs stand, [z, x], from south to north */
const LEFT = [[75,-25],[67,-25.5],[61,-20],[55,-15],[49,-12],[46,-14],[41,-26],[34,-28],[2,-28.5],[-42.6,-28.5],[-43,-19],[-50,-21],[-56,-15],[-62,-7],[-69,2],[-75,5]];
const RIGHT = [[75,-2],[68,6],[62,16],[56,20],[49,20],[46,20],[40,27],[30,28],[2,28.5],[-42.6,28.5],[-43,5],[-50,6],[-55,15],[-60,25],[-66,27.5],[-75,27.5]];
const edge = (line, z) => { for (let i=1;i<line.length;i++){ const [a,p] = line[i-1], [b,q] = line[i]; if (z<=a && z>=b) return p+(q-p)*(a-z)/((a-b)||1); } return line[line.length-1][1]; };
const WALL = 5, UP = 2.6, TOWER = 6.4, LOFT = 3.2;         // the compound's south wall, the farmhouse's upper floor, the sniper tower, the barn's loft
const PIPE = {r:.62, y:.47};                            // the drain's middle, above the ground
/* [x, z] of the lamps, by what they hang from */
const SODIUM = [1,.56,.20], COOL = [.72,.88,1], WARM = [1,.72,.42];
const LAMPS = [
  {at:[9.2,5.6,54], color:SODIUM, strength:58, kind:'mast', dir:[-.35,-1,.3], cone:50},        // the checkpoint
  {at:[12.4,2.5,53], color:WARM, strength:7, kind:'bulb'},
  {at:[17,8.9,20], color:WARM, strength:10, kind:'bulb'},                                           // the sniper tower, under its roof
  {at:[17.2,5.6,13.4], color:COOL, strength:80, kind:'mast', dir:[0,-1,.5], cone:62},              // the main gate, lit like a stage
  {at:[17,3.9,7], color:SODIUM, strength:22, kind:'bulb'},
  {at:[-6.1,1.9,12.9], color:[1,.16,.08], strength:1.1, kind:'dot'},                                // over the drain
  ...[[-6.42,.86,9.6],[-6.42,.9,6.6],[-3,.99,7.3],[.42,.9,7.4],[.42,.86,4]].map(at => ({at, color:WARM, strength:1, kind:'work'})),   // in the drain
  {at:[-15.6,4.6,-4.5], color:SODIUM, strength:44, kind:'bracket', face:[1,0]},                     // barracks
  {at:[-15.6,4.6,-15.5], color:SODIUM, strength:44, kind:'bracket', face:[1,0]},
  {at:[13,2.9,-12], color:WARM, strength:14, kind:'bulb'},{at:[17.8,2.9,-12], color:WARM, strength:12, kind:'bulb'},   // the office
  {at:[9.6,4.1,-7.6], color:SODIUM, strength:22, kind:'bracket', face:[0,1]},
  {at:[0,8.2,-19], color:COOL, strength:125, kind:'mast', dir:[-.2,-1,-.35], cone:58},              // the yard
  {at:[24.5,8.2,-2], color:COOL, strength:85, kind:'mast', dir:[-.5,-1,-.2], cone:56},
  {at:[12,2.8,-31], color:COOL, strength:10, kind:'bulb'},{at:[18,2.8,-31], color:COOL, strength:10, kind:'bulb'},{at:[19.5,2.8,-36], color:WARM, strength:5, kind:'bulb'},   // the cells
  {at:[7.4,3.9,-31], color:SODIUM, strength:24, kind:'bracket', face:[-1,0]},
  {at:[-3.4,5.6,-40.8], color:SODIUM, strength:64, kind:'mast', dir:[-.3,-1,.3], cone:62},          // the north gate
  {at:[-8,6.4,-52], color:COOL, strength:62, kind:'mast', dir:[.3,-1,-.1], cone:60},                // the road out
  {at:[14.4,1.15,-64.6], color:[1,.88,.66], strength:60, kind:'head', dir:[-.55,-.1,1], cone:24},{at:[15.9,1.15,-64.2], color:[1,.88,.66], strength:60, kind:'head', dir:[-.45,-.1,1], cone:24}
].map(l => l.kind==='bulb' || l.kind==='work' ? {...l, cone:180} : l);
/* [x, y, z, quarter turns, 0 red 1 green 2 blue] */
const CONTAINERS = [[-7.6,0,-7.4,0,1],[-7.6,2.85,-7.4,0,0],[4.6,0,-11.6,0,2],[-10.2,0,-22.6,1,0],[1.6,0,-28.6,1,1],[22.6,0,-21.6,1,2],[-20,0,-32.6,0,1],[-20,2.85,-32.6,2,2],[3.6,0,-49.6,1,0]];
/* tall grass, [x0, z0, x1, z1]: whoever crouches in it can't be made out */
const GRASS = [[-19,58,-12.5,66],[-4,60,2,65],[-12,38.5,-4,45],[-2,31,5,37],[9,34,16,41],[-13,24.5,-7,31],[6.5,22.5,12,27],[-5,15.5,1,20.5],[-17,-56,-11,-49],[5,-60,10.5,-54]];

function build(kit){
  const {THREE, scene, MAT, TEX, HALF, wayThrough, noWay, worldSolid, groundMesh, ceilMesh, mapRects, extraShadows,
         addCollider, mergeGeoms, metreUVs, sRGB, plainTex, loadPicture, finishTex, cvs, relief} = kit;
  const {seededRandom} = window.IronholdMapSeed;
  const PI = Math.PI, V3 = (x,y,z) => new THREE.Vector3(x,y,z);
  const dice = seededRandom('valley'), rand = (a,b) => a+dice()*(b-a);

  /* ---- materials ---- */
  const std = (name, color, roughness, metalness, more) => Object.assign(new THREE.MeshStandardMaterial({color:sRGB(color), roughness, metalness, ...more}), {name});
  const picture = (name, srgb) => loadPicture(plainTex(srgb===false ? '#8080ff' : '#777777', srgb), 'night/'+name);
  const M = {
    brick : std('wall',  0xb7a594, .93, .02, {map:picture('brick')}),
    sheet : std('metal', 0x8d9a94, .55, .14, {map:picture('sheet')}),
    iron  : std('metal', 0x4a5156, .62, .16, {map:TEX.paint}),
    steel : std('metal', 0x8a9196, .50, .18, {map:TEX.paint}),
    yellow: std('metal', 0xc7921f, .58, .08, {map:TEX.paint}),
    green : std('metal', 0x4a5a42, .66, .06, {map:TEX.paint}),
    white : std('metal', 0xd0d0c6, .60, .05, {map:TEX.paint}),
    blue  : std('metal', 0x35506a, .55, .08, {map:TEX.paint}),
    red   : std('metal', 0x96352a, .58, .08, {map:TEX.paint}),
    rust  : std('rust',  0x6b4a38, .90, .06, {map:TEX.paint}),
    wood  : std('wood',  0x93805f, .93, .02, {map:TEX.wood}),
    dark  : std('wood',  0x5d5244, .95, .02, {map:TEX.wood}),
    plaster:std('plaster',0xb9b3a4, .92, .02, {map:TEX.cast}),
    step  : std('metal', 0x5f676c, .62, .16, {map:TEX.paint}),
    card  : std('wood',  0xa07e55, .95, .0, {map:kit.cardTex()}),
    sheetd: std('cloth', 0x55654f, .96, .0, {map:kit.clothTex()}),
    wrap  : std('cloth', 0x8f9894, .80, .0, {map:kit.clothTex()}),
    bag   : std('cloth', 0x8c7f62, .98, .0, {map:kit.clothTex()}),
    tar   : std('concrete', 0x7b7e80, .88, .03, {map:TEX.cast}),
    rock  : std('concrete', 0x77736b, .97, .0, {map:TEX.cast, flatShading:true}),
    bark  : std('wood',  0x4b3e31, .97, .0, {map:TEX.wood}),
    pine  : std('cloth', 0x2e4030, .98, .0, {flatShading:true}),
    drain : std('metal', 0x6d655a, .82, .10, {map:TEX.paint, side:THREE.BackSide}),
    glass : std('glass', 0x26323a, .12, .10, {transparent:true, opacity:.46, side:THREE.DoubleSide})
  };
  M.bag.userData.matter = 'sand';                // or bullets would go through as if it were only cloth
  M.net = M.sheetd; M.board = M.card;
  M.plaster.color.multiplyScalar(1.7); M.rock.color.multiplyScalar(3.4); M.dark.color.multiplyScalar(1.9); M.drain.color.multiplyScalar(2.2); M.brick.color.multiplyScalar(1.4);
  for (const [m, n] of [[M.brick,'brick'],[M.sheet,'sheet']]) relief.push([m, picture(n+'_n', false)]);
  const glow = (r,g,b) => new THREE.MeshBasicMaterial({color:new THREE.Color(r,g,b), toneMapped:false, userData:{glows:true}});
  const lit = {sodium:glow(7.5,3.7,1.0), cool:glow(5,6.2,7), warm:glow(5.5,3.7,1.8), head:glow(15,13,9.5), red:glow(9,.3,.14), pane:glow(.95,.60,.26)};
  const TILE = new Map([[M.brick,1.9],[M.sheet,2.7],[M.wood,1.6],[M.dark,1.6],[MAT.concrete,2.4],[M.tar,2.4],[M.plaster,2.4],[M.rock,3]]);

  /* ---- building with them, as in harbour.js. Everything is kept in slices along z, 15 m each ---- */
  const looks = new Map(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), SLICE = 15;
  function look(g, mat, x, y, z, rx=0, ry=0, rz=0, cast=true){
    g.applyMatrix4(new THREE.Matrix4().compose(V3(x,y,z), _q.setFromEuler(_e.set(rx,ry,rz,'YXZ')), V3(1,1,1)));
    g.computeBoundingBox(); const mid = (g.boundingBox.min.z+g.boundingBox.max.z)/2, key = [mat.uuid, cast, Math.floor(mid/SLICE)].join();
    if (!looks.has(key)) looks.set(key, {mat, cast, list:[]});
    looks.get(key).list.push(g); return g;
  }
  const block = (w,h,d,mat) => { const g = new THREE.BoxGeometry(w,h,d); metreUVs(g, w,h,d, TILE.get(mat)||2); return g; };
  /** A box by its middle; y is its foot. Only looks. */
  const bit = (w,h,d, x,y,z, mat, rx,ry,rz, cast) => look(block(w,h,d,mat), mat, x,y+h/2,z, rx,ry,rz, cast);
  const rod = (r,len, x,y,z, mat, axis='y', sides=10, r2=r) => look(new THREE.CylinderGeometry(r2,r,len,sides), mat, x,y,z, axis==='z'?PI/2:0, 0, axis==='x'?PI/2:0);
  /** A round bar from one point to another. */
  const bar = (r, a, b, mat, sides=6) => { const A = V3(...a), B = V3(...b), g = new THREE.CylinderGeometry(r,r,A.distanceTo(B),sides);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0,1,0), B.clone().sub(A).normalize())));
    return look(g, mat, (a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2); };
  const WALLS = '#3b4147', CARS = '#5a6068', LOW = '#3f464d', RAISED = '#2c3238', STAIRS = '#5d666e';
  const plan = (x0,z0,x1,z1,c) => mapRects.push({x:(x0+x1)/2, z:(z0+z1)/2, w:x1-x0, d:z1-z0, c});
  function unseen(g, mat, x, y, z, {solid=true, ground=true, ceiling=false}={}){
    const m = new THREE.Mesh(g, mat); m.position.set(x,y,z); m.visible = false; m.updateMatrixWorld(); scene.add(m);
    if (solid) worldSolid.push(m); if (ground) groundMesh.push(m); if (ceiling) ceilMesh.push(m); return m;
  }
  /** What the game checks. map: its colour on the minimap. */
  function hull(w,h,d, x,y,z, mat, {collide=true, map, ...rest}={}){
    if (collide) addCollider(x,y,z,w,h,d);
    if (map) mapRects.push({x,z,w,d,c:map});
    return unseen(new THREE.BoxGeometry(w,h,d), mat, x,y+h/2,z, rest);
  }
  const wall = (w,h,d, x,y,z, mat, opt) => { bit(w,h,d, x,y,z, mat); return hull(w,h,d, x,y,z, mat, opt); };
  const floor = (w,h,d, x,y,z, mat, seen=mat) => { bit(w,h,d, x,y,z, seen); return hull(w,h,d, x,y,z, mat, {collide:false, ceiling:true}); };
  /** A wall along 'x' or 'z' with holes [from, to, bottom, top] in it. */
  function cut(along, at, a, b, y0, y1, t, mat, holes=[], opt={}){
    const put = (p,q,lo,hi,sill) => { if (q-p<.01 || hi-lo<.01) return; const o = {ground:!!sill, map:lo<y0+.1 && hi>y0+1 && y0<1 ? WALLS : undefined, ...opt};
      along==='z' ? wall(t,hi-lo,q-p, at,lo,(p+q)/2, mat, o) : wall(q-p,hi-lo,t, (p+q)/2,lo,at, mat, o); };
    let p = a; for (const [f,e,lo,hi] of holes){ put(p,f,y0,y1); put(f,e,y0,lo,true); put(f,e,hi,y1); p = e; } put(p,b,y0,y1);
  }
  /** The frame round a hole; bars: glazing bars, for looks only. */
  function trim(along, at, [f,e,lo,hi], mat, {t=.42, bars=0}={}){
    if (!bars) return wayThrough(along, at, [f,e,lo,hi], t-.1, {sill:![0,UP].includes(lo)});
    const b = (w,h,d,u,y) => along==='z' ? bit(d,h,w, at,y,u, mat) : bit(w,h,d, u,y,at, mat);
    b(.10,hi-lo,t,f+.03,lo); b(.10,hi-lo,t,e-.03,lo); b(e-f+.2,.12,t,(f+e)/2,hi-.03); if (lo>.3) b(e-f+.3,.10,t+.14,(f+e)/2,lo-.08);
    for (let i=1;i<=bars;i++) b(.05,hi-lo,.06,f+(e-f)*i/(bars+1),lo);
  }
  /** Something to walk up, along 'x' or 'z' from a (at height y0) to b (at y1); c0..c1 is its width. look: 'steps', 'ramp' or none. */
  function climb(along, a, b, c0, c1, y0, y1, mat, {foot=0, rails=[], kind='steps', railMat=M.yellow}={}){
    const P = (l,y,s) => along==='x' ? [l,y,s] : [s,y,l], pos = [], A=P(a,y0+.01,c0), B=P(a,y0+.01,c1), D=P(b,y1,c0), E=P(b,y1,c1), d=P(b,foot,c0), e=P(b,foot,c1), f=P(a,foot,c0), g=P(a,foot,c1);
    const flip = (b>a)===(along==='x'), tri = (p,q,r) => pos.push(...p,...(flip?r:q),...(flip?q:r)), quad = (p,q,r,s) => { tri(p,q,r); tri(p,r,s); };
    quad(A,D,E,B); quad(A,f,d,D); quad(B,E,e,g); quad(D,d,e,E); quad(A,B,g,f);
    const shape = () => { const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); s.computeVertexNormals();
      const uv = [], n = s.attributes.normal; for (let i=0;i<pos.length;i+=3) Math.abs(n.getY(i/3))>.3 ? uv.push(pos[i]/2.4,pos[i+2]/2.4) : uv.push((pos[i]+pos[i+2])/2.4,pos[i+1]/2.4);
      s.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2)); return s; };
    unseen(shape(), mat, 0,0,0);
    const len = Math.abs(b-a), way = Math.sign(b-a), w = c1-c0, mid = (c0+c1)/2, rise = (y1-y0)/len, n = Math.ceil(len/.6);
    /* solid underneath, low enough to step over from below */
    for (let i=0;i<n;i++){ const h = y0+rise*i*len/n-.5-foot; if (h<.25) continue; const [x,,z] = P(a+way*(i+.5)*len/n,0,mid); along==='x' ? addCollider(x,foot,z,len/n,h,w) : addCollider(x,foot,z,w,h,len/n); }
    if (kind==='ramp'){ const s = shape(); s.translate(0,0,0); look(s, mat, 0,0,0); }
    else { const k = Math.round((y1-y0)/.19), run = len/k; for (let i=0;i<k;i++){ const top = y0+(y1-y0)*(i+1)/k, [x,,z] = P(a+way*(i+.5)*run,0,mid), r = run+.02;
      along==='x' ? bit(r,top-foot,w,x,foot,z,mat) : bit(w,top-foot,r,x,foot,z,mat); } }
    for (const s of rails){
      const side = s<0 ? c0-.06 : c1+.06, [x,,z] = P((a+b)/2,0,side);
      along==='x' ? addCollider(x,foot,z,len,y1+1-foot,.1) : addCollider(x,foot,z,.1,y1+1-foot,len);
      for (const h of [.5,1]) bar(.028, P(a,y0+h,side), P(b,y1+h,side), railMat);
      for (let i=0;i<=5;i++){ const l = .08+(len-.16)*i/5, [px,,pz] = P(a+way*l,0,side); rod(.028,1, px,y0+rise*l+.5,pz, railMat,'y',6); }
    }
    along==='x' ? plan(Math.min(a,b),c0,Math.max(a,b),c1,STAIRS) : plan(c0,Math.min(a,b),c1,Math.max(a,b),STAIRS);
  }
  /** A railing along 'x' or 'z'. One can climb over it and drop. */
  function railing(along, at, a, b, y, mat=M.yellow, high=1.05){
    const l = b-a, m = (a+b)/2, P = (u,h) => along==='x' ? [u,h,at] : [at,h,u];
    along==='x' ? addCollider(m,y,at,l,high,.1) : addCollider(at,y,m,.1,high,l);
    for (const h of [.5,high]) bar(.028, P(a,y+h), P(b,y+h), mat); const n = Math.max(1, Math.round(l/1.8));
    for (let i=0;i<=n;i++){ const [px,,pz] = P(a+l*i/n,0); rod(.028,high, px,y+high/2,pz, mat,'y',6); }
  }
  const signs = [];
  const sign = (lines, w, h, x, y, z, ry, {color='rgba(232,230,220,.92)', back=null, wear=60}={}) => signs.push({lines,w,h,x,y,z,ry,color,back,wear});

  /* ---- a gate: two leaves that swing, or one that lifts, or is blown in ---- */
  function gate(id, along, at, a, b, h, mat, {kind='swing', y=0, quick=false, thick=.16, fill=null}={}){
    const w = b-a, mid = (a+b)/2, P = u => along==='x' ? [u, at] : [at, u], size = (l,t) => along==='x' ? [l,t] : [t,l];
    const [cx,cz] = P(mid), [sw,sd] = size(w, thick), G = [];
    const collider = {minX:cx-sw/2, maxX:cx+sw/2, minY:y, maxY:y+h, minZ:cz-sd/2, maxZ:cz+sd/2};
    if (fill) Object.assign(collider, {minZ:fill[0], maxZ:fill[1], maxY:y+fill[2]});        // solid all the way through, so that nobody climbs over it
    const solid = new THREE.Mesh(new THREE.BoxGeometry(sw,h,sd), mat); solid.position.set(cx,y+h/2,cz); solid.visible = false; solid.updateMatrixWorld(); scene.add(solid);
    const put = (g, l, hh, t, u, v, m=mat) => { const [lw,ld] = size(l,t), o = new THREE.Mesh(block(lw,hh,ld,m), m); along==='x' ? o.position.set(u,v,0) : o.position.set(0,v,u); o.receiveShadow = true; o.userData.area = true; g.add(o); return o; };
    if (kind==='bars'){
      const g = new THREE.Group(); g.position.set(cx,y,cz); for (let u=-w/2+.06;u<w/2;u+=.16) put(g,.035,h,.035,u,h/2); for (const v of [.05,h/2,h-.05]) put(g,w,.05,.05,0,v); scene.add(g); G.push([g,0]);
    } else for (const s of [-1,1]){
      const g = new THREE.Group(), [hx,hz] = P(s<0 ? a : b), l = w/2-.02; g.position.set(hx,y,hz);
      put(g,l,h-.1,thick*.5,-s*l/2,h/2+.02); for (const v of [.12,h/2,h-.14]) put(g,l,.14,thick,-s*l/2,v,M.iron); for (const u of [.08,l-.08]) put(g,.14,h-.1,thick,-s*u,h/2,M.iron);
      scene.add(g); G.push([g,s]);
    }
    kit.gate({id, collider, solid, quick, leaves(k){
      for (const [g,s] of G) if (kind==='bars'){ g.rotation.x = along==='x' ? k*1.45 : 0; g.position.y = y; g.visible = k<.98; }
        else if (kind==='blast'){ g.rotation.y = -s*k*2.0*(along==='x'?1:1); g.rotation.z = along==='x' ? s*k*.12 : 0; }
        else g.rotation.y = -s*k*1.72;
      for (const [g] of G) g.traverse(o => { o.frustumCulled = true; });
    }});
  }

  /* =========================================================================
     Ground: wet grass and mud, the road, and concrete inside the walls
     ========================================================================= */
  const ROAD = [[75,-16],[68,-12],[61,-2],[55,5],[49,5.5],[42,7],[34,4],[26,9],[18,15],[12,17],[2,17],[-5,15.5],[-9,1],[-20,-1],[-32,-5],[-42,-8],[-50,-7],[-57,1],[-63,10],[-68,16],[-75,18]];
  {
    const W = 76, D = 166, SX = 1024, SZ = 2048, [c,x] = cvs(SX); c.height = SZ; x.fillStyle = '#000'; x.fillRect(0,0,SX,SZ);
    const X = m => (m+W/2)/W*SX, Z = m => (m+D/2)/D*SZ, K = SX/W, Kz = SZ/D;
    const blob = (px,pz,r,col,a) => { const g = x.createRadialGradient(0,0,0,0,0,r); g.addColorStop(0,`rgba(${col},${a})`); g.addColorStop(.6,`rgba(${col},${a*.7})`); g.addColorStop(1,`rgba(${col},0)`); x.save(); x.translate(X(px),Z(pz)); x.scale(K,Kz); x.fillStyle = g; x.fillRect(-r,-r,2*r,2*r); x.restore(); };
    x.globalCompositeOperation = 'lighter';
    /* red: mud and gravel, green: concrete, blue: how wet */
    for (let i=1;i<ROAD.length;i++) for (let t=0;t<1;t+=.06){ const [az,ax]=ROAD[i-1],[bz,bx]=ROAD[i], px=ax+(bx-ax)*t, pz=az+(bz-az)*t; if (pz<1.5 && pz>-42) continue; for (const s of [-1.1,1.1]) blob(px+s+rand(-.2,.2),pz,rand(1.1,1.7),'255,0,0',.32); blob(px,pz,2.6,'255,0,0',.10); }
    for (let i=0;i<90;i++) blob(rand(-30,30),rand(-78,78),rand(.8,3.4),'255,0,0',rand(.15,.5));
    x.fillStyle = 'rgb(0,255,0)'; x.fillRect(X(-28),Z(-42),(56)*K,44*Kz); x.fillRect(X(14.4),Z(2),5.2*K,10*Kz); x.fillRect(X(-6.7),Z(2),7.4*K,10*Kz);
    for (const [z0,z1] of [[75,2],[-42,-75]]) for (const L of [LEFT,RIGHT]) for (let z=z0;z>z1;z-=1.2) blob(edge(L,z),z,rand(1.2,2.6),'255,0,0',.5);
    for (let i=0;i<120;i++) blob(rand(-30,30),rand(-78,78),rand(.6,2.6),'0,0,255',rand(.2,.8));
    const zones = finishTex(c,null,false); zones.wrapS = zones.wrapT = THREE.ClampToEdgeWrapping;
    /* grass seen from above, made here: short strokes of a few greens */
    const [gc,g] = cvs(512); g.fillStyle = '#3c4229'; g.fillRect(0,0,512,512);
    for (let i=0;i<9000;i++){ const px=rand(0,512),pz=rand(0,512),a=rand(0,6.3),l=rand(4,13),v=rand(.5,1.35); g.strokeStyle=`rgba(${70*v|0},${82*v|0},${44*v|0},.55)`; g.lineWidth=rand(.8,2); for (const ox of [-512,0,512]) for (const oz of [-512,0,512]){ if (px+ox<-14||px+ox>526||pz+oz<-14||pz+oz>526) continue; g.beginPath(); g.moveTo(px+ox,pz+oz); g.lineTo(px+ox+Math.cos(a)*l,pz+oz+Math.sin(a)*l); g.stroke(); } }
    const green = finishTex(gc,null,true), ground = M.ground = std('floor', 0xffffff, .95, .0, {map:green});
    const mud = picture('ballast'), slab = picture('asphalt');
    ground.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, {tZones:{value:zones}, tMud:{value:mud}, tSlab:{value:slab}});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D tZones, tMud, tSlab; float damp;')
        .replace('#include <map_fragment>', `
          vec3 zone = texture2D(tZones, vec2(vAt.x/${W.toFixed(1)}+0.5, 0.5-vAt.z/${D.toFixed(1)})).rgb;
          vec3 turf = pow(texture2D(map, vAt.xz/2.6).rgb, vec3(2.2))*mix(0.75, 1.3, texture2D(map, vAt.zx/19.0).g*2.0), grit = pow(texture2D(tMud, vAt.xz/1.9).rgb, vec3(2.2)), tar = pow(texture2D(tSlab, vAt.xz/3.0).rgb, vec3(2.2));
          float bare = smoothstep(0.34, 0.62, zone.r+(turf.g-0.05)*-2.0), paved = smoothstep(0.45, 0.55, zone.g+(grit.r-0.1)*0.3);
          damp = smoothstep(0.35, 0.75, zone.b)*mix(0.45, 1.0, paved);
          diffuseColor.rgb = mix(mix(turf*1.5, grit*vec3(0.95,0.80,0.62), bare), tar*1.6, paved)*(1.0-0.42*damp);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, 0.30, damp);');
    };
    ground.customProgramCacheKey = () => 'valley-ground';
    const pg = new THREE.PlaneGeometry(W,D); pg.rotateX(-PI/2);
    const m = new THREE.Mesh(pg, ground); m.receiveShadow = true; scene.add(m); worldSolid.push(m); groundMesh.push(m);
  }

  /* =========================================================================
     The cliffs: rock that leans back, solid in metre steps along its foot
     ========================================================================= */
  for (const [line, side] of [[LEFT,-1],[RIGHT,1]]){
    const OUT = 31.5, H = 9, rows = [0,.7,1.8,3.2,4.8,6.6,8.6,10.5], jag = [];
    for (let i=0;i<=152;i++) jag.push(rows.map((_, k) => [k ? rand(0,.9)+k*.34 : rand(-.05,.2), k ? rand(-.35,.35) : 0]));
    for (let z0=-75;z0<75;z0+=15){
      const pos = [], uv = [], V = (i,k) => { const z = -75+i, e = edge(line, z), [o,u] = jag[i][k]; return [e+side*o, rows[k]+u, z]; };
      const tri = (...p) => { if (side>0) p.reverse(); for (const q of p){ pos.push(...q); uv.push(q[2]/3, q[1]/3+q[0]*.2); } };
      for (let i=z0+75;i<z0+90;i++){
        for (let k=0;k<rows.length-1;k++){ const a=V(i,k), b=V(i+1,k), c=V(i+1,k+1), d=V(i,k+1); tri(a,c,b); tri(a,d,c); }
        const a=V(i,rows.length-1), b=V(i+1,rows.length-1), far = q => [side*38, q[1]+2.5, q[2]]; tri(a,far(b),b); tri(a,far(a),far(b));
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2)); g.computeVertexNormals(); look(g, M.rock, 0,0,0, 0,0,0, false);
      /* solid: one box for each metre, or longer where the foot runs straight */
      const boxes = []; let from = z0, at = edge(line, z0+.5);
      const shut = to => { const w = OUT-Math.abs(at)+(Math.sign(at)!==side ? 2*Math.abs(at) : 0), cx = (side*OUT+at)/2, d = to-from; addCollider(cx,0,from+d/2,w,H+6,d); mapRects.push({x:cx,z:from+d/2,w,d,c:'#2a2f2c'}); const b = new THREE.BoxGeometry(w,H+6,d); b.translate(cx,(H+6)/2,from+d/2); boxes.push(b); };
      for (let z=z0+1;z<z0+15;z++){ const e = edge(line, z+.5); if (Math.abs(e-at)>.08){ shut(z); from = z; at = e; } } shut(z0+15);
      unseen(mergeGeoms(boxes), M.rock, 0,0,0, {ground:false});
    }
  }
  for (const s of [-1,1]){ hull(64,14,1.2, 0,0,s*75.1, M.rock, {ground:false}); for (let i=0;i<9;i++) look(new THREE.DodecahedronGeometry(rand(3.4,5),0), M.rock, -28+i*7,rand(1,3),s*77.6, rand(0,3),rand(0,3),0,false); }

  /* ---- what stands about ---- */
  const CRATE=1.25, TINTS=[0xb8a37c,0xa28659,0x8d7150], crates=[], drums=[], DRUM=[0x98352a,0x35597a,0x6d7278,0x57603f];
  const crate = (x,y,z,turn=0) => { crates.push({x,y:y+CRATE/2,z,rotY:turn,color:TINTS[crates.length%3]}); const w=CRATE*(1+.25*Math.abs(Math.sin(2*turn))); addCollider(x,y,z,w,CRATE,w); if (y<.1) mapRects.push({x,z,w:CRATE,d:CRATE,c:'#4a4238'}); };
  const drum = (x,y,z,c=0) => { drums.push({x,y:y+.475,z,rotY:x*7+z,color:DRUM[c]}); addCollider(x,y,z,.76,.95,.76); if (y<.1) mapRects.push({x,z,w:.72,d:.72,c:'#4a4a48'}); };
  const heap = (x,y,z,turn=0) => { const c=Math.cos(turn), s=Math.sin(turn); crate(x-.68*c,y,z+.68*s,turn+.05); crate(x+.68*c,y,z-.68*s,turn-.04); crate(x,y+CRATE,z,turn+.14); };
  function barrier(x, z, turn){                  // 2.5 m of concrete, along z at turn 0
    const sh = new THREE.Shape([[-.30,0],[.30,0],[.30,.12],[.13,.38],[.09,.95],[-.09,.95],[-.13,.38],[-.30,.12]].map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(sh,{depth:2.5,bevelEnabled:false}); g.translate(0,0,-1.25); { const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2.4,uv.getY(i)/2.4); }
    look(g, MAT.concrete, x,0,z, 0,turn*PI/2,0); hull(turn?2.5:.5,.95,turn?.5:2.5, x,0,z, MAT.concrete, {map:'#4e555c'}); extraShadows.push({x,z,hw:turn?1.25:.3,hd:turn?.3:1.25,s:.6});
  }
  function pallet(x, y, z, h, mat=M.wood){      // goods on a pallet
    mat = {[M.net.uuid]:M.sheetd, [M.board.uuid]:M.card, [M.white.uuid]:M.wrap, [M.wood.uuid]:M.card}[mat.uuid];
    for (let i=-1;i<2;i++) bit(1.2,.09,.1, x,y,z+i*.5, M.wood); bit(1.2,.04,1.15, x,y+.09,z, M.wood); bit(1.1,h-.13,1.05, x,y+.13,z, mat); bit(1.14,.05,1.09, x,y+h*.6,z, M.iron);
    hull(1.2,h,1.15, x,y,z, M.wood, {map:y<.1?LOW:undefined}); if (y<.1) extraShadows.push({x,z,hw:.6,hd:.6,s:.5});
  }
  /** Sandbags, along 'x' or 'z'. */
  function bags(along, x, z, l, h=1){
    for (let y=0, r=0;y<h-.05;y+=.2, r++) for (let u=-l/2+.28+(r%2)*.2;u<l/2-.1;u+=.56){ const g = new THREE.SphereGeometry(.3,7,5); g.scale(1.02,.4,.62); along==='x' ? look(g,M.bag,x+u,y+.11,z+rand(-.03,.03),0,rand(-.1,.1),0,false) : look(g,M.bag,x+rand(-.03,.03),y+.11,z+u,0,PI/2+rand(-.1,.1),0,false); }
    hull(along==='x'?l:.5,h,along==='x'?.5:l, x,0,z, M.bag, {map:LOW}); extraShadows.push({x,z,hw:along==='x'?l/2:.3,hd:along==='x'?.3:l/2,s:.6});
  }
  /** A dry stone wall, 1.05 m: enough to crouch behind. */
  function stones(along, at, a, b, h=1.05){
    const l=b-a; along==='x' ? bit(l-.2,h-.16,.34,(a+b)/2,0,at,M.rock) : bit(.34,h-.16,l-.2,at,0,(a+b)/2,M.rock);
    for (let y=0;y<h-.1;y+=.26) for (let u=a+rand(0,.2);u<b-.15;){ const w=Math.min(rand(.34,.74),b-u), g=new THREE.DodecahedronGeometry(.5,0); g.scale(w*1.02,.33,rand(.44,.56)); along==='x' ? look(g,M.rock,u+w/2,y+.13,at+rand(-.04,.04),0,rand(-.2,.2),0,y>h-.5) : look(g,M.rock,at+rand(-.04,.04),y+.13,u+w/2,0,PI/2+rand(-.2,.2),0,y>h-.5); u+=w; }
    hull(along==='x'?l:.5,h,along==='x'?.5:l, along==='x'?(a+b)/2:at,0,along==='x'?at:(a+b)/2, M.rock, {map:LOW});
  }
  /** A boulder one can hide behind. */
  function boulder(x, z, r){ const g=new THREE.DodecahedronGeometry(r,1), p=g.attributes.position, seen=new Map(); for (let i=0;i<p.count;i++){ const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(3)).join(); if (!seen.has(k)) seen.set(k,rand(.84,1.08)); const f=seen.get(k); p.setXYZ(i,p.getX(i)*f,p.getY(i)*f*.85,p.getZ(i)*f); } g.computeVertexNormals(); look(g,M.rock,x,r*.42,z,0,rand(0,6),0); hull(r*1.55,r*1.15,r*1.55,x,0,z,M.rock,{map:LOW}); extraShadows.push({x,z,hw:r*.8,hd:r*.8,s:.5}); }
  /** A pine. solid: one can bump into it. */
  function pine(x, z, h, solid=true, y=0){
    look(new THREE.CylinderGeometry(.09,.2,h*.5,6), M.bark, x,y+h*.25,z,0,rand(0,3),0,solid);
    for (let i=0;i<5;i++){ const k=i/5, r=(1-k)*h*.24+.25, g=new THREE.ConeGeometry(r,h*.30,7,1,true), p=g.attributes.position; for (let j=0;j<p.count;j++) if (p.getY(j)<0) p.setY(j,p.getY(j)+rand(-.16,.10)); g.computeVertexNormals(); look(g,M.pine,x+rand(-.06,.06),y+h*(.30+k*.60),z+rand(-.06,.06),0,rand(0,6),0,solid); }
    if (solid){ hull(.36,3,.36,x,0,z,M.bark,{ground:false,map:'#35402f'}); extraShadows.push({x,z,hw:1.1,hd:1.1,s:.35}); }
  }
  /* a lamp where LAMPS says, on what it hangs from */
  for (const {at:[x,y,z], kind, face, color} of LAMPS){
    const bulb = color===SODIUM ? lit.sodium : color===COOL ? lit.cool : kind==='head' ? lit.head : kind==='dot' ? lit.red : lit.warm;
    if (kind==='mast'){ rod(.10,y+.25, x+.5,(y+.25)/2,z, M.steel,'y',8,.06); bit(.9,.07,.07, x+.1,y+.12,z, M.steel); bit(.5,.12,.3, x,y+.04,z, M.iron); bit(.4,.04,.22, x,y,z, bulb); hull(.22,y,.22, x+.5,0,z, M.steel, {ground:false}); }
    else if (kind==='bracket'){ bit(.4,.12,.3, x,y+.03,z, M.iron); bit(.3,.04,.2, x,y,z, bulb); bar(.03,[x-face[0]*.5,y+.2,z-face[1]*.5],[x,y+.12,z],M.iron); }
    else if (kind==='bulb'){ look(new THREE.ConeGeometry(.24,.16,12,1,true), M.iron, x,y+.10,z); look(new THREE.SphereGeometry(.07,8,6), bulb, x,y,z); }
    else if (kind==='work'){ bit(.10,.05,.10, x,y,z, M.iron); look(new THREE.SphereGeometry(.03,8,6), lit.warm, x,y-.02,z); }
    else if (kind==='dot') look(new THREE.SphereGeometry(.045,8,6), bulb, x,y,z);
    else if (kind==='head') look(new THREE.CylinderGeometry(.11,.11,.05,12), bulb, x,y,z, PI/2,0,0);
  }

  /* =========================================================================
     1. The landing wood and the checkpoint
     ========================================================================= */
  for (const [x,z,h] of [[-20,72,8],[-8.5,71,9],[-21.5,64,7.5],[-10.5,65,8.5],[-5.6,68.6,7],[-1.5,69,8],[-15.2,59.6,8],[-8.4,58.2,7.5],[2.6,66.4,8.5],[7.4,64,8],[-9.6,54,7],[12.6,61.4,7.5],[17.2,57.4,8],[-3.4,60.4,6.5],[-5.4,55.6,7.6]]) pine(x,z,h);
  for (const [x,z,r] of [[-12.6,67.8,1.1],[-6.4,62.8,1],[1.2,61.6,.9],[9.6,58.2,1.1],[-12.2,55.4,1]]) boulder(x,z,r);
  { const g=new THREE.CylinderGeometry(.32,.38,4.6,9); look(g,M.bark,-1.6,.34,57.4,0,.0,PI/2); hull(4.6,.7,.7,-1.6,0,57.4,M.bark,{map:LOW}); }     // a fallen trunk
  { /* the wall across the valley, the gate in it, and the hut whose switch opens it */
    const H=4.5, run=(a,b) => { wall(b-a,H,.3,(a+b)/2,0,49,MAT.concrete,{map:WALLS,ground:false}); for (let k=a+.2;k<=b;k+=2.6) bar(.03,[k,H,49],[k,H+.55,49.25],M.iron); for (const v of [.2,.4,.55]) bar(.012,[a,H+v,49+v*.45],[b,H+v,49+v*.45],M.iron,4); };
    run(-13,2.6); run(8.4,20.5); for (const x of [2.45,8.55]){ wall(.5,4.8,.6,x,0,49,MAT.concrete,{ground:false}); } wall(5.8,1.4,.3,5.5,3.1,49,MAT.concrete,{ground:false});   // all too high to climb
    gate('road','x',49,2.7,8.3,3.1,M.green); wayThrough('x',49,[2.7,8.3,0,3.1],.3,{top:false});
    bags('x',2.2,52.4,2.6); bags('z',1,53.4,1.6); barrier(8.8,55.4,0); bit(.35,1.05,.35, 9,0,51.2, M.yellow); for (let i=0;i<10;i++){ const P=k => [9-k*.34,1.05+k*.42,51.2]; bar(.06,P(i),P(i+1),i%2?M.red:M.white); }   // the barrier, left open hull(.4,1.1,.4,9,0,51.2,M.yellow);
    const x0=10.6,x1=14.2,z0=51.2,z1=54.8,T=.2; cut('x',z1,x0,x1,0,2.7,T,M.plaster,[[11.4,12.9,0,2.35]]); cut('x',z0,x0,x1,0,2.7,T,M.plaster,[]); cut('z',x0,z0+.1,z1-.1,0,2.7,T,M.plaster,[[52,53.6,1.05,2.1]]); cut('z',x1,z0+.1,z1-.1,0,2.7,T,M.plaster,[]);
    trim('x',z1,[11.4,12.9,0,2.35],M.blue); trim('z',x0,[52,53.6,1.05,2.1],M.blue); wall(4.4,.2,4.4,(x0+x1)/2,2.7,(z0+z1)/2,M.tar,{collide:false,ceiling:true});
    bit(.5,.8,.16,12.4,1.1,z0+.2,M.iron); bit(.10,.10,.06,12.3,1.55,z0+.3,lit.red); bit(.10,.10,.06,12.5,1.55,z0+.3,lit.sodium); sign(['GATE'],.5,.16,12.4,2.02,z0+.13,0); wall(1,.78,.6,13.4,0,53.8,M.wood); sign(['CHECKPOINT 3','STOP AND WAIT'],2.2,.8,12.4,2.4,z1+.13,0,{back:'#173246',wear:30});
    heap(17,0,52.4,.1); drum(15.6,0,51.4,1); drum(16,0,50.4,2); pallet(-9.4,0,50.6,1.2,M.net); pallet(-7.8,0,50.5,.9,M.white);
  }

  /* =========================================================================
     2. The fields: a farmhouse to look out from, a barn and a tower to look out for
     ========================================================================= */
  { /* the farmhouse, half of its roof gone. Stairs along its west wall */
    const x0=-24, x1=-15, z0=35.2, z1=42.6, T=.34, H=UP+2.5;
    cut('x',z1,x0-.17,x1+.17,0,H,T,M.brick,[[-18.4,-16.8,0,2.3]]); cut('x',z0,x0-.17,x1+.17,0,H,T,M.brick,[[-21.4,-19.4,UP+.8,UP+2.35],[-18.2,-16.2,UP+.8,UP+2.35]]);
    cut('z',x1,z0+.17,z1-.17,0,H,T,M.brick,[[36.6,38,0,2.3],[39.6,41.2,UP+.8,UP+2.35]]); cut('z',x0,z0+.17,z1-.17,0,H,T,M.brick,[]);
    trim('x',z1,[-18.4,-16.8,0,2.3],M.wood); trim('z',x1,[36.6,38,0,2.3],M.wood); for (const h of [[-21.4,-19.4,UP+.8,UP+2.35],[-18.2,-16.2,UP+.8,UP+2.35]]) trim('x',z0,h,M.wood,{bars:0}); trim('z',x1,[39.6,41.2,UP+.8,UP+2.35],M.wood);
    climb('z',40.9,36.5,-23.7,-22.4,0,UP,M.wood,{rails:[1]}); floor(7.2,.2,7.1,-18.75,UP-.2,38.9,M.wood); floor(1.5,.2,1.2,-23.05,UP-.2,35.95,M.wood); railing('z',-22.3,37,42.4,UP,M.wood,.95);
    look(block(4.9,.14,7.9,M.dark),M.dark,-22,H+.95,39,0,0,.42); hull(4.6,.3,7.4,-22,H+1.2,39,M.dark,{collide:false}); for (let i=0;i<5;i++) bar(.06,[-19.6,H+1.9,36+i*1.5],[-15+rand(-1.6,.2),H+.1+rand(0,.5),36+i*1.5],M.dark);
    wall(1.6,.8,.8,-16.6,0,41.4-2.6,M.wood,{map:LOW}); crate(-16,UP,41.6,.1); pallet(-21,0,36.6,1,M.card); stones('z',-13.4,36,40); stones('x',46.6,-13,-7);
  }
  for (const [al,at,a,b] of [['x',38.4,6,9],['x',33.2,-9,-4.6],['x',33.2,8,13.4],['z',18,30,35],['x',28.6,-20,-14.6],['x',27.4,13,18],['x',21.6,-10,-5.6],['x',20.4,6.2,11],['z',-2.4,34.4,37.6]]) stones(al,at,a,b);
  for (const [x,z,r] of [[1.6,41.6,1.1],[21.8,37.4,1.2],[-8.2,29.2,1],[22.2,26.4,1.1],[-22.6,24.8,1],[6.8,30.2,.95]]) boulder(x,z,r);
  for (const [x,z,h] of [[23.6,43.4,8],[-25.4,32,7.5],[24.8,32.2,8.5],[16.6,44.4,7],[-24.6,20.6,7]]) pine(x,z,h);
  { /* the barn: its loft is open towards the fields, and has a ladder nobody needs but the guard */
    const x0=-25, x1=-16, z0=14.2, z1=19.6, T=.22; cut('z',x1,z0,z1,0,LOFT+2.6,T,M.dark,[[15.6,17.6,0,2.5]]); cut('z',x0,z0,z1,0,LOFT+2.6,T,M.dark,[]); cut('x',z0,x0,x1,0,LOFT+2.6,T,M.dark,[]); cut('x',z1,x0,x1,0,LOFT-.1,T,M.dark,[[-21.6,-19.2,0,2.4]]); trim('z',x1,[15.6,17.6,0,2.5],M.wood); trim('x',z1,[-21.6,-19.2,0,2.4],M.wood);
    floor(8.8,.2,5.2,-20.5,LOFT-.2,16.9,M.wood); railing('x',z1-.05,x0+.1,x1-.1,LOFT,M.wood,.9); for (const s of [-1,1]) look(block(5.1,.12,6.4,M.dark),M.dark,-20.5+s*2.3,LOFT+3.3,16.9,0,0,-s*.32); hull(9.4,.3,5.8,-20.5,LOFT+2.7,16.9,M.dark,{collide:false});
    for (const [x,y,z] of [[-23.4,0,15.6],[-22,0,15.2],[-23.8,LOFT,15.4],[-18,LOFT,15.3],[-17.2,LOFT,15.5]]) { bit(1.2,.8,.9,x,y,z,M.bag); hull(1.2,.8,.9,x,y,z,M.bag); } hull(2.4,1.2,.1,-20.5,LOFT,z1+.1,M.wood,{ground:false,solid:false});
  }
  { /* the sniper tower. Its ladder is pulled up */
    const x=17, z=20, L=1.7; for (const a of [-L,L]) for (const b of [-L,L]){ bit(.22,TOWER,.22,x+a,0,z+b,M.dark); hull(.3,TOWER,.3,x+a,0,z+b,M.dark,{ground:false}); }
    for (const [p,q] of [[[-L,-L],[L,-L]],[[L,-L],[L,L]],[[L,L],[-L,L]],[[-L,L],[-L,-L]]]) for (const y of [0,TOWER/2]){ bar(.05,[x+p[0],y+.2,z+p[1]],[x+q[0],y+TOWER/2,z+q[1]],M.dark); bar(.05,[x+q[0],y+.2,z+q[1]],[x+p[0],y+TOWER/2,z+p[1]],M.dark); }
    floor(4.2,.2,4.2,x,TOWER-.2,z,M.wood); for (const s of [-1,1]){ wall(4.2,.95,.12,x,TOWER,z+s*2.04,M.dark,{ground:false}); wall(.12,.95,4,x+s*2.04,TOWER,z,M.dark,{ground:false}); }
    for (const a of [-1.95,1.95]) for (const b of [-1.95,1.95]) bit(.12,2.5,.12,x+a,TOWER,z+b,M.dark); look(new THREE.ConeGeometry(3.5,1,4),M.sheet,x,TOWER+3,z,0,PI/4,0); hull(4.6,.3,4.6,x,TOWER+2.5,z,M.sheet,{collide:false}); mapRects.push({x,z,w:4.2,d:4.2,c:RAISED});
    bags('x',x-4.6,z-1,2.4); drum(x+3.4,0,z+1,3); drum(x+3.5,0,z+.1,3);
  }

  /* =========================================================================
     3. The compound's south wall, 10 m thick, with the drain under it and the main gate through it
     ========================================================================= */
  {
    const Z1=12, Z0=2, R=.56, mid=7, put=(a,b,c,d) => hull(b-a,WALL,d-c,(a+b)/2,0,(c+d)/2,MAT.concrete,{ground:false,map:WALLS});
    put(-28.8,-6-R,Z0,Z1); put(-6-R,-R,Z0,mid-R); put(-6+R,14.4,mid+R,Z1); put(R,14.4,Z0,mid+R); put(19.6,28.8,Z0,Z1); hull(5.2,WALL-3.6,Z1-Z0,17,3.6,mid,MAT.concrete,{ground:false}); hull(7.2,WALL-1,Z1-Z0,-3,1,mid,MAT.concrete,{collide:false,ground:false,ceiling:true}); addCollider(-3,1,mid,7.2,WALL-1,Z1-Z0);
    /* faces: concrete panels below, earth with grass on top */
    for (const [z,s] of [[Z1,1],[Z0,-1]]){ for (const [a,b] of [[-28.6,-6.7],[-5.3,14.4],[19.6,28.6]].map(([a,b]) => s>0 ? [a,b] : a===-28.6 ? [-28.6,-.7] : a===-5.3 ? [.7,14.4] : [a,b])) for (let u=a;u<b-.1;u+=3){ const w=Math.min(3,b-u); bit(w-.05,WALL,.24,u+w/2,0,z-s*.11,MAT.concrete); bit(.22,WALL+.1,.34,u,0,z-s*.1,MAT.concrete); }
      const px=s>0?-6:0; bit(1.5,WALL-1.25,.24,px,1.25,z-s*.11,MAT.concrete); bit(1.5,.03,.24,px,0,z-s*.11,MAT.concrete); { const g=new THREE.TorusGeometry(.73,.13,8,22); look(g,MAT.concrete,px,PIPE.y+.06,z+s*.03); } for (const c of [-1,1]) bit(.2,1.25,.2,px+c*.72,0,z-s*.13,MAT.concrete);
      for (let u=-28;u<28.5;u+=2.8) bar(.03,[u,WALL,z-s*.3],[u,WALL+.8,z+s*.15],M.iron); for (const v of [.25,.5,.75]) bar(.013,[-28.4,WALL+v,z-s*(.3-v*.5)],[28.4,WALL+v,z-s*(.3-v*.5)],M.iron,4); }
    bit(57,.1,Z1-Z0-.4,0,WALL-.08,mid,M.tar);
    /* the drain: two bends, so that one can't see through it */
    const ring=(len,x,z,turn) => { const g=new THREE.CylinderGeometry(PIPE.r,PIPE.r,len,18,1,true); g.rotateX(PI/2); { const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*2,uv.getY(i)*len/2); } look(g,M.drain,x,PIPE.y,z,0,turn,0,false); for (let u=-len/2+.3;u<len/2;u+=.6){ const t=new THREE.TorusGeometry(PIPE.r-.015,.022,5,18); look(t,M.rust,x+(turn?u:0),PIPE.y,z+(turn?0:u),0,turn,0,false); } };
    ring(Z1-mid-.45,-6,(Z1+mid+.45)/2,0); ring(5.1,-3,mid,PI/2); ring(mid-Z0-.45,0,(mid+Z0-.45)/2,0); 
    /* and a square pit at each, open to the two pipes that meet there */
    for (const [x,side] of [[-6,-1],[0,1]]){ bit(.06,1.14,1.3,x+side*.63,-.02,mid,M.plaster); bit(1.3,1.14,.06,x,-.02,mid+side*.63,M.plaster); bit(1.3,.06,1.3,x,PIPE.y+PIPE.r,mid,M.plaster); }
    gate('grate','x',Z1-.5,-6-R,-6+R,1.05,M.rust,{kind:'bars'}); wayThrough('x',Z0+.1,[-.55,.55,0,.95],.2,{top:false});
    /* the main gate */
    for (const z of [Z1-.3,Z0+.3]) gate('main'+(z>mid?'S':'N'),'x',z,14.6,19.4,3.5,M.iron,{fill:z>mid ? [mid,Z1-.2,3.6] : [Z0+.2,mid,3.6]}); for (const x of [14.45,19.55]) bit(.3,3.7,10,x,0,mid,MAT.concrete); noWay('x',Z1+.05,[14.6,19.4,0,3.5],.1,[.9,1.7]); sign(['RESTRICTED AREA','NO ENTRY'],3.4,1,17,4.25,Z1+.14,0,{back:'#7a1f16',wear:30});
    bags('x',13,15,2.6); bags('x',21.6,15,2.6); barrier(17,16.4,1); pine(-13.6,15,6); boulder(-9.4,14.6,1);
  }

  /* =========================================================================
     4. The compound
     ========================================================================= */
  {
    /* its other walls stand before the cliffs */
    for (const s of [-1,1]){ wall(.4,4.6,44.4,s*27.6,0,-20,MAT.concrete,{map:WALLS,ground:false}); for (let z=1;z>-42;z-=3) bit(.6,4.7,.3,s*27.6,0,z,MAT.concrete); for (const v of [.25,.5]) bar(.013,[s*27.5,4.6+v,2],[s*27.5,4.6+v,-42],M.iron,4); }
    const run=(a,b) => { wall(b-a,4.6,.4,(a+b)/2,0,-42,MAT.concrete,{map:WALLS,ground:false}); for (const v of [.25,.5]) bar(.013,[a,4.6+v,-42],[b,4.6+v,-42],M.iron,4); }; run(-28.6,-11.3); run(-4.7,28.6); for (const x of [-11.2,-4.8]) wall(.7,4.9,.8,x,0,-42,MAT.concrete,{ground:false}); wall(6,.6,.4,-8,4,-42,MAT.concrete,{ground:false});
    gate('north','x',-42,-10.85,-5.15,4,M.iron,{kind:'blast',quick:true}); wayThrough('x',-42,[-10.85,-5.15,0,4],.4,{top:false});
    /* barracks, shut: light in some windows */
    const hut=(x0,x1,z0,z1,h,name) => { wall(x1-x0,h,z1-z0,(x0+x1)/2,0,(z0+z1)/2,M.plaster,{map:WALLS}); bit(x1-x0+.5,.2,z1-z0+.5,(x0+x1)/2,h,(z0+z1)/2,M.tar);
      for (let z=z0+1.6;z<z1-1;z+=2.5){ const on=dice()<.45; bit(.06,1.1,1.2,x1+.01,1.3,z,on?lit.pane:M.glass); bit(.1,.08,1.4,x1+.03,1.2,z,M.wood); bit(.1,1.1,.06,x1+.04,1.3,z,M.wood); } bit(.08,2.1,1,x1+.02,0,(z0+z1)/2+.6,M.blue); if (name) sign(name,2.6,.5,x1+.1,2.75,(z0+z1)/2,PI/2,{back:'#173246',wear:25}); };
    hut(-26,-16.4,-9,-2,3.4,['BARRACKS 1']); hut(-26,-16.4,-19,-12,3.4,['BARRACKS 2']);
    /* the guards' office, where the key is */
    { const x0=10.4,x1=20,z0=-15.6,z1=-8.4,T=.24,H=3.1; cut('x',z1,x0-.12,x1+.12,0,H,T,M.plaster,[[11.6,13,0,2.3],[15.4,17.4,1.05,2.2]]); cut('x',z0,x0-.12,x1+.12,0,H,T,M.plaster,[[17.4,18.8,0,2.3]]); cut('z',x0,z0+.12,z1-.12,0,H,T,M.plaster,[[-13.6,-11.8,1.05,2.2]]); cut('z',x1,z0+.12,z1-.12,0,H,T,M.plaster,[]);
      trim('x',z1,[11.6,13,0,2.3],M.blue); trim('x',z1,[15.4,17.4,1.05,2.2],M.blue); trim('x',z0,[17.4,18.8,0,2.3],M.blue); trim('z',x0,[-13.6,-11.8,1.05,2.2],M.blue); wall(x1-x0+.5,.22,z1-z0+.5,(x0+x1)/2,H,(z0+z1)/2,M.tar,{collide:false,ceiling:true}); cut('z',15.2,z0+.12,z1-.12,0,H,.16,M.plaster,[[-13,-11.6,0,2.3]]); trim('z',15.2,[-13,-11.6,0,2.3],M.wood);
      wall(1.8,.78,.8,18.4,0,-10,M.wood,{map:LOW}); wall(.5,1.5,1.4,19.5,0,-13.4,M.iron); bit(.5,.5,.06,18.2,.78,-9.8,M.iron); wall(.8,.78,1.6,11.1,0,-14.4,M.wood); wall(1.9,.45,.8,13.6,0,-15,M.green); bit(1.2,.8,.05,17,1.5,z1-.14,M.card); sign(['GUARD OFFICE'],2.4,.42,13.9,2.72,z1+.15,0,{back:'#173246',wear:20}); }
    /* the cells: a hall, and two rooms behind bars */
    { const x0=8,x1=24,z0=-38.4,z1=-28,T=.3,H=3.2; cut('x',z1,x0-.15,x1+.15,0,H,T,M.brick,[[20.4,21.8,0,2.3]]); cut('x',z0,x0-.15,x1+.15,0,H,T,M.brick,[]); cut('z',x0,z0+.15,z1-.15,0,H,T,M.brick,[[-32,-30.4,0,2.3]]); cut('z',x1,z0+.15,z1-.15,0,H,T,M.brick,[]);
      trim('z',x0,[-32,-30.4,0,2.3],M.blue); trim('x',z1,[20.4,21.8,0,2.3],M.blue); wall(x1-x0+.5,.24,z1-z0+.5,(x0+x1)/2,H,(z0+z1)/2,M.tar,{collide:false,ceiling:true});
      cut('x',-34,x0+.15,15.9,0,H,.2,M.brick,[]); for (const x of [15.9,19.8]) wall(.2,H,4.2,x,0,-36.1,M.brick,{ground:false}); gate('cells','x',-34,16.1,19.7,2.6,M.iron,{kind:'bars'}); wall(4,H-2.6,.14,17.9,2.6,-34,M.brick,{ground:false}); cut('x',-34,19.8,x1-.15,0,H,.2,M.brick,[]); wayThrough('x',-34,[16.1,19.7,0,2.6],.2,{top:false});
      wall(1.4,.45,.7,16.9,0,-37.7,M.green); wall(1.5,.78,.7,10.6,0,-28.9,M.wood); wall(.5,1.9,1.2,8.6,0,-33.2,M.iron); sign(['HOLDING BLOCK'],2.8,.5,x0-.17,2.75,-31.2,-PI/2,{back:'#7a1f16',wear:25}); }
    /* the generator, the mess tent and what is parked */
    wall(4.2,2.4,3,-3.4,0,-15.6,M.green,{map:CARS}); rod(.12,1.1,-4.4,2.9,-15.6,M.iron); for (const z of [-14.06]) for (let i=0;i<7;i++) bit(3.4,.06,.04,-3.4,.5+i*.25,z,M.iron); sign(['GENERATOR'],1.8,.36,-1.28,1.9,-15.6,PI/2);
    { const x=-13.2,z=-28.4,w=5.2,d=6; for (const s of [-1,1]){ look(block(3.1,.05,d,M.sheetd),M.sheetd,x+s*1.36,2.45,z,0,0,-s*.5); wall(.08,1.75,d,x+s*w/2,0,z,M.sheetd,{map:LOW,ground:false}); } for (const a of [-d/2+.1,d/2-.1]) rod(.05,3.2,x,1.6,z+a,M.wood); wall(1,.78,3.2,x,0,z,M.wood,{map:LOW}); hull(w,.1,d,x,2.9,z,M.sheetd,{collide:false}); }
    truck(-15.4,-37.4,1); truck(-22.6,-25.2,0); truck(3,-36.6,0);
    /* something to step behind as one comes out of the drain */
    heap(2.8,0,-.4,1.55); crate(-3.1,0,-.6,.05); bags('x',-.3,-3.4,3.4,1.15); pallet(5,0,.6,1.3,M.net); pallet(9.4,0,.2,1.2,M.card); pallet(-11.4,0,-1,1.3,M.white);
    for (const [x,z,t] of [[-12.4,-11.4,1],[7.6,-20.4,1],[-3.6,-22.6,1],[15.4,-20,1],[-8.4,-33.6,1],[4.4,-5.4,0]]) barrier(x,z,t);
    for (const [x,z,t] of [[24.6,-9.4,1.5],[-3.4,-34.4,1.5],[24.6,-25.4,.1],[-13.6,-17.8,1.55],[9.2,-24.8,.05]]) heap(x,0,z,t);
    for (const [x,z,c] of [[-5.9,-17.2,0],[-5.8,-16.2,2],[21.4,-13,1],[21.3,-14,1],[6.9,-34.6,3],[6.8,-35.6,3],[-25.6,-38.4,2],[-24.6,-38.8,0],[22.8,-3.8,1],[6.6,-15.4,0],[-14.6,-32.6,2]]) drum(x,0,z,c);
    for (const [x,z,h,m] of [[11.4,-18.4,1.3,M.net],[12.8,-18.3,1,M.card],[-17.6,-22.4,1.3,M.net],[-1,-39.6,1.2,M.card],[25.6,-17.6,1.3,M.white],[-12.4,-39.8,1.1,M.net],[5.6,-25.4,1.2,M.card]]) pallet(x,0,z,h,m);
  }
  /** An army lorry with a canvas back, along z at turn 0. Its cab faces -z. */
  function truck(x, z, turn, face=1, map=CARS){
    const P=(u,v) => turn ? [x+v*face,z+u] : [x+u,z+v*face], b=(w,h,d,u,y,v,m) => { const [px,pz]=P(u,v); turn ? bit(d,h,w,px,y,pz,m) : bit(w,h,d,px,y,pz,m); };
    b(2.1,.24,6.4,0,.72,0,M.iron); b(2.3,1.0,1.7,0,.85,-2.5,M.green); b(2.2,.75,1.3,0,1.85,-2.25,M.green); b(2.1,.55,.05,0,1.95,-2.93,M.glass); b(2.24,.5,.9,0,1.95,-2.25,M.glass); b(2.2,.7,.5,0,.7,-3.2,M.green); b(2.35,.14,4.2,0,.95,1.05,M.wood);
    for (const s of [-1,1]){ b(.07,.5,4.2,s*1.15,1.08,1.05,M.green); b(.05,1.2,4.1,s*1.1,1.55,1.05,M.sheetd); for (const v of [-2.3,.6,2]){ const [px,pz]=P(s*.98,v); look(new THREE.CylinderGeometry(.48,.48,.3,16),MAT.rubber||M.iron,px,.48,pz,turn?PI/2:0,0,turn?0:PI/2); } } b(2.25,.06,4.1,0,2.75,1.05,M.sheetd); b(2.1,1.2,.05,0,1.55,-.98,M.sheetd);
    hull(turn?6.6:2.4,1.2,turn?2.4:6.6,x,.55,z,M.green,{collide:false,map}); hull(...(turn?[5.2,1.1,2.3]:[2.3,1.1,5.2]),...(([px,pz]) => [px,1.7,pz])(P(0,.35)),M.green,{collide:false}); addCollider(x,0,z,turn?6.6:2.4,2.75,turn?2.4:6.6); extraShadows.push({x,z,hw:turn?3.2:1.1,hd:turn?1.1:3.2,s:.7});
  }

  /* =========================================================================
     5. The road out, and the lorry that waits at its end
     ========================================================================= */
  {
    bags('x',-4.6,-47.6,3); bags('x',-12,-47.4,3); barrier(-15.4,-45.4,0); barrier(-2.2,-53.6,1); bags('z',-10,-54.6,2.6); bags('x',2.4,-57.6,3); barrier(8.4,-60.6,1); bags('x',13,-58.4,3); barrier(5,-64.4,1);
    heap(-17.4,0,-52.4,1.5); drum(-18.2,0,-46.2,0); drum(2.4,0,-46.4,2); drum(3.2,0,-46,0); for (const [x,z,r] of [[-9.6,-58,1.1],[14.8,-55.6,1],[1,-66,1.1],[21.6,-61.4,1.1],[9.4,-69.4,1]]) boulder(x,z,r);
    for (const [x,z,h] of [[-15.6,-49.6,7],[-12.8,-57.6,8],[4.6,-72,8],[24.4,-66.2,8],[21.8,-71.6,8.5],[11.8,-56,7],[-4,-63.4,7.5]]) pine(x,z,h);
    /* burnt out, across half of the road */
    { const g=[[2.0,.5,4.6,0,.35,0],[1.8,.55,2,0,.85,.2],[1.9,.3,1.2,0,.8,-1.7]]; for (const [w,h,d,x,y,z] of g) look(block(w,h,d,M.rust),M.rust,-4.6+Math.cos(.5)*x+Math.sin(.5)*z,y+h/2,-58.8-Math.sin(.5)*x+Math.cos(.5)*z,0,.5,.03); hull(2.9,1.2,4.4,-4.6,0,-58.8,M.rust,{map:CARS}); extraShadows.push({x:-4.6,z:-58.8,hw:1.4,hd:2.1,s:.8}); }
    truck(15.6,-67.6,0,-1);
  }

  /* ---- tall grass: crossed blades, thick where GRASS says and thin elsewhere ---- */
  {
    const [c,x] = cvs(128); for (let i=0;i<46;i++){ const px=rand(8,120), l=rand(46,120), b=rand(-22,22), v=rand(.6,1.25); x.strokeStyle=`rgb(${84*v|0},${94*v|0},${52*v|0})`; x.lineWidth=rand(2,4.4); x.beginPath(); x.moveTo(px,128); x.quadraticCurveTo(px+b*.2,128-l*.6,px+b,128-l); x.stroke(); }
    const blades = std('cloth', 0xffffff, 1, 0, {map:finishTex(c,null,true), alphaTest:.45, side:THREE.DoubleSide}); blades.map.wrapS = blades.map.wrapT = THREE.ClampToEdgeWrapping;
    blades.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };   // lit from above on both sides
    blades.customProgramCacheKey = () => 'valley-grass';
    const tuft = (px,pz,h) => { for (const a of [0,PI/2]){ const g=new THREE.PlaneGeometry(h*1.25,h); g.translate(0,h/2,0); const n=g.attributes.normal; for (let i=0;i<4;i++) n.setXYZ(i,0,1,0); look(g,blades,px,-.03,pz,0,a+rand(0,1.5),0,false); } };
    for (const [x0,z0,x1,z1] of GRASS){ for (let px=x0+.3;px<x1;px+=.8) for (let pz=z0+.3;pz<z1;pz+=.8) tuft(px+rand(-.25,.25),pz+rand(-.25,.25),rand(.9,1.25)); mapRects.push({x:(x0+x1)/2,z:(z0+z1)/2,w:x1-x0,d:z1-z0,c:'#26382a'}); }
    for (let i=0;i<520;i++){ const north=dice()<.3, pz=north?rand(-73,-44):rand(13,73), l=edge(LEFT,pz)+.5, r=edge(RIGHT,pz)-.5; tuft(rand(l,r),pz,rand(.22,.42)); }
  }
  /* pines on the cliffs, against the sky */
  for (let z=-74;z<75;z+=3.4) for (const [L,s] of [[LEFT,-1],[RIGHT,1]]) pine(edge(L,z)+s*rand(4.5,7),z+rand(-1,1),rand(5,8.5),false,10);

  /* ---- put it together ---- */
  kit.instancedByColor(new THREE.BoxGeometry(CRATE,CRATE,CRATE), MAT.crate, crates);
  kit.instancedByColor(new THREE.CylinderGeometry(.36,.36,.95,24,1), MAT.barrel, drums);
  const slices = [];
  for (const {mat, cast, list} of looks.values()){
    const m = new THREE.Mesh(mergeGeoms(list.map(g => g.index ? g.toNonIndexed() : g)), mat), glows = mat.isMeshBasicMaterial;
    m.geometry.computeBoundingBox(); const {min, max} = m.geometry.boundingBox; slices.push([m, min.z, max.z]);
    m.userData.area = m.userData.slice = true; if (mat.name==='cloth' && mat.alphaTest) m.renderOrder = -1;   // the ground behind grass needn't be drawn then
    m.castShadow = cast && !glows && !mat.transparent && !mat.alphaTest; m.receiveShadow = !glows && !mat.alphaTest; scene.add(m);
  }
  kit.slices(slices);
  { /* every sign in one picture, as in night.js */
    const S=2048, [c,x]=cvs(S), parts=[]; let cx=0, cy=0, row=0;
    for (const s of signs){
      const ppm=Math.min(150, 900/s.w), w=Math.ceil(s.w*ppm), h=Math.ceil(s.h*ppm); if (cx+w+4>S){ cx=0; cy+=row+4; row=0; } if (cy+h>S) break; row=Math.max(row,h);
      x.save(); x.beginPath(); x.rect(cx,cy,w,h); x.clip(); if (s.back){ x.fillStyle=s.back; x.fillRect(cx,cy,w,h); x.strokeStyle=s.color; x.lineWidth=h*.03; x.strokeRect(cx+h*.05,cy+h*.05,w-h*.1,h*.9); }
      x.fillStyle=s.color; x.textAlign='center'; x.textBaseline='middle'; const n=s.lines.length;
      s.lines.forEach((t,i) => { let size=h*(n>1?(i?.26:.50):.78); x.font=`bold ${size}px "Arial Narrow", Arial, sans-serif`; const tw=x.measureText(t).width, most=w*.9; if (tw>most) x.font=`bold ${size*most/tw}px "Arial Narrow", Arial, sans-serif`; x.fillText(t,cx+w/2,cy+h*(n>1?(i?.80:.34):.53)); });
      x.globalCompositeOperation=s.back?'source-atop':'destination-out';
      for (let i=0;i<s.wear;i++){ const px=cx+rand(0,w), py=cy+rand(0,h), r=rand(2,h*.14), a=rand(.15,.7), g=x.createRadialGradient(px,py,0,px,py,r); g.addColorStop(0,s.back?`rgba(70,52,38,${a*.5})`:`rgba(0,0,0,${a})`); g.addColorStop(1,'rgba(0,0,0,0)'); x.fillStyle=g; x.fillRect(px-r,py-r,2*r,2*r); } x.restore();
      const g=new THREE.PlaneGeometry(s.w,s.h), uv=g.attributes.uv; for (let i=0;i<4;i++) uv.setXY(i,(cx+uv.getX(i)*w)/S,1-(cy+(1-uv.getY(i))*h)/S);
      g.applyMatrix4(new THREE.Matrix4().compose(V3(s.x,s.y,s.z), _q.setFromEuler(_e.set(0,s.ry,0)), V3(1,1,1))); parts.push(g); cx+=w+4;
    }
    const t=finishTex(c,null,true); t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
    const m=new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({map:t, transparent:true, alphaTest:.06, roughness:.8, metalness:0, polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3})); m.receiveShadow=true; scene.add(m);
  }
}
window.IronholdMaps.define('valley', {
  half:75, across:32, see:66, minimap:34,
  crawls:[[-6.6,6.4,-5.4,12.9],[-6.6,6.4,.6,7.6],[-.6,1.1,.6,7.6]], grass:GRASS, moon:[[-24,35.2,-15,42.6,0],[-25,14.2,-16,19.6,0],[-29,13,29,48.5,.55]],
  /* the moon, low in the north-west: it shows the towers against the sky */
  sun:{dir:[-.46,.70,-.28], color:0xa3bbe8, strength:.95},
  hemi:{sky:0x5c6f92, ground:0x3a3c40, strength:.34}, bounce:{color:0x58647c, strength:.10}, fill:{color:0x5f7396, strength:.12},
  sky:{zenith:'#0e131b', high:'#151c27', mid:'#202a37', low:'#324050', haze:'#3b4757', ground:'#1a1f26', cloudDark:'#171d26', cloudLight:'#3a4555', night:1, cover:.24},
  fog:{color:0x121924, density:.0225},
  exposure:1.42, dust:.3, lamps:LAMPS, puddles:[], slab:false, fence:false, district:false, skyline:false,
  surfaces:['concrete','containers','crates','guns','rust','fence'],
  containers:CONTAINERS, props:[],
  /* only the mission is played here, and its guards have rounds of their own */
  routes:Array.from({length:10}, (_, i) => [[(i%5)*1.5-3,i<5?-25:-26.5],[(i%5)*1.5-3,-24]]), upper:[], deck:UP,
  words:{sector:'SECTOR 12', place:'KESSEL VALLEY', title:['KESSEL','VALLEY'], end:'SECTOR 12 — KESSEL VALLEY'},
  sound:{tail:1.7, wet:.42, wind:.06, hum:0},
  shafts:[],
  menuCamera(t,camera){ camera.position.set(-8+Math.sin(t*.9)*6,7.5,46); camera.lookAt(6+Math.sin(t*.7)*5,3,14); },
  build
});
})();
