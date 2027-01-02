// Run with: node --test tools/crosshair.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a>=0 && b>a, from); return html.slice(a, b); };
const load = (settings, devicePixelRatio) => new Function('settings','devicePixelRatio','PI','document',
  cut('const CROSS_STYLES', '/** How far from the centre') + cut('function paintCrosshair', 'function updateCrosshair') +
  'styleCrosshair();return {XH,CROSS_STYLES,CROSS_COLOURS,paintCrosshair};')(settings, devicePixelRatio, Math.PI, {querySelectorAll:()=>[]});
/** What is drawn in the crosshair's own colour: how near the centre each mark comes. */
function inner({XH,paintCrosshair}, d, gap){
  const marks = []; let radius = 0;
  const ctx = {beginPath(){}, arc(x,y,r){radius=r;}, stroke(){ if(this.strokeStyle===XH.colour[1]) marks.push(radius-this.lineWidth/2); },
    fillRect(x,y,w,h){ if(this.fillStyle!==XH.colour[1]) return;
      assert.ok([x,y,w,h].every(Number.isInteger),'whole dots'); const dot = w===h && x===-w/2 && y===-h/2; if(!dot) marks.push(Math.max(x,-x-w,y,-y-h)); }};
  paintCrosshair(ctx, d, 0, 0, gap); return marks;
}
test('every choice is in both menus, with a preview',()=>{
  for (const key of ['crossStyle','crossColour','crossSize']) assert.equal(html.split(`data-set="${key}"`).length-1, 2);
  assert.equal(html.split('data-cross-preview aria').length-1, 2);
  const {CROSS_STYLES,CROSS_COLOURS} = load({}, 1);
  assert.ok(html.includes(`crossStyle:{base:1, min:0, max:${CROSS_STYLES.length-1},`)); assert.ok(html.includes(`crossColour:{base:0, min:0, max:${CROSS_COLOURS.length-1},`));
});
test('the marks start at the edge of the spread in every style, size and display scale',()=>{
  for (let crossStyle=0; crossStyle<4; crossStyle++) for (const crossSize of [.5,1,1.25,2]) for (const d of [1,1.25,2]) for (const gap of [12,40,101]){
    const marks = inner(load({crossStyle,crossColour:0,crossSize}, d), d, gap);
    assert.equal(marks.length, crossStyle<2 ? 4 : 1); for (const m of marks) assert.equal(m, gap);
  }
});
test('the smallest gap stays small, and leaves room for the dot',()=>{
  for (let crossStyle=0; crossStyle<4; crossStyle++){ const {XH} = load({crossStyle,crossSize:1}, 1); assert.ok(XH.minGap>=1 && XH.minGap<=4, String(XH.minGap)); }
});
