/* opens the game in a headless browser with everything random made repeatable. room picks which yard is dealt. */
const {chromium}=require('/opt/node22/lib/node_modules/playwright'),http=require('http'),fs=require('fs'),path=require('path');
const path0=process.env.GAME||path.join(__dirname,'../../..');
exports.level=l=>{const L={low:[0,0,0,0,1,0],medium:[1,1,0,1,1,1],high:[2,2,1,1,1,1],ultra:[2,2,2,2,3,1]}[l];return `try{localStorage.setItem('ironhold.graphics.v2',${JSON.stringify(JSON.stringify(Object.fromEntries(['pictures','shadows','shading','edges','sharp','extras'].map((k,i)=>[k,L[i]]))))})}catch{}`};
exports.open=async({w=960,h=540,qs='',room='look',seed=12345,hook=null,start=true,game=path0}={})=>{const GAME=game+'/';
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const srv=http.createServer((q,s)=>{const u=decodeURIComponent(q.url.split('?')[0]).slice(1);try{let d=fs.readFileSync(GAME+u);if(u.endsWith('map-seed.js'))d=String(d).replace('return Math.random;',`return seededRandom("${room}");`);
  if(u==='index.html')d=String(d).replace('<script src="assets/characters/soldier.js">','<script>__seed('+seed+')</script>$&');   /* so that both games paint the same marks */
  s.setHeader('content-type',{'.html':'text/html','.js':'text/javascript','.jpg':'image/jpeg'}[path.extname(u)]||'application/octet-stream');s.end(d);}catch{s.statusCode=404;s.end();}}).listen(0);
 const p=await b.newPage({viewport:{width:w,height:h}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>/error|warn/.test(m.type())&&!/GPU stall|404/.test(m.text())&&console.log(m.text().slice(0,1500)));
 await p.route(/cdnjs/,r=>r.fulfill({path:'/tmp/three.min.js',contentType:'text/javascript'}));
 if(hook)await p.addInitScript(hook);
 await p.addInitScript(seed=>{let s=seed;Math.random=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};window.__seed=v=>{s=v};
  const q=[];window.requestAnimationFrame=f=>q.push(f);let t=1000;window.__step=(n=1)=>{while(n--){t+=16.7;for(const f of q.splice(0))f(t);}};},seed);
 await p.goto(`http://127.0.0.1:${srv.address().port}/index.html${qs}`);
 await p.waitForFunction(()=>{try{if(!warmed){__step();return false}return enemies[0].p.soldier}catch{return false}},null,{timeout:120000,polling:50});
 if(start)await p.evaluate(()=>{requestLock=()=>{};__step(20);startGame();updateEnemy=()=>{};__step(5);adaptive.off=1;});
 return {p,close:()=>{srv.close();return b.close()}};};
