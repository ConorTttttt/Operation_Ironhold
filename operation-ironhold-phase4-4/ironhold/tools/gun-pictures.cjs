/* Draws the picture of each gun for the choosing screen, from its own model.
 *   node tools/gun-pictures.cjs <three.min.js r128>
 * Needs Playwright. Run it again after changing how a gun looks.
 */
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..'),OUT=path.join(ROOT,'assets/weapons/pictures'),THREE_JS=path.resolve(process.argv[2]);
const {NEW_GUNS}=require('../multiplayer/arsenal.js');
const FILES={rifle:'m4_carbine',shotgun:'ks12_shotgun',pistol:'p9_pistol',sniper:'sr7_sniper',...Object.fromEntries(NEW_GUNS.map(g=>[g.id,g.model.file]))};
const PAGE='<script src="/three.js"></script><script src="/vendor/GLTFLoader.js"></script>';
const server=http.createServer((q,s)=>{const u=q.url.slice(1);
  if(!u){s.setHeader('content-type','text/html');return s.end(PAGE);}
  try{s.end(fs.readFileSync(u==='three.js'?THREE_JS:path.join(ROOT,u)));}catch{s.statusCode=404;s.end();}}).listen(0,'127.0.0.1');
async function draw(file){
  const W=480,H=150,gl=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  gl.setSize(W,H);gl.outputEncoding=THREE.sRGBEncoding;gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.7;
  const scene=new THREE.Scene(),{scene:gun}=await new Promise((ok,no)=>new THREE.GLTFLoader().load('/assets/weapons/'+file+'_fp.glb',ok,undefined,no));
  const box=new THREE.Box3(),gone=[];
  gun.updateMatrixWorld(true);
  gun.traverse(o=>{if(!o.isMesh)return;if(o.material.name==='M_Reticle')gone.push(o);else box.expandByObject(o);o.material.metalness=.35;});
  for(const o of gone)o.visible=false;
  scene.add(gun,new THREE.HemisphereLight(0xdfeaf5,0x4a4640,.55));
  for(const [x,y,z,b] of [[3,4,-2,.9],[3,-1,3,.25],[1,3,4,.4]]){const l=new THREE.DirectionalLight(0xffffff,b);l.position.set(x,y,z);scene.add(l);}
  const c=box.getCenter(new THREE.Vector3()),s=box.getSize(new THREE.Vector3()),half=Math.max(s.z/2*1.03,s.y/2*1.05*W/H);
  const cam=new THREE.OrthographicCamera(-half,half,half*H/W,-half*H/W,.01,20);
  cam.position.set(c.x+5,c.y,c.z);cam.lookAt(c);gl.render(scene,cam);
  return gl.domElement.toDataURL('image/png');
}
(async()=>{
  const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}),page=await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);fs.mkdirSync(OUT,{recursive:true});
  for(const [id,file] of Object.entries(FILES)){
    fs.writeFileSync(path.join(OUT,id+'.png'),Buffer.from((await page.evaluate(draw,file)).split(',')[1],'base64'));console.log(id);
  }
  await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1);});
