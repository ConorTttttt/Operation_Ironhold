/* Shows the points of xp.js: beside the crosshair while playing, and as the breakdown, the awards and
 * the filling XP bar on the end screen. The space up to 60 px around the crosshair is for the hit marks.
 */
(function(root){
  'use strict';
  const CSS=`#points{position:absolute;left:calc(50% + 72px);top:50%;margin-top:-13px;font-weight:800;letter-spacing:.06em;white-space:nowrap;text-shadow:0 0 3px #000,0 1px 6px #000;opacity:0;transition:opacity .45s;}
#points.on{opacity:1;transition:none;}#points b{display:block;font-size:22px;line-height:26px;color:var(--amber);font-variant-numeric:tabular-nums;}
#points.bump b{animation:pointsBump .16s ease-out;}@keyframes pointsBump{from{transform:scale(1.3);transform-origin:left}}
#points span{display:block;font-size:12px;line-height:17px;color:#fff;letter-spacing:.1em;}#points i{font-style:normal;color:#ffd392;margin-left:7px;}
#endScreen{overflow-y:auto;justify-content:safe center;padding:18px 0;}#endScreen>*{flex:none;}#endScreen .rule{margin:12px 0 14px;}#endScreen .title{font-size:clamp(30px,min(5vw,8vh),60px);}
#report{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,410px);gap:20px 28px;width:min(1080px,92vw);align-items:start;}
#report #stats{width:100%;}#report .stat{padding:13px 8px;}#report .stat .v{font-size:28px;}#report .stat .k{font-size:10px;letter-spacing:.14em;color:rgba(223,230,236,.75);}
#report #standings{width:100%;margin-top:12px;}#report #standings :is(th,td){padding:4px 12px;}#report #gunTimes{margin-top:12px;justify-content:flex-start;text-align:left;}
#awards{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;}#awards:empty{display:none;}#awards div{flex:1 1 130px;max-width:310px;padding:8px 12px;background:rgba(8,11,15,.94);border-left:3px solid var(--amber);}
#awards small{display:block;font-size:10px;font-weight:600;letter-spacing:.14em;color:rgba(223,230,236,.75);}#awards b{display:block;margin-top:2px;font-size:15px;color:#fff;overflow-wrap:anywhere;}#awards .record{border-color:#5fe08a;}#awards .record small{color:#7df0a3;}
#xp{padding:14px 18px 16px;background:rgba(8,11,15,.94);border:1px solid rgba(223,230,236,.13);}#xp h2{font-size:11px;letter-spacing:.24em;color:var(--amber);margin-bottom:8px;}
#xp table{width:100%;border-collapse:collapse;font-size:14px;}#xp td{padding:2.5px 0;color:#dfe6ec;}#xp td+td{text-align:right;font-variant-numeric:tabular-nums;}#xp td em{font-style:normal;margin-left:8px;color:rgba(223,230,236,.65);}
#xp tr{transition:opacity .2s;}#xp tr.wait{opacity:0;}#xp tfoot td{padding-top:8px;font-size:20px;font-weight:800;color:#fff;border-top:1px solid rgba(223,230,236,.25);}#xp tbody tr:last-child td{padding-bottom:8px;}
#level{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:12px;font-size:13px;color:rgba(223,230,236,.8);}#level b{font-size:16px;color:#fff;}#level span{font-variant-numeric:tabular-nums;white-space:nowrap;}
#xpBar{height:12px;margin-top:6px;background:rgba(223,230,236,.16);overflow:hidden;}#xpBar i{display:block;height:100%;background:var(--amber);transform-origin:left;transform:scaleX(0);}
#levelUp{min-height:20px;margin-top:7px;font-size:14px;font-weight:800;letter-spacing:.1em;color:var(--amber);}#levelUp.up{animation:levelUp .5s ease-out;}@keyframes levelUp{from{transform:scale(1.25);color:#fff;}}
.end-buttons{display:flex;flex-wrap:wrap;gap:10px 14px;justify-content:center;margin-top:18px;max-width:92vw;}.end-buttons .btn{margin-top:0;padding:13px 26px;letter-spacing:.2em;}
@media(max-width:820px){#report{grid-template-columns:minmax(0,1fr);}}
@media(max-height:700px){#endScreen .rule{margin:8px 0 10px;}#xp{padding:10px 16px;}#xp td{padding:1px 0;}.end-buttons{margin-top:12px;}}
@media(prefers-reduced-motion:reduce){#points.bump b,#levelUp.up{animation:none;}}`;
  const num=n=>n.toLocaleString('en-US'),SHOW_MS=1900,LINES=4;
  /* hud: where the points go; report: the end screen's right-hand side; awards: where those go.
   * chime(): a level was gained. calm(): whether to leave out movement. */
  function create({hud,report,awards,chime,calm,XP}){
    const make=(tag,into,text='',id='')=>{const el=document.createElement(tag);if(id)el.id=id;if(text)el.textContent=text;into?.appendChild(el);return el;};
    make('style',document.head).textContent=CSS;
    const pop=make('div',hud,'','points');pop.setAttribute('aria-hidden','true');
    const box=make('section',report,'','xp');box.setAttribute('aria-label','Match score');make('h2',box,'MATCH SCORE');
    const table=make('table',box),body=make('tbody',table),foot=make('tr',make('tfoot',table));make('td',foot,'Total XP');const sum=make('td',foot);
    const line=make('div',box,'','level'),name=make('b',line),left=make('span',line),bar=make('div',box,'','xpBar'),fill=make('i',bar),up=make('div',box,'','levelUp');up.setAttribute('role','status');
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Progress to the next level');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');
    let lines=[],total=0,hide=0,playing=0;
    /** Points just earned. What comes soon after is added to what is still there. */
    function earned(list){
      if(!hide){lines=[];total=0;}
      for(const e of list){total+=e.points;const same=lines.find(l=>l.key===e.key);if(same){same.points+=e.points;same.text=e.text;}else lines.push({...e});}
      lines=lines.slice(-LINES);
      const big=document.createElement('b');big.textContent='+'+total;
      pop.replaceChildren(big,...lines.map(l=>{const s=document.createElement('span');s.textContent=l.text;if(lines.length>1)make('i',s,'+'+l.points);return s;}));
      pop.classList.remove('bump');void pop.offsetWidth;pop.classList.add('on','bump');
      clearTimeout(hide);hide=setTimeout(()=>{hide=0;pop.classList.remove('on');},SHOW_MS);
    }
    function drawLevel(level,k){
      const need=XP.need(level);name.textContent=`Level ${level} · ${XP.rankOf(level)}`;left.textContent=`${num(Math.round(k*need))} / ${num(need)} XP`;
      fill.style.transform=`scaleX(${k})`;bar.setAttribute('aria-valuenow',String(Math.round(k*100)));
    }
    function raised(level){
      const rank=XP.rankOf(level);up.textContent=rank===XP.rankOf(level-1)?`LEVEL UP! YOU ARE LEVEL ${level}`:`PROMOTED TO ${rank.toUpperCase()}, LEVEL ${level}`;
      up.classList.remove('up');void up.offsetWidth;up.classList.add('up');chime();
    }
    /** rows: Tally.breakdown(); change: what Store.add() gave. The lines come in one by one, and then the bar fills. */
    function show(rows,change){
      const mine=++playing,steps=XP.climb(change.before.xp,change.after.xp),all=change.after.xp-change.before.xp,end=steps[steps.length-1];
      up.textContent='';
      const made=rows.map(r=>{const tr=document.createElement('tr'),td=make('td',tr,r.label);if(r.n)make('em',td,'× '+r.n);make('td',tr,num(r.points));return tr;});
      body.replaceChildren(...made);
      if(calm()||!all){sum.textContent=num(all);drawLevel(end.level,end.to);if(end.level>steps[0].level)raised(end.level);return;}
      const each=Math.min(130,1100/rows.length),begin=300+each*rows.length,parts=steps.reduce((n,s)=>n+s.to-s.from,0),fillMs=Math.min(2600,900+parts*900);
      made.forEach(tr=>tr.classList.add('wait'));sum.textContent='0';drawLevel(steps[0].level,steps[0].from);
      const from=performance.now();let lit=0,at=0;
      const frame=now=>{
        if(mine!==playing)return;const t=now-from;
        for(;lit<rows.length&&t>200+each*lit;lit++){made[lit].classList.remove('wait');sum.textContent=num(rows.slice(0,lit+1).reduce((n,r)=>n+r.points,0));}
        if(t>begin){
          const k=Math.min(1,(t-begin)/fillMs);let go=(1-(1-k)**2)*parts,i=0;
          while(i<steps.length-1&&go>=steps[i].to-steps[i].from){go-=steps[i].to-steps[i].from;i++;}
          for(;at<i;at++)raised(steps[at+1].level);
          const s=steps[i];drawLevel(s.level,k===1?s.to:Math.min(s.to,s.from+go));if(k===1)return;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    /** list: [{title, text, record}] */
    function showAwards(list){awards.replaceChildren(...list.map(a=>{const d=document.createElement('div');if(a.record)d.className='record';make('small',d,a.title);make('b',d,a.text);return d;}));}
    return {earned,show,showAwards,clear(){playing++;clearTimeout(hide);hide=0;pop.className='';}};
  }
  root.IronholdXPView={create};
})(window);
