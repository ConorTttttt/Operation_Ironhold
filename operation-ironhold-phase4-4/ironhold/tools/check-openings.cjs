/* Tries every opening marked green with the game's own movement, and every boarded gap too.
   Run it after moving a wall, a door or a window:  node tools/check-openings.cjs [yard depot night harbour valley]
   Needs Playwright and a Chrome; CHROME and THREE_JS can point at local copies. */
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('playwright-core')); }
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), maps = process.argv.slice(2); if (!maps.length) maps.push('yard', 'depot', 'night', 'harbour', 'valley');
const TYPES = { '.html':'text/html', '.js':'text/javascript' };
const server = http.createServer((q, r) => {
  const file = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()){ r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream'); fs.createReadStream(file).pipe(r);
});
async function check(browser, map){
  const page = await browser.newPage({ viewport:{ width:320, height:180 } });
  if (process.env.THREE_JS) await page.route(/cdnjs/, r => r.fulfill({ path:process.env.THREE_JS, contentType:'text/javascript' }));
  await page.addInitScript(() => { window.requestAnimationFrame = () => 1; });              // nothing needs drawing
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?map=${map}`);
  await page.waitForFunction(() => document.readyState==='complete' && typeof wayMarks!=='undefined' && typeof P_RADIUS!=='undefined', null, { timeout:90000 });
  await page.evaluate(() => gates.list.forEach(g => gates.set(g.id, !/^main/.test(g.id))));                // what a mission opens
  const result = await page.evaluate(() => {
    const C = window.IronholdMapCollision, core = window.IronholdDuo;
    const env = { ...C.motorEnv(C.fromData(THREE, C.describe({THREE, colliders, worldSolid, groundMesh, ceilMesh, crawls:MAP.crawls})), {radius:P_RADIUS, standHeight:STAND_H}), half:HALF };
    /* walking, then jumping, then jumping and ducking */
    const WAYS = { walk:()=>({}), jump:t=>({jump:t%24>=6 && t%24<20, sprint:true}), 'jump and duck':t=>({jump:t%50>=6 && t%50<12, crouch:t%50>=14}), crawl:()=>({crouch:true}) };
    function across(m, from, how){
      const [a,b,lo,hi] = m.hole, room = (b-a)/2-P_RADIUS-.02;
      for (const off of room>0 ? [0,-room*.6,room*.6] : [0]){
        const u = (a+b)/2+off, xz = d => m.along==='x' ? [u, m.at+d] : [m.at+d, u];
        for (const out of [1.3,.9]){
          const [x,z] = xz(from*out), y = env.ground(x, z, lo+.7) ?? 0, p = core.createPlayer(x, z); p.y = y; p.grounded = true;
          if (lo-y>2.2) continue;                                                       // no way up to it from this side
          const q = env.move({x,y,z}, 0, 0, STAND_H); if (Math.hypot(q.x-x, q.z-z)>.02) continue;       // something stands there
          const [X,Z] = xz(-from*3);
          for (let t=0, over=null;t<170;t++){
            core.movePlayer(p, {forward:1, strafe:0, yaw:Math.atan2(p.x-X, p.z-Z), pitch:0, ...WAYS[how](t)}, env);
            const d = ((m.along==='x'?p.z:p.x)-m.at)*-from;
            if (d<=0) over = null; else over ??= p.y;                                   // how high it went across
            if (d>m.thick/2+.7 && over<(hi>lo ? hi : lo)-.2) return true;               // right through, and not over the top
          }
        }
      }
      return false;
    }
    const tell = m => { const way = s => Object.keys(WAYS).find(h => across(m, s, h)) || 'no'; return { where:`${m.along==='x'?'z':'x'}=${m.at.toFixed(1)}, ${m.hole.map(v=>v.toFixed(1)).join(' ')}`, a:way(-1), b:way(1) }; };
    return { open:wayMarks.open.map(tell), shut:wayMarks.shut.filter(m => m.hole[1]-m.hole[0]>.3).map(tell) };
  });
  await page.close();
  const bad = [...result.open.filter(r => r.a==='no' && r.b==='no').map(r => 'marked open, but nobody gets through: '+r.where), ...result.shut.filter(r => r.a!=='no' || r.b!=='no').map(r => 'boarded up, but one gets through: '+r.where)];
  console.log(`${map}: ${result.open.length} openings, ${result.shut.length} boarded, ${bad.length} wrong`); for (const b of bad) console.log('  '+b);
  if (process.env.ALL) for (const r of result.open) console.log('   ', r.where, '|', r.a, '|', r.b);
  return bad.length;
}
server.listen(0, '127.0.0.1', async () => {
  let wrong = 1;
  try {
    const browser = await chromium.launch({ executablePath:process.env.CHROME || undefined, args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    wrong = (await Promise.all(maps.map(m => check(browser, m)))).reduce((a, b) => a+b, 0); await browser.close();
  } catch (e){ console.error(e.message); }
  server.close(); process.exit(wrong ? 1 : 0);
});
