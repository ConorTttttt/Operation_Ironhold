/* IRONHOLD QUAY: a working harbour on a clear morning, and the one large map: 90 m each way instead of 60.
 *
 *        west                                                                   east
 *   sea | ship  | quay with its crane | container lanes        | fuel tanks          north
 *       |       |                     | customs house, yard    | gatehouse, road
 *       |       | net loft, boats     | open ground (start)    | cargo shed          south
 *
 * Five places to fight over, 25 to 40 m from each other, each with at least two ways in, and something to hide behind
 * every 8 m or so between them. The high spots (the ship's bridge deck, the customs house and the cargo shed's upper
 * floors) each have two ways up, so that nobody can sit there undisturbed.
 *
 * As on the other maps, what the game checks (walking, bullets, sight lines) is plain boxes, and what you see is built
 * around them. Nothing is dealt at random. After moving anything, work the light out again (tools/art/light).
 */
(function(){
'use strict';
const QUAY = -32.5, SEA = -1.7;                 // where the quay ends, and how high the water stands
const DECK = 2.6, BRIDGE = DECK+2.9;            // the ship's deck, and the balcony round its bridge
const UP = 3.6;                                 // upper floors of the customs house and the cargo shed
const TUBE = [.86, .94, 1], WARM = [1, .80, .55];
const SHED = {x0:12, x1:38, z0:6, z1:32, h:7}, HOUSE = {x0:-13, x1:-1, z0:-7, z1:5};
/* Lamps indoors: only in the baked light, so only on High and Ultra. [x, y, z] of each tube. */
const TUBES = [...[16.5,23].flatMap(x => [10.5,19,27.5].map(z => [x,6.3,z])), [34,6.3,13], [34,6.3,25], [34,3.25,11], [34,3.25,19], [34,3.25,27],
  [-10,3.25,-3.5], [-4,3.25,-3.5], [-9,3.25,2.5], [-10,6.75,-1], [-4,6.75,-1], [-38.8,DECK+2.55,28], [-23,3.4,37]];
const LAMPS = TUBES.map(([x,y,z]) => ({at:[x,y-.08,z], color:x<-12||y<4 ? WARM : TUBE, strength:y>6 ? 20 : 9, radius:.3}));

/* [x, y, z, quarter turns, 0 red 1 green 2 blue] */
const C = 2.85, CONTAINERS = [
  /* the lanes: every one leads somewhere, and no straight line of sight runs the whole length */
  [-12,0,-40.2,0,2],[-12,0,-33.7,2,0],[-12,C,-40.2,0,1],[-12,0,-15.6,0,1],
  [-5.5,0,-35.2,0,0],[-5.5,0,-28.35,2,2],[-5.5,C,-28.35,0,1],[-5.5,0,-16.6,0,0],
  [1.5,0,-38.6,1,1],[1.5,0,-31.4,3,0],[1.5,C,-31.4,1,2],[1.5,0,-20,1,2],[1.5,C,-20,3,0],
  [9,0,-39.7,0,2],[9,C,-39.7,2,0],[9,0,-33.3,0,1],[9,0,-15.7,2,2],
  [15.6,0,-32.6,0,0],[15.6,0,-25.75,2,2],[15.6,C,-25.75,0,1],[15.6,0,-15.4,0,1],
  /* the middle, the south and the road */
  [5.6,0,-5.4,1,0],[15.4,0,-3.6,0,2],[24.5,0,-1.4,3,1],[32.4,0,-13.4,1,0],
  [3.2,0,33.6,1,2],[9.4,0,39.6,0,0],[-6.2,0,40.2,1,1],[20.5,0,38.4,3,2],[20.5,C,38.4,1,0],[32.4,0,37,1,1],[41.6,0,26,0,0],
  /* aboard: on the hatches */
  [-40.35,DECK+1.1,-18.6,0,0],[-37.35,DECK+1.1,-18.6,2,2],[-40.35,DECK+1.1,-11.5,0,1],[-40.35,DECK+1.1+C,-18.6,0,1],[-37.35,DECK+1.1,12.4,0,0]
];

function build(kit){
  const {THREE, scene, MAT, TEX, HALF, wayThrough, noWay, worldSolid, groundMesh, ceilMesh, mapRects, extraShadows, farOff,
         addCollider, mergeGeoms, metreUVs, sRGB, plainTex, loadPicture, finishTex, cvs, relief} = kit;
  const {seededRandom} = window.IronholdMapSeed;
  const PI = Math.PI, V3 = (x,y,z) => new THREE.Vector3(x,y,z);
  const dice = seededRandom('harbour'), rand = (a,b) => a+dice()*(b-a), one = list => list[dice()*list.length|0];

  /* ---- materials ---- */
  const std = (name, color, roughness, metalness, more) => Object.assign(new THREE.MeshStandardMaterial({color:sRGB(color), roughness, metalness, ...more}), {name});
  const picture = (name, srgb) => loadPicture(plainTex(srgb===false ? '#8080ff' : '#777777', srgb), 'night/'+name);
  const M = {
    brick : std('wall',  0xe9d6c4, .93, .02, {map:picture('brick')}),
    sheet : std('metal', 0xb9c4c6, .55, .14, {map:picture('sheet')}),
    ribbed: std('container', 0xb0442f, .56, .12, {map:picture('wagon')}),
    iron  : std('metal', 0x555d63, .60, .16, {map:TEX.paint}),
    steel : std('metal', 0xa2a9ad, .48, .18, {map:TEX.paint}),
    yellow: std('metal', 0xd69a1e, .56, .08, {map:TEX.paint}),
    crane : std('metal', 0xc4512a, .52, .10, {map:TEX.paint}),
    white : std('metal', 0xdcdcd4, .55, .05, {map:TEX.paint}),
    blue  : std('metal', 0x2d5578, .50, .08, {map:TEX.paint}),
    green : std('metal', 0x3f6552, .55, .08, {map:TEX.paint}),
    hull  : std('metal', 0x27384a, .48, .10, {map:TEX.paint}),
    boot  : std('rust',  0x8a3326, .80, .05, {map:TEX.paint}),
    deck  : std('metal', 0x77533f, .80, .05, {map:TEX.paint}),
    rust  : std('rust',  0x6b4a38, .90, .06, {map:TEX.paint}),
    wood  : std('wood',  0xa48a66, .93, .02, {map:TEX.wood}),
    board : std('wood',  0x5f7f88, .85, .02, {map:TEX.wood}),
    plaster:std('plaster',0xffffff, .90, .02, {map:TEX.cast}),
    step  : std('metal', 0x5f676c, .62, .16, {map:TEX.paint}),
    card  : std('wood',  0xb08a5c, .95, .0, {map:kit.cardTex()}),
    sheetd: std('cloth', 0x5f7462, .96, .0, {map:kit.clothTex()}),
    wrap  : std('cloth', 0xa9b0ad, .80, .0, {map:kit.clothTex()}),
    tar   : std('concrete', 0x8b8e90, .88, .03, {map:TEX.cast}),
    rubber: std('rubber', 0x2d2e2f, .95, .0),
    bag   : std('cloth', 0x8c7f62, .98, .0, {map:kit.clothTex()}),
    net   : std('cloth', 0x3f6b5c, .98, .0, {map:TEX.wood}),
    glass : std('glass', 0x2b3c46, .12, .10, {transparent:true, opacity:.46, side:THREE.DoubleSide})
  };
  M.bag.userData.matter = 'sand';
  M.plaster.color.multiplyScalar(2.6);
  for (const k of ['iron','steel','crane','hull','deck','boot','rust']) M[k].userData.matter = 'thick-metal';   // beams, machines and the ship: see multiplayer/materials.js
  for (const [m, n] of [[M.brick,'brick'],[M.sheet,'sheet'],[M.ribbed,'wagon']]) relief.push([m, picture(n+'_n', false)]);
  const ribbed2 = M.ribbed2 = M.ribbed.clone(); ribbed2.name = 'container'; ribbed2.color = sRGB(0x4f7a8f); relief.push([ribbed2, relief.find(r => r[0]===M.ribbed)[1]]);
  const glow = (r,g,b) => new THREE.MeshBasicMaterial({color:new THREE.Color(r,g,b), toneMapped:false, userData:{glows:true}});
  const lit = {tube:glow(3.2,3.6,3.9), sky:glow(1.05,1.25,1.45)};
  const TILE = new Map([[M.brick,1.9],[M.sheet,2.7],[M.ribbed,2.2],[ribbed2,2.2],[M.wood,1.6],[M.board,1.6],[MAT.concrete,2.4],[M.tar,2.4],[M.plaster,2.4]]);

  /* ---- building with them, as in night.js ---- */
  const looks = new Map(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), AREA = HALF*2/3;
  function look(g, mat, x, y, z, rx=0, ry=0, rz=0, cast=true){
    g.applyMatrix4(new THREE.Matrix4().compose(V3(x,y,z), _q.setFromEuler(_e.set(rx,ry,rz,'YXZ')), V3(1,1,1)));
    /* nine areas, so that what is behind you isn't drawn */
    const area = v => Math.max(0, Math.min(2, Math.floor((v+HALF)/AREA))), key = [mat.uuid, cast, area(x), area(z)].join();
    if (!looks.has(key)) looks.set(key, {mat, cast, list:[]});
    g.computeBoundingBox(); const s = g.boundingBox.getSize(V3()).toArray().sort((a,b) => a-b);
    g.userData.large = s[1]*s[2] > 2.2;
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
    if (!bars) return wayThrough(along, at, [f,e,lo,hi], t-.1, {sill:![0,DECK,UP,BRIDGE].includes(lo)});
    const b = (w,h,d,u,y) => along==='z' ? bit(d,h,w, at,y,u, mat) : bit(w,h,d, u,y,at, mat);
    b(.10,hi-lo,t,f+.03,lo); b(.10,hi-lo,t,e-.03,lo); b(e-f+.2,.12,t,(f+e)/2,hi-.03); if (lo>.3) b(e-f+.3,.10,t+.14,(f+e)/2,lo-.08);
    for (let i=1;i<=bars;i++) b(.05,hi-lo,.06,f+(e-f)*i/(bars+1),lo);
    if (mat!==M.iron || bars===5) kit.breaks.panes.push({along, at, hole:[f,e,lo,hi], cols:(bars+1)>>1});      // not the ship's rail ports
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
  /** A wall nobody sees, where the map ends at open water. */
  const none = new THREE.MeshBasicMaterial({visible:false});
  const end = (w,d, x,z, y=0) => hull(w,14,d, x,y,z, none, {ground:false});
  const signs = [];
  const sign = (lines, w, h, x, y, z, ry, {color='rgba(232,230,220,.92)', back=null, wear=60}={}) => signs.push({lines,w,h,x,y,z,ry,color,back,wear});
  /** A round thing stops feet as a few slabs, and bullets as what it is. */
  function drumShape(x, y, z, r, h, mat, slabs=7){
    for (let i=0;i<slabs;i++){ const u = -r+(i+.5)*2*r/slabs; addCollider(x+u,y,z,2*r/slabs,h,2*Math.sqrt(r*r-u*u)); mapRects.push({x:x+u,z,w:2*r/slabs+.05,d:2*Math.sqrt(r*r-u*u),c:CARS}); }
    unseen(new THREE.CylinderGeometry(r,r,h,20), mat, x,y+h/2,z);
  }

  /* =========================================================================
     Ground: old concrete by the water, tarmac further in, and the sea
     ========================================================================= */
  {
    const X0 = QUAY, X1 = 66, Z = 66, SPAN = 96, S = 2048, k = S/SPAN, at = m => (m+SPAN/2)*k;
    const [c,p] = cvs(S), Y = 'rgba(222,172,40,.88)', W = 'rgba(224,224,216,.80)';
    const line = (x0,z0,x1,z1,w=.14,col=W) => { p.strokeStyle = col; p.lineWidth = w*k; p.beginPath(); p.moveTo(at(x0),at(z0)); p.lineTo(at(x1),at(z1)); p.stroke(); };
    const words = (t,x,z,size,turn=0,col=W) => { p.save(); p.translate(at(x),at(z)); p.rotate(turn); p.fillStyle = col; p.font = `bold ${size*k}px "Arial Narrow", Arial, sans-serif`; p.textAlign = 'center'; p.textBaseline = 'middle'; p.fillText(t,0,0); p.restore(); };
    const hatch = (x0,z0,x1,z1,col=Y) => { p.save(); p.beginPath(); p.rect(at(x0),at(z0),(x1-x0)*k,(z1-z0)*k); p.clip(); for (let i=x0-(z1-z0)-1;i<x1+1;i+=.9) line(i,z1,i+z1-z0,z0,.26,col); p.restore(); };
    line(-31.6,-45,-31.6,45,.22,Y); line(-18.2,-45,-18.2,45,.14,Y);
    for (const [x0,z0,x1,z1] of [[-29,-34,-22,-26],[-29,-24,-22,-16],[-29,9,-22,16]]){ line(x0,z0,x1,z0); line(x0,z1,x1,z1); line(x0,z0,x0,z1); line(x1,z0,x1,z1); }
    hatch(-30,-13,-26,-9); hatch(-26.4,-25,-24.6,-22.2); hatch(-26.4,-4.4,-24.6,-1.6); hatch(-26.4,18.1,-24.6,20.9); hatch(9.3,10,11.7,15); hatch(9.3,23,11.7,28); hatch(38.4,16,40.2,21);
    words('BERTH 2',-25.5,-30,1.7); words('BERTH 1',-25.5,12.5,1.7); words('KEEP CLEAR',-20,-3,1.0,PI/2,Y); words('CUSTOMS',-7,8.6,1.3); words('SHED 4',10,19,1.5,PI/2); words('NO SMOKING',20,-17.4,1.1,0,Y);
    for (const [t,x] of [['A',-8.8],['B',-2.9],['C',6.1],['D',12.3]]) for (const z of [-13,-42.6]) words(t,x,z,1.8);
    for (let z=-16;z<43;z+=4) line(40.6,z,40.6,z+2,.14);                                    // the road
    for (let x=12;x<40;x+=4) line(x,-9.2,x+2,-9.2,.14); line(33,4.6,38.6,4.6,.4);
    for (let i=0;i<6;i++) line(-4+i*3,26.5,-4+i*3,31,.12);
    p.globalCompositeOperation = 'destination-out';
    for (let i=0;i<900;i++){ const x=rand(0,S), z=rand(0,S), r=rand(4,40), g=p.createRadialGradient(x,z,0,x,z,r); g.addColorStop(0,`rgba(0,0,0,${rand(.15,.8)})`); g.addColorStop(1,'rgba(0,0,0,0)'); p.fillStyle=g; p.fillRect(x-r,z-r,2*r,2*r); }
    const paint = finishTex(c,null,true); paint.wrapS = paint.wrapT = THREE.ClampToEdgeWrapping;
    /* red: tarmac. green: oil and tyres. */
    const ZS = 512, [zc,q] = cvs(ZS), zk = ZS/SPAN, zt = m => (m+SPAN/2)*zk;
    q.fillStyle = '#000'; q.fillRect(0,0,ZS,ZS); q.fillStyle = '#f00'; q.fillRect(zt(-17.8),0,ZS,ZS);
    q.fillStyle = '#000'; for (const [x0,z0,x1,z1] of [[SHED.x0-2.6,SHED.z0-.5,SHED.x1+.5,SHED.z1+.5],[HOUSE.x0-1.4,HOUSE.z0-1.4,HOUSE.x1+1.4,HOUSE.z1+1.4],[21,-42.6,44,-18.6],[-17.8,31,-8,45]]) q.fillRect(zt(x0),zt(z0),(x1-x0)*zk,(z1-z0)*zk);
    q.globalCompositeOperation = 'lighter';
    for (let i=0;i<260;i++){ const x=rand(0,ZS), z=rand(0,ZS), r=rand(3,22), g=q.createRadialGradient(x,z,0,x,z,r); g.addColorStop(0,`rgba(0,255,0,${rand(.08,.34)})`); g.addColorStop(1,'rgba(0,255,0,0)'); q.fillStyle=g; q.fillRect(x-r,z-r,2*r,2*r); }
    for (const track of [[[41.6,45],[41.6,-6],[34,-9],[14,-9.2],[-15,-11]],[[39,-4],[39,45]],[[-20,-44],[-20,44]],[[-23,44],[-22.4,-44]],[[10.5,12.5],[0,14],[-15,13],[-22,10]],[[10.5,25.5],[2,24],[-15,24]],[[12.3,-44],[12.3,-10]],[[-9,-44],[-8.8,-10]]])
      for (const off of [-.8,.8]){ q.strokeStyle = `rgba(0,255,0,${rand(.12,.24)})`; q.lineWidth = .3*zk; q.beginPath(); track.forEach(([x,z],i) => i ? q.lineTo(zt(x+off),zt(z+off)) : q.moveTo(zt(x+off),zt(z+off))); q.stroke(); }
    const zones = finishTex(zc,null,false); zones.wrapS = zones.wrapT = THREE.ClampToEdgeWrapping;
    const tarmac = picture('asphalt'), ground = std('concrete', 0xffffff, .93, .0, {map:TEX.concrete});
    ground.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, {tPaint:{value:paint}, tZones:{value:zones}, tTar:{value:tarmac}});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFlat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = position.xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFlat; uniform sampler2D tPaint, tZones, tTar; vec3 zone;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 spot = vec2(vFlat.x, -vFlat.y)/${SPAN.toFixed(1)}+0.5;
          zone = texture2D(tZones, spot).rgb; vec4 mark = texture2D(tPaint, spot);
          vec3 tar = pow(texture2D(tTar, vFlat/3.0).rgb, vec3(2.2))*0.5 + pow(texture2D(tTar, vFlat.yx/11.3).rgb, vec3(2.2))*0.5;
          diffuseColor.rgb = mix(diffuseColor.rgb*vec3(1.04,1.01,0.95), tar*1.25, smoothstep(0.35, 0.65, zone.r));
          diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb*mark.rgb*0.8, mark.a) * (1.0-0.62*zone.g);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor -= 0.35*zone.g;');
    };
    ground.customProgramCacheKey = () => 'harbour-ground';
    const g = new THREE.PlaneGeometry(X1-X0,Z*2); g.rotateX(-PI/2); g.translate((X0+X1)/2,0,0);
    const uv = g.attributes.uv, v = g.attributes.position; for (let i=0;i<v.count;i++) uv.setXY(i, v.getX(i)/76+.5, v.getZ(i)/76+.5);
    const m = new THREE.Mesh(g, ground); m.receiveShadow = true; scene.add(m); worldSolid.push(m); groundMesh.push(m);
    /* land as far as one can see, and the water */
    const land = new THREE.Mesh(new THREE.PlaneGeometry(230,520), new THREE.MeshBasicMaterial({color:sRGB(0x67696a)})); land.rotation.x = -PI/2; land.position.set(QUAY+.1+115,-.08,0); land.material.name = 'far_ground'; scene.add(land);

    /* ripples are two copies of one picture sliding over each other */
    const N = 256, waves = new Uint8Array(N*N*4), high = (x,y) => { let h = 0; for (const [a,b,s,f] of [[3,1,1,0],[1,4,.9,2],[5,-3,.6,4],[-4,6,.5,1],[9,5,.34,3],[-7,11,.3,5],[14,-9,.2,2],[17,13,.16,1]]) h += s*Math.sin((a*x+b*y)/N*2*PI+f+.9*Math.sin((b*x-a*y)/N*2*PI)); return h; };
    for (let j=0;j<N;j++) for (let i=0;i<N;i++){ const at = (j*N+i)*4; waves[at] = 128+(high(i+1,j)-high(i-1,j))*150; waves[at+1] = 128+(high(i,j+1)-high(i,j-1))*150; waves[at+2] = 255; waves[at+3] = 255; }
    const ripple = new THREE.DataTexture(waves,N,N,THREE.RGBAFormat); ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping; ripple.magFilter = THREE.LinearFilter; ripple.minFilter = THREE.LinearMipmapLinearFilter; ripple.generateMipmaps = true; ripple.anisotropy = 4; ripple.needsUpdate = true;
    const sea = std('floor', 0x1f3c46, .32, .0), time = {value:0};
    sea.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, {tRipple:{value:ripple}, uTime:time});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFlat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = position.xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFlat; uniform sampler2D tRipple; uniform float uTime;')
        .replace('#include <normal_fragment_maps>', `
          vec2 stir = texture2D(tRipple, vFlat/9.0+uTime*vec2(0.020,0.013)).xy + texture2D(tRipple, vFlat.yx/23.0-uTime*vec2(0.009,0.014)).xy - 1.0;
          float calm = 1.0/(1.0+0.02*length(vViewPosition));
          normal = normalize((viewMatrix*vec4(stir.x*0.55*calm, 1.0, stir.y*0.55*calm, 0.0)).xyz);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float skim = pow(1.0-clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
          totalEmissiveRadiance += mix(vec3(0.20,0.34,0.50), vec3(0.50,0.60,0.68), skim)*(0.05+0.75*skim);
          diffuseColor.rgb *= 1.0-skim;`);
    };
    sea.customProgramCacheKey = () => 'harbour-sea';
    const wg = new THREE.PlaneGeometry(300,560); wg.rotateX(-PI/2); wg.translate(QUAY-149.5,SEA,0);
    const wm = new THREE.Mesh(wg, sea); wm.receiveShadow = true; wm.onBeforeRender = () => { time.value = performance.now()/1000%3600; }; scene.add(wm);
    unseen(wg.clone(), sea, 0,0,0, {ground:false});
  }
  /* the quay's edge: a stone lip, its wall, tyres to lie against, bollards, and rails for the crane */
  bit(.9,.16,90, QUAY+.45,0,0, MAT.concrete); hull(.9,.16,90, QUAY+.45,0,0, MAT.concrete, {collide:false});
  for (const s of [-1,1]) bit(2,2.2,23, QUAY+1,-2.2,s*56.4, MAT.concrete); bit(2,2.2,90, QUAY+1,-2.2,0, MAT.concrete);
  for (let z=-30;z<=33;z+=7){ const g = new THREE.TorusGeometry(.42,.17,8,18); look(g, M.rubber, QUAY-.16,-.35,z, 0,PI/2,0); }
  const bollard = (x,z) => { rod(.17,.5, x,.25,z, M.iron,'y',14,.14); rod(.26,.14, x,.54,z, M.iron,'y',16); addCollider(x,0,z,.44,.6,.44); hull(.4,.6,.4, x,0,z, M.iron, {collide:false}); extraShadows.push({x,z,hw:.2,hd:.2,s:.6}); };
  for (const z of [-40,-28.5,-13,7.2,23.5,37.5]) bollard(-31.8,z);
  for (const [a,b] of [[[-31.8,.5,-40],[-37.6,3.2,-33.5]],[[-31.8,.5,-28.5],[-34.2,3.1,-31]],[[-31.8,.5,37.5],[-35.5,3.5,35.3]]]){ const mid = a.map((v,i) => (v+b[i])/2-(i===1?.35:0)); bar(.035,a,mid,M.wood,5); bar(.035,mid,b,M.wood,5); }
  for (const x of [-30.5,-20.5]) for (const s of [-.16,.16]) { bit(.09,.05,75, x+s,-.01,-7.5, M.rust, 0,0,0, false); bit(.5,.7,.3, x,0,29.9, M.yellow); }
  for (const x of [-30.5,-20.5]) hull(.5,.7,.3, x,0,29.9, M.yellow, {map:LOW});
  /* open water beyond the ship's ends: a railing, and a wall nobody sees over it */
  for (const [a,b] of [[-45,-35],[36.2,45]]){ railing('z',QUAY+1.0,a,b,0,M.white); end(.4,b-a+.1, QUAY+.5,(a+b)/2); }

  /* =========================================================================
     The ship, bows to the north
     ========================================================================= */
  {
    const X0=-44.6, X1=QUAY-.35, CX=(X0+X1)/2, B=(X1-X0)/2, STERN=36, BOW=-40, SH=-25;          // sides, and where the bow begins to narrow
    /* an outline of the hull, a little smaller for the waterline */
    const outline = (k, tip) => { const s = new THREE.Shape(), pts = [[-B*k,STERN-.2],[B*k,STERN-.2]]; for (let i=0;i<=12;i++){ const t=i/12; pts.push([B*k*Math.cos(t*PI/2)**.72, SH+(tip-SH)*t]); } for (let i=11;i>=0;i--){ const t=i/12; pts.push([-B*k*Math.cos(t*PI/2)**.72, SH+(tip-SH)*t]); }
      pts.forEach(([x,z],i) => i ? s.lineTo(x,-z) : s.moveTo(x,-z)); return s; };
    const slab = (shape, y0, y1, mat) => { const g = new THREE.ExtrudeGeometry(shape,{depth:y1-y0,bevelEnabled:false}), uv = g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2.5,uv.getY(i)/2.5); look(g, mat, CX,y0,0, -PI/2,0,0); };
    slab(outline(.97,BOW+1.2), SEA-.6, SEA+.5, M.boot); slab(outline(1,BOW), SEA+.5, DECK-.1, M.hull); slab(outline(.985,BOW+.2), DECK-.1, DECK, M.deck);
    hull(X1-X0,DECK+1,STERN-SH, CX,-1,(STERN+SH)/2, M.deck, {collide:false}); addCollider(CX,0,(STERN+SH)/2,QUAY-X0+.02,DECK-.35,STERN-SH); addCollider((QUAY+X0)/2,0,-30.5,QUAY-X0,DECK,11); plan(X0,SH,X1,STERN,RAISED);
    unseen(new THREE.BoxGeometry(8,DECK+2.4,10), M.hull, CX,DECK/2+.6,-30.5, {ground:false}); plan(CX-4,-35.5,CX+4,SH,RAISED);
    /* bulwarks: solid to the chest, open where the gangways land */
    const side = (x,a,b) => { bit(.10,1.05,b-a, x,DECK,(a+b)/2, M.hull); bit(.22,.07,b-a, x,DECK+1.05,(a+b)/2, M.white); hull(.16,1.1,b-a, x,DECK,(a+b)/2, M.hull, {ground:false}); for (let z=a+.6;z<b;z+=2.2) bit(.3,.9,.07, x-Math.sign(x-CX)*.17,DECK,z, M.hull); };
    side(X0+.1,SH,STERN); side(X1-.08,SH,-24.55); side(X1-.08,-22.65,-3.95); side(X1-.08,-2.05,18.55); side(X1-.08,20.45,STERN);
    end(.3,62, X0-.05,5.5, DECK); end(12,.3, CX,STERN+.1, DECK);
    bit(X1-X0,1.05,.10, CX,DECK,STERN-.24, M.hull); bit(X1-X0,.07,.22, CX,DECK+1.05,STERN-.25, M.white);
    /* forecastle: a raised deck nobody gets up to, with a windlass and a mast */
    slab((() => { const s = outline(1,BOW); return new THREE.Shape(s.getPoints().filter(p => -p.y<=SH+.01).concat([new THREE.Vector2(-B,-SH),new THREE.Vector2(B,-SH)].slice(0,0))); })(), DECK-.05, DECK+2.0, M.hull);
    wall(X1-X0,2.1,.2, CX,DECK,SH, M.white, {ground:false}); end(X1-X0+1,.3, CX,SH-.2, DECK+2);
    for (const s of [-1,1]) rod(.5,.9, CX+s*1.6,DECK+2.5,-29.5, M.green,'x',16); bit(4.4,.5,.9, CX,DECK+2,-29.5, M.iron); rod(.16,7, CX,DECK+5.5,-32.5, M.white,'y',12,.10); bit(2.2,.1,.1, CX,DECK+7.6,-32.5, M.white);
    sign(['IRONHOLD STAR'], 6.2,.9, X1+.04,1.5,-19.5, PI/2, {wear:40}); sign(['IRONHOLD STAR','PORT OF KINGSREACH'], 5.5,1.2, CX,1.4,STERN-.15, 0, {wear:40});

    /* two cargo hatches, high enough to crouch behind. One can climb on them. */
    for (const [z0,z1] of [[-22.6,-7.2],[1.2,16.4]]){
      const l=z1-z0, z=(z0+z1)/2, w=7; wall(w,1.1,l, CX,DECK,z, M.steel, {map:CARS}); bit(w+.14,.08,l+.14, CX,DECK+1.03,z, M.white);
      for (let k=z0+.5;k<z1;k+=1.5) for (const s of [-1,1]) bit(.08,.95,.12, CX+s*(w/2+.04),DECK,k, M.steel); for (let k=z0+3.8;k<z1-1;k+=3.8) bit(w,.05,.12, CX,DECK+1.1,k, M.iron);
    }
    /* a deck crane between them, as a landmark and for cover */
    rod(.75,6.2, CX,DECK+3.1,-3, M.white,'y',20,.62); drumShape(CX,DECK,-3,.75,6.2,M.white,3); bit(1.9,1.5,2.3, CX,DECK+6,-3, M.yellow); bar(.17,[CX,DECK+7,-4],[CX+1.5,DECK+11.5,-17],M.yellow,8); bar(.03,[CX,DECK+8.2,-2.4],[CX+1.5,DECK+11.5,-17],M.iron,4); bar(.025,[CX+1.5,DECK+11.5,-17],[CX+1.5,DECK+8.6,-17],M.iron,4);

    /* accommodation: a room to fight through, a balcony above it, and the bridge on top */
    const hx0=-42.7, hx1=-35.2, hz0=23.2, hz1=32.6, hcx=(hx0+hx1)/2, hcz=(hz0+hz1)/2, T=.16;
    const doorsX=[[hcx-.9,hcx+.9,DECK,DECK+2.2]], ports=[[25,26.2,DECK+1.1,DECK+2],[29.4,30.6,DECK+1.1,DECK+2]];
    cut('x',hz0,hx0,hx1,DECK,BRIDGE-.2,T,M.white); cut('x',hz1,hx0,hx1,DECK,BRIDGE-.2,T,M.white); cut('z',hx0,hz0,hz1,DECK,BRIDGE-.2,T,M.white,ports);
    cut('z',hx1,hz0,hz1,DECK,BRIDGE-.2,T,M.white,[ports[0],[27.2,28.7,DECK,DECK+2.2],ports[1]]); plan(hx0,hz0,hx1,hz1,WALLS);
    
    /* a shut steel door at each end: the stairs stand right outside, so nobody could use them */
    for (const z of [hz0,hz1]){ const [f,e,lo,hi]=doorsX[0], m=(f+e)/2; bit(e-f,hi-lo,.24, m,lo,z, M.iron); bit(e-f-.2,hi-lo-.14,.27, m,lo+.04,z, M.hull); for (const s of [-1,1]) look(new THREE.TorusGeometry(.16,.022,6,18), M.steel, m,lo+1.5,z+s*.17); noWay('x',z,[f+.1,e-.1,lo,hi],.3,[.85]); }
    trim('z',hx1,[27.2,28.7,DECK,DECK+2.2],M.iron,{t:.26}); for (const x of [hx0,hx1]) for (const p of ports) trim('z',x,p,M.iron,{t:.22,bars:4});   // too small to get through
    wall(.14,BRIDGE-DECK-.2,3.6, hcx+.6,DECK,hcz+.4, M.plaster, {ground:false}); wall(1.7,.85,.7, hx0+1,DECK,hcz-2, M.board); wall(1.5,.8,.8, hx1-1,DECK,hz1-1.1, M.wood);
    floor(X1-X0-.5,.2,hz1-hz0+1.0, CX,BRIDGE-.2,hcz, M.deck, M.white); bit(X1-X0-.5,.02,hz1-hz0+1, CX,BRIDGE,hcz, M.deck);
    /* ways up, in front and behind, across the ship */
    climb('x',-35.0,-40.2,21.25,22.6,DECK,BRIDGE,M.step,{foot:DECK,rails:[-1,1]}); floor(2.2,.2,1.5, -41.3,BRIDGE-.2,21.95, M.step); railing('x',21.2,-42.4,-40.2,BRIDGE); railing('z',-42.35,21.2,22.7,BRIDGE);
    climb('x',-42.4,-37.2,33.25,34.6,DECK,BRIDGE,M.step,{foot:DECK,rails:[1]}); floor(2.2,.2,1.5, -36.1,BRIDGE-.2,33.85, M.step); railing('x',34.6,-37.2,-35.0,BRIDGE); railing('z',-35.05,33.1,34.6,BRIDGE);
    const bx0=X0+.3, bx1=X1-.3; railing('z',bx0,hz0-.5,hz1+.5,BRIDGE,M.white); railing('z',bx1,hz0-.5,hz1+.5,BRIDGE,M.white);
    railing('x',hz0-.5,bx0,-42.4,BRIDGE,M.white); railing('x',hz0-.5,-40.15,bx1,BRIDGE,M.white); railing('x',hz1+.5,bx0,-37.25,BRIDGE,M.white); railing('x',hz1+.5,-35,bx1,BRIDGE,M.white);
    /* the wheelhouse is open at both ends, with windows all along its front */
    const wx0=-42.2, wx1=-35.8, wz0=24.9, wz1=31, top=BRIDGE+2.9, glass=[[wx0+.3,wx1-.3,BRIDGE+1.05,BRIDGE+2.1]], way=[[27,28.8,BRIDGE,BRIDGE+2.2]];
    cut('x',wz0,wx0,wx1,BRIDGE,top,T,M.white,glass); trim('x',wz0,glass[0],M.iron,{t:.22,bars:5}); cut('x',wz1,wx0,wx1,BRIDGE,top,T,M.white); cut('z',wx0,wz0,wz1,BRIDGE,top,T,M.white,way); cut('z',wx1,wz0,wz1,BRIDGE,top,T,M.white,way); for (const x of [wx0,wx1]) trim('z',x,way[0],M.iron,{t:.26});
    wall(3.6,.9,.6, hcx,BRIDGE,wz0+.8, M.board); wall(7.4,.18,7, hcx,top,(wz0+wz1)/2, M.white, {collide:false, ground:false, ceiling:true});
    rod(1.05,3.4, hcx,top+1.7,wz1-.9, M.crane,'y',22,.95); rod(1.07,.7, hcx,top+2.6,wz1-.9, M.hull,'y',22,1.05); rod(.07,3.6, hcx,top+1.8,wz0+1, M.white,'y',8); bit(1.8,.12,.16, hcx,top+2.6,wz0+1, M.white);
    for (const s of [-1,1]){ rod(.35,2.2, hcx+s*5.05,BRIDGE+.75,hz1-1.6, M.crane,'z',14); hull(.6,1.1,2.3, hcx+s*5.05,BRIDGE,hz1-1.6, M.crane); }
    /* gangways */
    for (const z of [-23.6,-3,19.5]) climb('x',-26.6,X1,z-.85,z+.85,0,DECK,M.step,{rails:[-1,1],kind:'ramp',railMat:M.white});
  }

  /* =========================================================================
     The quay crane. Its legs are cover; nobody gets up it.
     ========================================================================= */
  {
    const XA=-30.5, XB=-20.5, ZA=-12, ZB=6, TOP=15.5;
    for (const x of [XA,XB]){
      for (const z of [ZA,ZB]){
        bit(.95,TOP-1.3,.95, x,1.3,z, M.crane); bit(1.1,.9,3.4, x,.55,z, M.yellow); for (const k of [-1.1,-.4,.4,1.1]) rod(.30,.24, x,.30,z+k, M.iron,'x',14);
        for (const k of [-1.25,-.55,.55,1.25]) bit(1.12,.92,.22, x,.54,z+k, M.iron);
        hull(1.1,1.5,3.4, x,0,z, M.yellow, {map:CARS}); hull(.95,TOP-1.5,.95, x,1.5,z, M.crane, {ground:false}); extraShadows.push({x,z,hw:.5,hd:1.6,s:.6});
      }
      bit(.8,1,ZB-ZA-.9, x,5.2,(ZA+ZB)/2, M.crane); hull(.8,1,ZB-ZA-.9, x,5.2,(ZA+ZB)/2, M.crane, {collide:false, ground:false}); bit(.7,.8,ZB-ZA-.9, x,TOP-.8,(ZA+ZB)/2, M.crane);
      bar(.20,[x,6.2,ZA+.4],[x,TOP-.8,ZB-.4],M.crane,8);
    }
    for (const z of [ZA,ZB]){ bit(XB-XA,.9,.7, (XA+XB)/2,TOP-.85,z, M.crane); bar(.2,[XA,7,z],[XB,TOP-.9,z],M.crane,8); }
    /* the boom reaches out over the ship and a little way back */
    const cz=(ZA+ZB)/2; for (const s of [-1.7,1.7]) bit(44,1.3,.55, -33,TOP,cz+s, M.crane); for (let x=-54;x<-11;x+=3.4) bit(.25,.25,3.4, x,TOP+.5,cz, M.iron);
    for (const s of [-1.7,1.7]){ bar(.24,[XA,TOP,cz+s*4.4],[XA+2,TOP+9,cz+s*.4],M.crane,8); bar(.09,[XA+2,TOP+9,cz],[-52,TOP+1.3,cz+s],M.iron,6); bar(.09,[XA+2,TOP+9,cz],[-12.5,TOP+1.3,cz+s],M.iron,6); }
    bit(6,2.8,3.6, -15.5,TOP+1.3,cz, M.white); bit(2.2,2,2, -34,TOP-2.3,cz+2.9, M.white); bit(2.26,.8,2.06, -34,TOP-1.7,cz+2.9, M.glass);
    sign(['IRONHOLD QUAY'], 11,1.15, -38,TOP+.65,cz+2.0, 0, {wear:20}); sign(['IRONHOLD QUAY'], 11,1.15, -38,TOP+.65,cz-2.0, PI, {wear:20});
    /* a box on its way ashore */
    for (const sx of [-1,1]) for (const sz of [-1,1]) bar(.03,[-25.5+sx,TOP,cz+sz*.9],[-25.5+sx*.9,10.4,cz+sz*2.2],M.iron,4); bit(2.4,.3,5.6, -25.5,10.1,cz, M.yellow); bit(2.66,2.8,6.2, -25.5,7.2,cz, ribbed2); hull(2.66,2.8,6.2, -25.5,7.2,cz, ribbed2, {collide:false});
  }

  /* ---- what stands about ---- */
  const CRATE=1.25, TINTS=[0xd8c39c,0xc2a679,0xa98d64], crates=[], drums=[], DRUM=[0xb8402c,0x3d6a8c,0x7d8288,0x8a6a3c];
  const crate = (x,y,z,turn=0) => { crates.push({x,y:y+CRATE/2,z,rotY:turn,color:TINTS[crates.length%3]}); const w=CRATE*(1+.25*Math.abs(Math.sin(2*turn))); addCollider(x,y,z,w,CRATE,w); if (y<.1) mapRects.push({x,z,w:CRATE,d:CRATE,c:'#4a4238'}); };
  const drum = (x,y,z,c=0) => { drums.push({x,y:y+.475,z,rotY:x*7+z,color:DRUM[c]}); addCollider(x,y,z,.76,.95,.76); if (y<.1) mapRects.push({x,z,w:.72,d:.72,c:'#4a4a48'}); };
  const heap = (x,y,z,turn=0) => { const c=Math.cos(turn), s=Math.sin(turn); crate(x-.68*c,y,z+.68*s,turn+.05); crate(x+.68*c,y,z-.68*s,turn-.04); crate(x,y+CRATE,z,turn+.14); };
  function barrier(x, z, turn){                  // 2.5 m of concrete, along z at turn 0
    const sh = new THREE.Shape([[-.30,0],[.30,0],[.30,.12],[.13,.38],[.09,.95],[-.09,.95],[-.13,.38],[-.30,.12]].map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(sh,{depth:2.5,bevelEnabled:false}); g.translate(0,0,-1.25); { const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2.4,uv.getY(i)/2.4); }
    look(g, MAT.concrete, x,0,z, 0,turn*PI/2,0); hull(turn?2.5:.5,.95,turn?.5:2.5, x,0,z, MAT.concrete, {map:'#4e555c'}); extraShadows.push({x,z,hw:turn?1.25:.3,hd:turn?.3:1.25,s:.6});
  }
  /** 2.5 m of sandbags, along z at turn 0. */
  function bags(x, z, turn){
    for (let r=0;r<5;r++) for (let i=0;i<5;i++){
      const u=(i-2)*.49+(r%2?.06:-.06), k=Math.sin(x*7+i*12.9+r*78.2)*.07, g=new THREE.SphereGeometry(1,10,8), p=g.attributes.position, full=v=>Math.sign(v)*Math.abs(v)**.55;   // a stuffed sack, not an egg
      for (let n=0;n<p.count;n++) p.setXYZ(n, full(p.getX(n))*.255, full(p.getY(n))*.112, full(p.getZ(n))*.22); g.computeVertexNormals();
      look(g, M.bag, x+(turn?u:k*.3),r*.19+.108,z+(turn?k*.3:u), 0,(turn?0:PI/2)+k,0); }
    hull(turn?2.5:.5,.98,turn?.5:2.5, x,0,z, M.bag, {map:LOW}); extraShadows.push({x,z,hw:turn?1.25:.3,hd:turn?.3:1.25,s:.6});
  }
  function pallet(x, y, z, h, mat=M.wood){      // goods on a pallet
    mat = {[M.net.uuid]:M.sheetd, [M.board.uuid]:M.card, [M.white.uuid]:M.wrap, [M.wood.uuid]:M.card}[mat.uuid];
    for (let i=-1;i<2;i++) bit(1.2,.09,.1, x,y,z+i*.5, M.wood); bit(1.2,.04,1.15, x,y+.09,z, M.wood); bit(1.1,h-.13,1.05, x,y+.13,z, mat); bit(1.14,.05,1.09, x,y+h*.6,z, M.iron);
    hull(1.2,h,1.15, x,y,z, M.wood, {map:y<.1?LOW:undefined}); if (y<.1) extraShadows.push({x,z,hw:.6,hd:.6,s:.5});
  }
  /** A container with both ends open, to walk or shoot through. along: 'x' or 'z'. */
  function tunnel(along, x, z, mat){
    const L=6.2, W=2.6, H=2.75, P=(u,s) => along==='x' ? [x+u,z+s] : [x+s,z+u], B=(l,h,w,u,y,s,m,o) => { const [px,pz]=P(u,s); return along==='x' ? wall(l,h,w,px,y,pz,m,o) : wall(w,h,l,px,y,pz,m,o); };
    for (const s of [-1,1]) B(L,H,.12,0,0,s*(W/2-.06),mat,{ground:false,map:CARS}); B(L,.12,W,0,H,0,mat,{ground:true,ceiling:true}); B(L,.05,W-.2,0,0,0,M.wood,{collide:false});
    for (const e of [-1,1]){ for (const s of [-1,1]){ const [px,pz]=P(e*(L/2),s*(W/2-.05)); bit(.16,H,.16, px,0,pz, M.iron); } const [px,pz]=P(e*(L/2),0); along==='x' ? bit(.16,.16,W, px,H-.1,pz, M.iron) : bit(W,.16,.16, px,H-.1,pz, M.iron);
      wayThrough(along==='x'?'z':'x', along==='x'?px:pz, [(along==='x'?z:x)-W/2+.12,(along==='x'?z:x)+W/2-.12,.05,H], .14);
      for (const s of [-1,1]){ const [qx,qz]=P(e*(L/2+.62),s*(W/2+.02)); along==='x' ? bit(1.2,H-.1,.07, qx,.05,qz, mat) : bit(.07,H-.1,1.2, qx,.05,qz, mat); along==='x' ? hull(1.2,H-.1,.1, qx,0,qz, mat, {ground:false}) : hull(.1,H-.1,1.2, qx,0,qz, mat, {ground:false}); } }
  }
  tunnel('z',-12,-24.7,M.ribbed); tunnel('x',1.5,-25.7,ribbed2); tunnel('z',9,-24.3,M.ribbed);

  /* =========================================================================
     Customs house: brick, two floors, in the middle of everything
     ========================================================================= */
  {
    const {x0,x1,z0,z1}=HOUSE, T=.36, cx=(x0+x1)/2, cz=(z0+z1)/2, top=UP+3.5;
    const N0=[[-5.5,-3.9,0,2.5],[-3.1,-1.9,1,2.3]], N1=[[-11.2,-9.2,UP+1,UP+2.4],[-8,-6,UP+1,UP+2.4],[-4.8,-2.8,UP+1,UP+2.4]];
    const S0=[[-11.6,-9.6,1,2.3],[-7.9,-6.1,0,2.6],[-4.4,-2.4,1,2.3]], S1=N1, W0=[[-4.6,-3,0,2.5],[.4,2.4,1,2.3]], W1=[[-5,-3,UP+1,UP+2.4],[.6,2.6,UP+1,UP+2.4]], E0=[[-5,-3,1,2.3],[1.4,3,0,2.5]], E1=[[-5,-3,UP+1,UP+2.4],[2.2,3.7,UP,UP+2.4]];
    for (const [along,at,a,b,lo,hi] of [['x',z0,x0,x1,N0,N1],['x',z1,x0,x1,S0,S1],['z',x0,z0,z1,W0,W1],['z',x1,z0,z1,E0,E1]]){
      const g = along==='x' ? T/2 : -T/2; cut(along,at,a-g,b+g,0,UP-.15,T,M.brick,lo); cut(along,at,a-g,b+g,UP-.15,top,T,M.brick,hi);
      for (const h of [...lo,...hi]) trim(along,at,h,M.white,{t:T+.1, bars:at===z0 && h===N1[0] ? 4 : 0});      // that one is above the foot of the stairs, out of reach
    }
    for (const [w,d,x,z] of [[x1-x0+.6,.5,cx,z0],[x1-x0+.6,.5,cx,z1],[.5,z1-z0,x0,cz],[.5,z1-z0,x1,cz]]){ bit(w,.22,d, x,UP-.25,z, M.plaster); bit(w+.1,.30,d+.1, x,top-.1,z, M.plaster); bit(w,.35,d-.08, x,0,z, MAT.concrete); }
    bit(x1-x0,.03,z1-z0, cx,.0,cz, M.wood, 0,0,0, false);
    /* upper floor, open over the stairs */
    const hx0=-12.7, hx1=-6.6, hz1=-5.1; floor(x1-x0-T,.2,z1-hz1-T/2, cx,UP-.2,(z1-T/2+hz1)/2, M.wood); floor(x1-T/2-hx1,.2,hz1-z0-T/2, (x1-T/2+hx1)/2,UP-.2,(hz1+z0+T/2)/2, M.wood);
    climb('x',-11.2,hx1,z0+T/2,-5.2,0,UP,M.wood,{rails:[1],railMat:M.green}); railing('x',-5.1,-12.8,hx1-.1,UP,M.green);
    /* rooms: below a counter and a strong room, above two offices */
    cut('x',-.9,x0+T/2,x1-T/2,0,UP-.2,.16,M.plaster,[[-12.2,-10.5,0,2.4],[-5.6,-3.4,0,2.4]]); for (const h of [[-12.2,-10.5,0,2.4],[-5.6,-3.4,0,2.4]]) trim('x',-.9,h,M.green,{t:.26}); wall(3.2,1.05,.7, -6.7,0,2.2, M.board, {map:LOW}); wall(.5,1.5,1.2, -1.46,0,-2.0, M.green); wall(1.6,.8,.8, -3,0,-2.2, M.wood);
    cut('z',-6.1,-4.9,z1-T/2,UP,top-.2,.16,M.plaster,[[-2.2,-.5,UP,UP+2.3]]); trim('z',-6.1,[-2.2,-.5,UP,UP+2.3],M.green,{t:.26}); wall(1.8,.8,.8, -10.3,UP,1.2, M.wood); wall(1.8,.8,.8, -3.4,UP,-1.8, M.wood); wall(.5,1.6,1.4, -12.55,UP,-1.5, M.green); wall(1,1.3,.5, -5.4,UP,4.5, M.iron);
    wall(x1-x0+.5,.25,z1-z0+.5, cx,top,cz, M.tar, {collide:false, ground:true, ceiling:true}); bit(x1-x0-T,.03,z1-z0-T, cx,top-.03,cz, M.plaster); bit(2.2,1.1,1.6, -9.5,top+.25,-3, M.steel); rod(.06,5.5, cx,top+3,z1-.4, M.white,'y',8);
    /* iron steps outside, on the east */
    climb('z',-5.9,1.5,x1+.34,x1+1.7,0,UP,M.iron,{rails:[1]}); floor(1.55,.16,2.4, x1+.96,UP-.16,2.7, M.iron); railing('z',x1+1.7,1.5,3.9,UP); railing('x',3.9,x1+.2,x1+1.7,UP); for (const z of [1.9,3.7]) wall(.1,UP-.16,.1, x1+1.6,0,z, M.iron, {ground:false});
    sign(['CUSTOMS HOUSE'], 5.4,.62, cx,UP+.28,z1+.24, 0, {back:'#173246',wear:14}); sign(['CUSTOMS HOUSE'], 5.4,.62, cx,UP+.28,z0-.24, PI, {back:'#173246',wear:14});
  }

  /* =========================================================================
     Cargo shed: steel on a brick foot, with an upper floor along its east side
     ========================================================================= */
  {
    const {x0,x1,z0,z1,h:H}=SHED, cx=(x0+x1)/2, cz=(z0+z1)/2, T=.3, FOOT=1.2;
    const holes={W:[[10,15,0,4.4],[23,28,0,4.4]], E:[[16.5,20.5,0,4.0]], N:[[16.5,21,0,4.4],[28.2,29.8,0,2.5]], S:[[17,18.7,0,2.5],[23,27.5,0,4.4]]};
    const high={E:[[9,13,UP+1.1,UP+2.3],[24,28.5,UP+1.1,UP+2.3]]};
    for (const [n,along,at,a,b] of [['W','z',x0,z0,z1],['E','z',x1,z0,z1],['N','x',z0,x0,x1],['S','x',z1,x0,x1]]){
      const g = along==='x' ? T/2 : -T/2; cut(along,at,a-g,b+g,0,FOOT,T,M.brick,holes[n].map(([f,e]) => [f,e,0,FOOT]));
      cut(along,at,a-g,b+g,FOOT,H,T-.1,M.sheet,[...holes[n].map(([f,e,,hi]) => [f,e,FOOT,hi]),...(high[n]||[])].sort((p,q) => p[0]-q[0]), {map:undefined}); for (const o of holes[n]) trim(along,at,o,M.yellow,{t:T+.14}); for (const o of high[n]||[]) trim(along,at,o,M.white,{t:T+.1});
      /* big doors, slid open along the wall */
      for (const [f,e,,hi] of holes[n]) if (e-f>3){ const w=(e-f)*.5, out=(n==='W'||n==='N')?-1:1, u=f-w/2-.1; along==='z' ? bit(.1,hi,w, at+out*.24,.05,u, M.blue) : bit(w,hi,.1, u,.05,at+out*.24, M.blue); along==='z' ? bit(.08,.12,(e-f)+w+.4, at+out*.26,hi+.05,(f+e)/2-w/2, M.iron) : bit((e-f)+w+.4,.12,.08, (f+e)/2-w/2,hi+.05,at+out*.26, M.iron); }
    }
    /* frames, and a low roof with panes that let light in */
    for (let i=0;i<5;i++){ const z=z0+.5+i*(z1-z0-1)/4; for (const x of [x0+.35,x1-.35]) bit(.26,H,.2, x,0,z, M.iron); bit(x1-x0,.34,.14, cx,H-.35,z, M.iron); for (const s of [-1,1]) look(new THREE.BoxGeometry(13.3,.2,.16), M.iron, cx+s*6.5,H+.9,z, 0,0,-s*.14); bit(.1,1.7,.1, cx,H,z, M.iron); }
    for (const z of [12.5,19,25.5]) wall(.34,H-.35,.34, 25,0,z, M.iron, {ground:false,map:WALLS});
    for (const s of [-1,1]) look(block(13.5,.08,z1-z0+1,M.sheet), M.sheet, cx+s*6.62,H+1.02,cz, 0,0,-s*.14);
    for (const z of [z0,z1]){ const g=new THREE.ExtrudeGeometry(new THREE.Shape([[x0-.1,0],[x1+.1,0],[cx,1.85]].map(p => new THREE.Vector2(...p))),{depth:.14,bevelEnabled:false}), uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2.7,uv.getY(i)/2.7); look(g, M.sheet, 0,H,z-.07); }
    for (const x of [18.4,31.6]) for (const z of [10.5,19,27.5]) look(new THREE.BoxGeometry(1.4,.03,4.6), lit.sky, x,H+.90,z, 0,0,Math.sign(cx-x)*.14);
    hull(x1-x0+.5,.3,z1-z0+.5, cx,H,cz, M.sheet, {collide:false, ceiling:true});
    /* upper floor: stairs at both ends */
    const mx=30.2; floor(x1-T/2-mx,.24,20.2, (x1-T/2+mx)/2,UP-.24,cz, M.wood); bit(.08,.3,20.2, mx,UP-.27,cz, M.yellow);
    climb('x',mx+.1,36.1,z0+.2,z0+1.9,0,UP,M.step,{rails:[1]}); floor(1.75,.24,2.72, 36.975,UP-.24,z0+1.53, M.step); railing('x',z0+2.95,mx,36.1,UP); railing('z',36.1,z0+1.95,z0+2.95,UP);
    climb('x',mx+.1,36.1,z1-1.9,z1-.2,0,UP,M.step,{rails:[-1]}); floor(1.75,.24,2.72, 36.975,UP-.24,z1-1.53, M.step); railing('x',z1-2.95,mx,36.1,UP); railing('z',36.1,z1-2.95,z1-1.95,UP);
    for (const [a,b] of [[z0+2.9,15.4],[17.4,20.6],[22.6,z1-2.9]]){ railing('z',mx,a,b,UP); }
    for (const z of [10.2,14.6,19,23.4,27.8]) wall(.24,UP-.24,.24, mx+.25,0,z, M.iron, {ground:false}); 
    /* below it an office; above it goods to hide behind */
    cut('z',33.4,21.4,27.6,0,UP-.24,.14,M.plaster,[[22.2,23.4,0,2.3],[24.6,26.8,1,2.2]]); cut('x',21.4,33.4,x1-.2,0,UP-.24,.14,M.plaster); cut('x',27.6,33.4,x1-.2,0,UP-.24,.14,M.plaster,[[35.2,36.6,0,2.3]]); trim('z',33.4,[22.2,23.4,0,2.3],M.green,{t:.24}); trim('z',33.4,[24.6,26.8,1,2.2],M.green,{t:.24}); trim('x',27.6,[35.2,36.6,0,2.3],M.green,{t:.24}); wall(.8,.8,1.8, 37.2,0,24.4, M.wood);
    crate(33.2,UP,12.4,.05); crate(36.4,UP,18.2,-.06); pallet(32.6,UP,19.9,1.1,M.net); crate(34.6,UP,25.2,.1); crate(35.95,UP,25.1,.05); drum(37.2,UP,15,1); drum(37.2,UP,15.8,0);
    /* racks with goods, two rows with a gap to run through */
    const rack = (x,z,l) => { const n=Math.round(l/2.7); for (let i=0;i<=n;i++) for (const s of [-.5,.5]) bit(.09,4.6,.09, x+s,0,z-l/2+i*l/n, M.blue); for (const y of [1.55,3.0,4.45]){ for (const s of [-.5,.5]) bit(.06,.13,l, x+s,y-.15,z, M.crane); bit(1,.03,l, x,y-.03,z, M.wood); hull(1.06,.1,l, x,y-.1,z, M.iron, {collide:false,ground:false}); }
      for (const y of [0,1.55,3.0]) for (let k=-l/2+.75;k<l/2-.4;k+=1.35){ if (y && dice()<.28) continue; const h=rand(.6,1.25), m=one([M.card,M.card,M.sheetd,M.wrap]); bit(1,h,1.1, x,y,z+k, m, 0,rand(-.05,.05),0); hull(1,h,1.1, x,y,z+k, M.wood, {collide:false,ground:false}); }
      addCollider(x,0,z,1.12,4.6,l); mapRects.push({x,z,w:1.1,d:l,c:CARS}); };
    rack(17.3,10.9,5.4); rack(17.3,20.2,5.4); rack(21.4,13.6,5.4); rack(21.4,26.6,5.4);
    heap(14.6,0,20.3,.1); pallet(14.2,0,30.4,1.5,M.net); pallet(15.6,0,30.4,1.0,M.board); pallet(25.1,0,15.6,1.3); pallet(28.3,0,21.3,1.1,M.net); crate(28.5,0,12.2,.1); crate(27.1,0,24.4,-.05); drum(13.2,0,7.3,0); drum(13.2,0,8.2,1); drum(37.2,0,14.6,2); crate(36.6,0,15.9,.04);
    sign(['4'], 1.9,2.3, x0-.25,5.6,19, -PI/2, {wear:30}); sign(['IRONHOLD CARGO'], 8.5,1.1, 26,H+.55,z0-.15, PI, {wear:60}); sign(['IRONHOLD CARGO'], 8.5,1.1, 26,H+.55,z1+.15, 0, {wear:60});
    { /* these boxes stand in for the forklift's model */
      const g=mergeGeoms([[1,.7,1.7,.62,0],[1,.07,1.25,2.2,0],[.8,2.5,.14,1.3,1.02]].map(([w,h,d,y,z]) => { const b=new THREE.BoxGeometry(w,h,d); b.translate(0,y,z); return b; })); g.rotateY(-PI/2); g.translate(26.4,0,9.4);
      const m=new THREE.Mesh(g,MAT.metal); m.castShadow=m.receiveShadow=true; m.userData.standIn='forklift'; m.userData.matter='thick-metal'; scene.add(m); worldSolid.push(m); addCollider(26.28,0,9.4,2.0,2.4,1.1); mapRects.push({x:26.28,z:9.4,w:2,d:1.1,c:CARS}); }
  }

  /* =========================================================================
     Fuel tanks (north-east), inside a low wall, and the pump house
     ========================================================================= */
  {
    const X0=21, X1=43.6, Z0=-42.6, Z1=-19, H=1.05;
    for (const [x,z,r,h,t] of [[26.6,-36.4,4,8,1],[37.4,-36.8,4,8,2],[37.4,-25.4,4,8,3],[26.8,-25.2,3,6,4]]){
      look(new THREE.CylinderGeometry(r,r,h,36), M.white, x,h/2,z); look(new THREE.ConeGeometry(r+.08,.7,36), M.white, x,h+.35,z); for (const y of [.25,h*.5,h-.15]) look(new THREE.CylinderGeometry(r+.05,r+.05,.14,36,1,true), M.steel, x,y,z);
      drumShape(x,0,z,r,h,M.white,9); sign(['T'+t,'DIESEL'], 2.6,1.9, x,h*.62,z+r+.05, 0, {color:'#1c2c38',wear:24}); extraShadows.push({x,z,hw:r*.72,hd:r*.72,s:.7});
      for (let i=0;i<20;i++){ const a=i/20*PI*2; rod(.025,1, x+Math.cos(a)*(r-.1),h+.5,z+Math.sin(a)*(r-.1), M.yellow,'y',5); } for (const y of [.5,1]){ const g=new THREE.TorusGeometry(r-.1,.025,5,36); look(g, M.yellow, x,h+y,z, PI/2); }
      /* steps winding up the side. Nobody can use them, so they begin out of reach. */
      for (let i=8;i<h/.3;i++){ const a=.4+i*.3/r*1.1; look(new THREE.BoxGeometry(.62,.05,.26), M.iron, x+Math.cos(a)*(r+.33),.3+i*.3,z+Math.sin(a)*(r+.33), 0,-a,0); }
    }
    const low=[[X0,Z0,X0,-31.6],[X0,-28.4,X0,Z1],[X0,Z1,30.6,Z1],[33.8,Z1,X1,Z1]];
    for (const [a,b,c,d] of low) wall(Math.max(.35,c-a+.35),H,Math.max(.35,d-b), (a+c)/2,0,(b+d)/2, MAT.concrete, {map:LOW});
    for (const z of [-31.3,-30.7]){ rod(.14,9, 31.9,.45,z, M.steel,'x',12); } hull(9,.6,.9, 31.9,0,-31, M.steel, {map:LOW}); rod(.14,3.6, 33.2,.45,-22.6, M.green,'x',12); hull(3.6,.6,.4, 33.2,0,-22.6, M.green, {map:LOW});
    for (const [x,z] of [[29.4,-31],[34.2,-31]]) { rod(.3,.08, x,1.05,z, M.crane,'y',14); rod(.04,.6, x,.8,z, M.iron,'y',6); }
    drum(23,0,-41,0); drum(23.8,0,-41.3,3); crate(42,0,-31,.05); crate(42.1,0,-29.6,-.04); pallet(32.2,0,-40.6,1.3,M.net); barrier(32.8,-27.6,1);

    /* pump house */
    const x0=21.4, x1=27.8, z0=-16.6, z1=-11, T=.3; cut('z',x0,z0-.15,z1+.15,0,3.1,T,M.brick,[[-14.8,-13,0,2.4]]); cut('z',x1,z0-.15,z1+.15,0,3.1,T,M.brick,[[-14.6,-12.8,1,2.2]]); cut('x',z0,x0+.15,x1-.15,0,3.1,T,M.brick,[[24.8,26.4,0,2.4]]); cut('x',z1,x0+.15,x1-.15,0,3.1,T,M.brick,[[22.4,24,0,2.4]]);
    trim('z',x0,[-14.8,-13,0,2.4],M.green); trim('z',x1,[-14.6,-12.8,1,2.2],M.white,{bars:3}); trim('x',z0,[24.8,26.4,0,2.4],M.green); trim('x',z1,[22.4,24,0,2.4],M.green);
    wall(x1-x0+.8,.24,z1-z0+.8, (x0+x1)/2,3.1,(z0+z1)/2, M.tar, {collide:false,ceiling:true}); rod(.5,1.5, 27.08,.75,-11.97, M.green,'z',16); hull(1.1,1.25,1.6, 27.08,0,-11.97, M.green, {map:LOW}); sign(['PUMPS'], 1.8,.5, 24.6,2.75,z1+.17, 0, {back:'#173246',wear:10});
    /* pipes on trestles all the way to the ship */
    for (const y of [4.7,5.15]) rod(.15,39, 2,y,-12.4, y>5?M.green:M.steel,'x',12); rod(.15,5, 21.4,4.7,-12.4, M.steel,'x',12); rod(.15,4.6, -17.5,2.5,-12.4, M.steel,'y',12); rod(.15,4.8, -17.5,2.6,-12.1, M.green,'y',12);
    for (const x of [-17.5,-8.8,-1.6,5.3,12.4,20]){ for (const s of [-.6,.6]){ bit(.16,5.4,.16, x,0,-12.4+s, M.iron); hull(.18,5.4,.18, x,0,-12.4+s, M.iron, {ground:false}); } for (const y of [4.45,5.35]) bit(.16,.1,1.4, x,y,-12.4, M.iron); }
  }

  /* =========================================================================
     Net loft and boats (south-west)
     ========================================================================= */
  {
    const x0=-27.4, x1=-18.8, z0=33, z1=41.6, H=3.7, T=.22, cx=(x0+x1)/2, cz=(z0+z1)/2;
    const N=[[-26.2,-24.2,1,2.3],[-22.6,-20.2,0,2.8]], E=[[35.4,37.2,0,2.5],[38.6,40.4,1,2.3]], W=[[34.4,36.4,1,2.3],[38.4,40,0,2.5]], S=[[-24.6,-21.8,1,2.3]];
    cut('x',z0,x0-.11,x1+.11,0,H,T,M.board,N); cut('x',z1,x0-.11,x1+.11,0,H,T,M.board,S); cut('z',x1,z0+.11,z1-.11,0,H,T,M.board,E); cut('z',x0,z0+.11,z1-.11,0,H,T,M.board,W);
    for (const [al,at,l] of [['x',z0,N],['x',z1,S],['z',x1,E],['z',x0,W]]) for (const h of l) trim(al,at,h,M.white,{t:.32});
    hull(x1-x0+.4,.2,z1-z0+.4, cx,H,cz, M.wood, {collide:false,ceiling:true}); bit(x1-x0,.1,z1-z0, cx,H-.05,cz, M.wood); for (const s of [-1,1]) look(block(5.2,.1,z1-z0+.8,M.sheet), M.sheet, cx+s*2.35,H+1.0,cz, 0,0,-s*.42);
    for (const z of [z0,z1]){ const g=new THREE.ExtrudeGeometry(new THREE.Shape([[x0,0],[x1,0],[cx,1.92]].map(p => new THREE.Vector2(...p))),{depth:.2,bevelEnabled:false}), uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/1.6,uv.getY(i)/1.6); look(g, M.board, 0,H,z-.1); }
    wall(2.6,.85,.9, -25.6,0,37.2, M.wood, {map:LOW}); pallet(-19.53,0,40.89,1.2,M.net); crate(-22.6,0,38.4,.1); sign(['NET LOFT'], 2.6,.5, -21.4,3.3,z0-.14, PI, {wear:30});
    /** A fishing boat ashore on trestles, bows towards -z, turned by quarter turns. */
    function boat(x, z, len, turn, mat){
      const B=1.5, shape=new THREE.Shape(), low=new THREE.Shape(), ring=(s,k,tip) => { const p=[[-B*k*.85,len/2],[B*k*.85,len/2],[B*k,0]]; for (let i=1;i<=8;i++){ const t=i/8; p.push([B*k*Math.cos(t*PI/2)**.8,-len/2*t*tip]); } for (let i=7;i>=0;i--){ const t=i/8; p.push([-B*k*Math.cos(t*PI/2)**.8,-len/2*t*tip]); } p.forEach(([a,b],i) => i ? s.lineTo(a,-b) : s.moveTo(a,-b)); };
      ring(shape,1,1); ring(low,.72,.9); const a=turn*PI/2, ex=(s,y,d,m) => { const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false}), uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/2,uv.getY(i)/2); g.rotateX(-PI/2); g.rotateY(a); look(g,m,x,y,z); };
      ex(low,.55,.5,M.boot); ex(shape,1.05,.75,mat); ex(shape,1.78,.07,M.white);
      const P=(u,v) => turn%2 ? [x+v*(turn===1?1:-1),z] : [x,z+v], put=(w,h,d,u,y,v,m) => { const [px,pz]=P(u,v); turn%2 ? bit(d,h,w,px,y,pz,m) : bit(w,h,d,px,y,pz,m); };
      put(1.7,1.75,1.9,0,1.8,len*.2,M.white); put(1.9,.1,2.2,0,3.55,len*.2,mat); put(1.74,.6,1.94,0,2.6,len*.2,M.glass); { const [px,pz]=P(0,-len*.12); rod(.05,3.2,px,3.4,pz,M.wood,'y',8); }
      for (const v of [-len*.25,len*.28]){ put(2.4,.18,.24,0,.38,v,M.wood); for (const s of [-1,1]) turn%2 ? bit(.24,.56,.2,P(0,v)[0],0,z+s*1,M.wood) : bit(.2,.56,.24,x+s*1,0,z+v,M.wood); }
      const w=turn%2?len:2.9, d=turn%2?2.9:len; hull(w,1.3,d, x,.5,z, mat); addCollider(x,0,z,w,.6,d); { const [px,pz]=P(0,len*.2); hull(1.9,1.8,1.9, px,1.8,pz, M.white); } mapRects.push({x,z,w,d,c:CARS}); extraShadows.push({x,z,hw:w/2-.4,hd:d/2-.4,s:.6});
    }
    boat(-20.2,26.4,8.4,0,M.blue); boat(-12.2,35.4,7.6,1,M.crane);
    /* pots, nets and fish boxes */
    const pots = (x,z,nx,nz,ny) => { for (let j=0;j<ny;j++) for (let i=0;i<nx;i++) for (let k=0;k<nz;k++){ if (j===ny-1 && dice()<.35) continue; const px=x+(i-(nx-1)/2)*.82, pz=z+(k-(nz-1)/2)*.62; bit(.76,.04,.56, px,j*.46,pz, M.wood); bit(.70,.34,.50, px,j*.46+.05,pz, M.net); for (const s of [-.34,0,.34]) bit(.04,.4,.54, px+s,j*.46+.03,pz, M.wood); }
      hull(nx*.82,ny*.46-.1,nz*.62, x,0,z, M.wood, {map:LOW}); extraShadows.push({x,z,hw:nx*.41,hd:nz*.31,s:.5}); };
    pots(-13.2,29.2,3,2,3); pots(-26.6,25.6,2,4,3); pots(-13.6,41.6,4,2,4); pots(-16.4,17.2,2,3,3); pallet(-15.6,0,22.4,1.3,M.board); crate(-11.2,0,20.6,.1); crate(-9.9,0,20.8,-.05); crate(-29.6,0,41.5,.1);
  }

  /* =========================================================================
     Between them: the yard, the road and its gatehouse
     ========================================================================= */
  { /* gatehouse */
    const x0=32.6, x1=36.8, z0=-7, z1=-3, T=.22; cut('x',z0,x0,x1,0,2.9,T,M.plaster,[[33.4,35.9,1,2.2]]); cut('x',z1,x0,x1,0,2.9,T,M.plaster,[[33,34.4,0,2.3]]); cut('z',x0,z0+.11,z1-.11,0,2.9,T,M.plaster,[[-6,-4,1,2.2]]); cut('z',x1,z0+.11,z1-.11,0,2.9,T,M.plaster,[[-6.2,-4.8,0,2.3]]);
    trim('x',z0,[33.4,35.9,1,2.2],M.blue,{t:.3}); trim('z',x0,[-6,-4,1,2.2],M.blue,{t:.3}); trim('x',z1,[33,34.4,0,2.3],M.blue,{t:.3}); trim('z',x1,[-6.2,-4.8,0,2.3],M.blue,{t:.3});
    wall(5.4,.22,5.2, (x0+x1)/2,2.9,(z0+z1)/2, M.tar, {collide:false,ceiling:true}); wall(1.5,.8,.6, 35.6,0,-3.6, M.wood); sign(['ALL VISITORS REPORT HERE'], 3.2,.42, 34.6,2.62,z0-.14, PI, {back:'#173246',wear:10});
    bit(.35,1.05,.35, 38,0,-1, M.yellow); hull(.4,1.1,.4, 38,0,-1, M.yellow); bit(5.2,.12,.10, 40.8,1.0,-1, M.white); for (let i=0;i<5;i++) bit(.5,.13,.11, 38.8+i,.995,-1, M.crane); hull(5.4,.14,.12, 40.8,.98,-1, M.white, {ground:false}); addCollider(40.8,.3,-1,5.4,.85,.12);
  }
  { /* boxes standing in for the wrecked truck and the skip */
    const stand = (name, parts, x, z, turn, w, d, h) => { const g=mergeGeoms(parts.map(([a,b,c,px,py,pz]) => { const b2=new THREE.BoxGeometry(a,b,c); b2.translate(px,py,pz); return b2; })); g.rotateY(turn); g.translate(x,0,z); const m=new THREE.Mesh(g,MAT.metal); m.castShadow=m.receiveShadow=true; m.userData.standIn=name; scene.add(m); worldSolid.push(m); groundMesh.push(m); addCollider(x,0,z,w,h,d); mapRects.push({x,z,w,d,c:CARS}); };
    stand('truck',[[2.2,.75,5.7,0,.75,0],[1.9,.9,1.5,0,1.5,.35]],36.2,1.2,PI/2,5.8,2.2,1.5); stand('skip',[[1.8,1.2,3.4,0,.65,0]],6.6,1.6,0,1.9,3.5,1.25);   // props below: the models lie along x
  }
  for (const [x,z,t] of [[-15.6,-4.2,0],[-15.6,-1.5,0],[2.8,9.4,1],[5.5,9.4,1],[-16.4,-15,1],[-19.4,7.4,1],[19.8,-9.6,1],[10.6,-9.4,0],[28.4,3.6,1],[41.8,8.4,1],[38.6,11.6,0],[9.6,18.9,0],[-4.6,16.2,1],[1.6,29.2,1],[8.6,31.6,0],[26.4,42,0],[39.8,38.2,1],[39.6,-12,1],[-20,-36.8,1]]) barrier(x,z,t);
  for (const [x,z,t] of [[-22.8,-31,.1],[-26.5,-20.8,1.5],[-23.4,13.2,.05],[11.4,2.2,.1],[19.6,2.8,1.6],[-9.4,13.2,.1],[2,15.8,1.5],[37.9,-15.2,.05],[-4.4,34.6,.1],[14.6,35.4,.1],[27,35.6,1.55],[42,15.2,1.5],[43,36.6,.1],[18.9,-20.4,1.52],[5.3,-15.4,.1],[-16.2,-35.6,1.5]]) heap(x,0,z,t);
  for (const [x,z,c] of [[-24.2,-36.4,0],[-23.3,-36.2,1],[-29,-16.6,2],[-28.3,-16,2],[-17.2,2.2,0],[-17.3,3.1,3],[11.5,-13.6,1],[11.9,-14.4,1],[4.9,6.1,0],[-2.4,-8.8,2],[-3.3,-8.9,0],[18.6,-41.6,3],[18.8,-40.7,0],[39.2,31.6,1],[40,31.9,2],[-16.8,10.6,1],[15.2,42.8,0],[43.4,-15.4,3],[-1.2,42.4,2],[30.6,1.0,0]]) drum(x,0,z,c);
  for (const [x,z,h,m] of [[-28.2,2.4,1.3,M.net],[-28.2,3.8,.9,M.board],[-24.6,8.2,1.4,M.white],[-28.8,-25.4,1.4,M.board],[-17.2,-24,1.3,M.net],[-16.6,-28.6,1.1,M.white],[12.3,-41,1.3,M.net],[22.2,4.6,1.2,M.net],[32.2,4.8,.9,M.board],[-7.6,23.6,1.3,M.white],[7.9,25.2,1.2,M.net],[-2.4,-43,1.4,M.board],[12.6,-29,1.2,M.board],[34.8,42.4,1.4,M.white],[43.4,2.6,1.3,M.net]]) pallet(x,0,z,h,m);
  /* something no bullet goes through at the sites, the zones and where teams start: see "Cover" in README.md */
  for (const [x,z,t] of [[21.5,20.5,1],[-30,-38,1],[24.5,33.5,1],[-29.5,-.5,0],[39.5,19,1],[-26,-28,0],[-4,-22,0],[39,-31.5,1]]) barrier(x,z,t);
  for (const [x,z,t] of [[-9.5,26,1],[-30,32.5,1],[35.5,-10.5,0],[-9.5,-39,1],[-24.5,22,0],[-25.5,0,0]]) bags(x,z,t);
  /* aboard */
  heap(-36.9,DECK+1.1,-10.8,.05); crate(-40.6,DECK+1.1,4.4,.1); crate(-43.3,DECK,-5.2,.05); crate(-34.65,DECK,-9,.04); crate(-36.4,DECK+1.1,6.6,-.05); crate(-41.2,DECK+1.1,9.8,.1); drum(-43.6,DECK,-2,0); drum(-43.6,DECK,-1.1,2); pallet(-43.4,DECK,-24,1.3,M.net); pallet(-34.75,DECK,-16.6,1.1,M.net); pallet(-37.4,DECK+1.1,5.4,1,M.net); drum(-43.8,DECK,20.6,1); drum(-40.5,DECK,17.3,0);

  /* ---- fence: a concrete wall with wire, and the gate the road leaves by ---- */
  {
    const H=2.3, run=(along,at,a,b) => { const l=b-a, m=(a+b)/2; along==='x' ? bit(l,H,.16, m,0,at, MAT.concrete) : bit(.16,H,l, at,0,m, MAT.concrete); hull(along==='x'?l:.16,H,along==='x'?.16:l, along==='x'?m:at,0,along==='x'?at:m, MAT.concrete, {collide:false,ground:false});
      for (let k=a;k<=b+.01;k+=3){ const [x,z]=along==='x'?[k,at]:[at,k]; bit(.28,H+.12,.28, x,0,z, MAT.concrete); bit(.05,.7,.05, x,H+.07,z, M.iron); } for (const y of [.25,.45,.65]) along==='x' ? rod(.014,l, m,H+.1+y,at, M.iron,'x',4) : rod(.014,l, at,H+.1+y,m, M.iron,'z',4); };
    run('x',-HALF,QUAY,HALF); run('x',HALF,QUAY,HALF); run('z',HALF,-HALF,2); run('z',HALF,12,HALF);
    { const g=new THREE.PlaneGeometry(10,3), uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*6,uv.getY(i)*1.8); look(g, MAT.fence, HALF,1.6,7, 0,PI/2,0, false); for (const y of [.12,1.55,3.05]) bit(.07,.07,10, HALF,y,7, M.iron); for (const z of [2,7,12]) bit(.34,3.3,.24, HALF,0,z, M.iron); sign(['IRONHOLD QUAY','AUTHORISED VEHICLES ONLY'], 3.6,1.1, HALF-.1,2.1,7, -PI/2, {back:'#173246',wear:20}); }
    const t=1.2, w=HALF*2+t*2; for (const [x,z,a,b] of [[0,-HALF-t/2,w,t],[0,HALF+t/2,w,t],[HALF+t/2,0,t,w],[-HALF-t/2,0,t,w]]) hull(a,14,b, x,0,z, none, {ground:false});
  }
  /* lamp posts, out by day */
  for (const [x,z] of [[-18.3,-22],[-18.3,-40],[-16.9,14.4],[-8,27.6],[11,4.4],[18.4,-11.4],[38.8,-17.6],[43.9,20],[11.2,43],[38.6,34.2]]){ rod(.12,9, x,4.5,z, M.steel,'y',10,.07); bit(.5,.3,.5, x,0,z, MAT.concrete); for (const s of [-1,1]){ bit(1.1,.07,.07, x+s*.55,8.9,z, M.steel); bit(.6,.12,.3, x+s*1.2,8.84,z, M.iron); } hull(.26,9,.26, x,0,z, M.steel, {ground:false}); }
  for (const [x,y,z] of TUBES){ bit(.24,.09,1.9, x,y+.02,z, M.white); look(new THREE.BoxGeometry(.14,.04,1.8), lit.tube, x,y,z); }

  /* ---- beyond the map: sheds, tanks and cranes inland; across the water a breakwater with its light ---- */
  {
    const far = (c) => Object.assign(new THREE.MeshLambertMaterial({color:sRGB(c)}), {name:'far_x'}), F={pale:far(0x8f979b), dark:far(0x59636b), red:far(0x8a5646), stone:far(0x6e7274), white:far(0x9fa6a8)}, lists=new Map();
    const put=(g,m,x,y,z,ry=0) => { g=g.clone(); g.rotateY(ry); g.translate(x,y,z); if (!lists.has(m)) lists.set(m,[]); lists.get(m).push(g.index?g.toNonIndexed():g); }, B=(w,h,d) => new THREE.BoxGeometry(w,h,d);
    for (const [x,z,w,h,d,ry] of [[92,-60,46,13,30,.1],[98,10,30,11,52,0],[86,78,52,14,26,-.1],[10,-92,60,12,26,.03],[-6,98,54,11,28,-.04],[62,-104,40,17,30,.2],[140,-24,50,18,44,.1],[60,112,44,15,30,.1]]){ put(B(w,h,d),h>12?F.pale:F.dark,x,h/2,z,ry); for (let i=0;i<5;i++) put(B(w*.14,2.4,d*.96),F.dark,x+Math.cos(ry)*(i/4-.5)*w*.84,h+1.2,z-Math.sin(ry)*(i/4-.5)*w*.84,ry); }
    for (const [x,z,r,h] of [[74,-32,8,12],[76,-50,7,10],[70,44,6,16],[-10,-116,9,13]]) put(new THREE.CylinderGeometry(r,r,h,22),F.white,x,h/2,z);
    for (const [x,z,s] of [[-24,-74,1],[-24,-104,1.1],[-23,82,1],[-23,118,1.1]]){ for (const a of [-5,5]) for (const b of [-7,7]) put(B(1,17*s,1),F.red,x+a,8.5*s,z+b); put(B(52,1.6,3),F.red,x-8,17.6*s,z); put(B(.9,9,.9),F.red,x-4,21*s,z); put(B(12,1.1,16),F.red,x,15*s,z); }
    for (let i=0;i<46;i++){ const n=rand(-1,1)<0, x=rand(-16,62), z=(n?-1:1)*rand(54,84); for (let k=0;k<=(dice()*3|0);k++) put(B(6.2,2.75,2.5),one([F.red,F.dark,F.pale]),x,1.4+k*2.8+i*.004,z,one([0,PI/2])); }
    put(B(6,3.4,190),F.stone,-150,SEA+1,-40,.18); put(new THREE.CylinderGeometry(1.6,2.6,17,18),F.white,-133,SEA+10.5,55); put(new THREE.CylinderGeometry(2.1,2.1,2.6,18),F.red,-133,SEA+20,55); put(B(7,3.6,9),F.stone,-133,SEA+1.2,55);
    put(B(13,6.5,84),F.dark,-112,SEA+3,-92,.5); put(B(11,12,11),F.white,-95,SEA+12,-62,.5); for (let i=0;i<5;i++) put(B(11,5.4,9),i&1?F.red:F.pale,-112-(i-2.6)*5.6,SEA+9,-92-(i-2.6)*10.2,.5);        // a ship at anchor
    for (const [m,list] of lists){ const o=new THREE.Mesh(mergeGeoms(list),m); o.castShadow=o.receiveShadow=false; scene.add(o); }
  }

  /* ---- put it together ---- */
  kit.instancedByColor(new THREE.BoxGeometry(CRATE,CRATE,CRATE), MAT.crate, crates);
  kit.instancedByColor(new THREE.CylinderGeometry(.36,.36,.95,24,1), MAT.barrel, drums);
  for (const {mat, cast, list} of looks.values()){
    const m = new THREE.Mesh(mergeGeoms(list.map(g => { if (!g.index) return g; const n = g.toNonIndexed(); n.userData = g.userData; return n; })), mat), glows = mat.isMeshBasicMaterial;
    const large = list.filter(g => g.userData.large).map(g => g.index ? g.toNonIndexed() : g); if (large.length) m.userData.hides = mergeGeoms(large);
    m.userData.area = true; m.castShadow = cast && !glows && !mat.transparent; m.receiveShadow = !glows; scene.add(m);
  }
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
window.IronholdMaps.define('harbour', {
  half:45,
  /* morning, from the south-east: behind you as you start, and on the ship's side */
  sun:{dir:[.55,.60,.46], color:0xffefd6, strength:2.3},
  hemi:{sky:0xa9c4de, ground:0x77736a, strength:.80}, bounce:{color:0xa89c86, strength:.34}, fill:{color:0x8db0d2, strength:.30},
  sky:{zenith:'#62829f', high:'#8ba6bb', mid:'#a9bdcb', low:'#bccad3', haze:'#bcc9d1', ground:'#8a979e', cloudDark:'#a3b0ba', cloudLight:'#dfe5e8', cover:.16},
  fog:{color:0xa8b8c3, density:.0135},
  exposure:1.10, dust:.5, lamps:LAMPS, puddles:[], slab:false, fence:false, district:false,
  surfaces:['concrete','containers','crates','guns','rust','fence'],
  containers:CONTAINERS, props:[['forklift',26.4,9.4,-Math.PI/2],['truck',35.9,1.2,0],['skip',6.6,1.6,Math.PI/2]],
  routes:[
    [[-21,-20],[-25,-17.5],[-25,-34],[-17.5,-38]],                 // quay, north
    [[-7.5,-4],[-8.5,3.5],[-12,2],[-11.5,-3.5]],                   // customs house, upstairs
    [[-8.9,-41],[-8.9,-19.45],[-14.8,-19.45],[-14.8,-29.75],[-8.9,-29.75]], // lane A, round the open container
    [[6.8,-35],[6.8,-22.8],[-3.3,-22.8],[-3.3,-35]],               // lanes B and C
    [[22.5,-29.6],[30.5,-29.6],[30.5,-20.4],[22.5,-20.4]],         // fuel tanks
    [[24,30.5],[18,29.5],[20,8],[23.5,10]],                        // cargo shed
    [[36.5,9.5],[32.5,28],[31.5,26.5],[31,11]],                    // cargo shed, upstairs
    [[-5,27.5],[-8,37.5],[-17.5,39.5],[-18,34]],                   // boats
    [[32,-10.5],[24,-4.5],[36.5,-1],[42,-8]],                      // road and gatehouse
    [[3.5,27],[-14,26.5],[-13.5,6],[10,7.5]]                       // the middle
  ],
  upper:[1,6], deck:UP,
  holdZones:[[2,1],[-30,-36],[-30.5,36],[24.5,35.5],[18,-36],[36,-8.5],[-30.5,1],[-3,29],[-26,-26],[-26,23],[25.5,24],[25,-15.5],[-23,-1.5],[-1,-23.5]],   // the last six are for two players, who stay near the middle
  chargeSites:[[23,19],[-7,26]],                                   // in the cargo shed, and by the boats
  words:{sector:'SECTOR 4', place:'IRONHOLD QUAY', title:['IRONHOLD','QUAY'], end:'SECTOR 4 — IRONHOLD QUAY'},
  sound:{tail:1.5, wet:.45, wind:.06, hum:0},
  shafts:[],
  /* along the quay, above head height, past the ship and the crane */
  menuCamera(t,camera){
    camera.position.set(-15+Math.sin(t*1.3)*5,6.4+Math.sin(t*1.31)*.8,30*Math.cos(t*.9));
    camera.lookAt(-30+Math.sin(t*.8)*12,3.4,-16*Math.cos(t*.9+.5));
  },
  build
});
})();
