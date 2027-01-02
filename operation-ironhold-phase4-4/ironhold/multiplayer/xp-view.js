/* Shows the points of xp.js: beside the crosshair while playing, and as the breakdown, the awards and
 * the filling XP bar on the end screen. The space up to 60 px around the crosshair is for the hit marks.
 */
(function(root){
  'use strict';
  const CSS=`#points{position:absolute;left:calc(50% + 72px);top:50%;margin-top:-13px;font-weight:800;letter-spacing:.06em;white-space:nowrap;text-shadow:0 0 3px #000,0 1px 6px #000;opacity:0;transition:opacity .45s;}
#points.on{opacity:1;transition:none;}#points b{display:block;font-size:22px;line-height:26px;color:var(--amber);font-variant-numeric:tabular-nums;}
#points.bump b{animation:pointsBump .16s ease-out;}@keyframes pointsBump{from{transform:scale(1.3);transform-origin:left}}
#points span{display:block;font-size:12px;line-height:17px;color:#fff;letter-spacing:.1em;}#points i{font-style:normal;color:#ffd392;margin-left:7px;}
@font-face{font-family:"Saira Condensed";font-weight:400 700;src:url(assets/fonts/saira-condensed-600.woff2) format("woff2");font-display:swap;}@font-face{font-family:"Saira Condensed";font-weight:701 900;src:url(assets/fonts/saira-condensed-800.woff2) format("woff2");font-display:swap;}
#endScreen{overflow-y:auto;overflow-x:hidden;justify-content:safe center;padding:12px 0;font-family:"Saira Condensed","Arial Narrow","Segoe UI",sans-serif;font-variant-numeric:tabular-nums;}#endScreen>*{flex:none;}#endScreen .rule{margin:8px 0 12px;}
#endScreen .title{font-size:clamp(40px,min(6vw,11vh),84px);font-weight:800;line-height:.95;letter-spacing:.03em;}#endScreen .eyebrow{font-size:15px;letter-spacing:.3em;}#endSub{font-size:14px!important;letter-spacing:.16em!important;color:rgba(223,230,236,.75)!important;}
#report{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,430px);gap:18px 26px;width:min(1120px,92vw);align-items:start;}
#report #stats{width:100%;}#report .stat{padding:10px 8px;}#report .stat .v{font-size:38px;letter-spacing:0;}#report .stat .k{margin-top:5px;font-size:13px;letter-spacing:.1em;color:rgba(223,230,236,.8);}
#report #standings{width:100%;margin-top:10px;font-size:17px;letter-spacing:.05em;}#report #standings :is(th,td){padding:2px 12px;}#report #standings th{font-size:13px;letter-spacing:.1em;}#report #standings td+td{font-weight:800;font-size:19px;}#report #gunTimes{margin-top:12px;justify-content:flex-start;text-align:left;}
#awards{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;}#awards:empty{display:none;}#awards div{flex:1 1 130px;max-width:310px;padding:7px 12px;background:rgba(8,11,15,.94);border-left:4px solid var(--amber);}
#awards small{display:block;font-size:13px;font-weight:600;letter-spacing:.08em;color:rgba(223,230,236,.8);}#awards b{display:block;font-size:22px;line-height:1.15;font-weight:800;color:#fff;overflow-wrap:anywhere;}#awards .record{border-color:#5fe08a;}#awards .record small{color:#7df0a3;}
#xp{position:relative;padding:10px 0 0;background:rgba(8,11,15,.95);border:1px solid rgba(223,230,236,.16);border-top:4px solid var(--amber);}#xp h2{padding:0 18px;font-size:16px;font-weight:800;letter-spacing:.16em;color:var(--amber);margin-bottom:3px;}
#xp h2{display:flex;justify-content:space-between;align-items:baseline;}#xp h2 span{font-size:22px;letter-spacing:.02em;color:#fff;}
#xp table{width:100%;border-collapse:collapse;}#xp tr{--h:25px;height:var(--h);}#xp td{padding:0 18px;font-size:17px;font-weight:600;line-height:1;letter-spacing:.05em;text-transform:uppercase;color:#dfe6ec;}#xp td+td{text-align:right;font-size:22px;font-weight:800;letter-spacing:.01em;color:#fff;}#xp td em{font-style:normal;margin-left:8px;color:rgba(223,230,236,.7);}#xp tr.end td{color:var(--amber);}
#xp.many tr{--h:21px;}#xp.many td{font-size:15px;}#xp.many td+td{font-size:18px;}
#xp tr.wait td{opacity:0;}#xp tr.hit td{animation:xpCell .34s ease-out;}#xp tr.hit td+td{animation:xpNumber .26s cubic-bezier(.2,.9,.3,1);}
@keyframes xpCell{from{background:rgba(255,179,64,.75);color:#14171a;}}@keyframes xpNumber{from{background:rgba(255,179,64,.75);transform:scale(1.9);transform-origin:right center;color:#fff;}}
#xpTotal{display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding:5px 18px 4px;background:rgba(255,179,64,.13);border-top:1px solid rgba(255,179,64,.5);border-bottom:1px solid rgba(255,179,64,.5);}#xpTotal span{font-size:21px;font-weight:800;letter-spacing:.1em;color:#fff;}
#xpTotal b{display:block;font-size:52px;line-height:1;font-weight:800;color:var(--amber);transform-origin:right center;}#xpTotal.bump b{animation:xpBump .14s ease-out;}@keyframes xpBump{from{transform:scale(1.12);}}
#xpTotal.slam{animation:xpFlash .6s ease-out;}#xpTotal.slam b{animation:xpSlam .3s cubic-bezier(.3,0,.2,1);}@keyframes xpFlash{0%,25%{background:rgba(255,179,64,.9);}}@keyframes xpSlam{0%{transform:scale(2.1);opacity:.2;}55%{transform:scale(.94);opacity:1;color:#fff;}}
#xp.shake{animation:xpShake .32s linear;}@keyframes xpShake{0%{transform:translate(0,7px);}20%{transform:translate(-6px,-4px);}40%{transform:translate(5px,3px);}60%{transform:translate(-3px,-2px);}80%{transform:translate(2px,1px);}}
#level{display:grid;grid-template-columns:auto 1fr;gap:0 14px;align-items:center;padding:9px 18px 11px;}#levelNo{min-width:58px;height:58px;padding:0 8px;display:grid;place-items:center;font-size:42px;line-height:1;font-weight:800;color:#14171a;background:var(--amber);}#levelNo.up{animation:levelUp .45s cubic-bezier(.3,0,.2,1);}@keyframes levelUp{0%{transform:scale(1.55);background:#fff;}55%{transform:scale(.9);background:#fff;}}
#levelText{display:flex;justify-content:space-between;align-items:baseline;gap:10px;}#levelText b{font-size:20px;line-height:1.15;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#fff;}#levelText span{font-size:16px;font-weight:600;color:rgba(223,230,236,.85);white-space:nowrap;}
#xpBar{height:16px;margin-top:5px;background:rgba(223,230,236,.16);overflow:hidden;}#xpBar i{display:block;height:100%;background:var(--amber);transform-origin:left;transform:scaleX(0);}#xpBar.fills i{background:linear-gradient(90deg,var(--amber) 70%,#fff);}
#levelUp{padding:5px 18px;font-size:24px;line-height:1.1;font-weight:800;letter-spacing:.07em;text-align:center;text-transform:uppercase;color:#14171a;background:var(--amber);}#levelUp:empty{background:none;min-height:36px;}#levelUp.up{animation:levelBanner .4s cubic-bezier(.2,.9,.3,1);}@keyframes levelBanner{from{clip-path:inset(0 50%);background:#fff;}60%{background:#fff;}to{clip-path:inset(0 0);}}
.end-buttons{display:flex;flex-wrap:wrap;gap:10px 14px;justify-content:center;margin-top:14px;max-width:92vw;}.end-buttons .btn{margin-top:0;padding:10px 26px;font-size:17px;font-weight:800;letter-spacing:.14em;}
@media(max-width:820px){#report{grid-template-columns:minmax(0,1fr);}}
@media(max-height:700px){#endScreen{padding:8px 0;}#endScreen .rule{margin:5px 0 8px;}#xp{padding-top:6px;}#xp tr{--h:22px;}#xp.many tr{--h:18px;}#xpTotal b{font-size:42px;}#xpTotal{margin-top:4px;padding-top:3px;padding-bottom:3px;}#level{padding:6px 18px 7px;}#levelNo{height:50px;min-width:50px;font-size:36px;}#levelUp{padding:3px 18px;font-size:20px;}#levelUp:empty{min-height:28px;}.end-buttons{margin-top:9px;}.end-buttons .btn{padding:8px 24px;}#report #standings :is(th,td){line-height:1.25;}}
@media(max-height:620px){#endScreen{padding:4px 0;}.end-buttons .btn{padding:5px 24px;}#endScreen .title{font-size:min(6vw,52px);}#xp.many tr{--h:17px;}#xp h2{line-height:1.2;}#report .stat .v{font-size:32px;}}
@media(prefers-reduced-motion:reduce){#points.bump b,#xp,#xp *{animation:none!important;}}`;
  const num=n=>n.toLocaleString('en-US'),SHOW_MS=1900,LINES=4;
  /* hud: where the points go; report: the end screen's right-hand side; awards: where those go.
   * sound(kind): 'line', 'total' or 'level', as each of them lands. calm(): whether to leave out movement. */
  function create({hud,report,awards,sound,calm,XP}){
    const make=(tag,into,text='',id='')=>{const el=document.createElement(tag);if(id)el.id=id;if(text)el.textContent=text;into?.appendChild(el);return el;};
    make('style',document.head).textContent=CSS;
    const pop=make('div',hud,'','points');pop.setAttribute('aria-hidden','true');
    const box=make('section',report,'','xp');box.setAttribute('aria-label','Match score');const head=make('h2',box,'MATCH SCORE'),gained=make('span',head);
    const table=make('table',box),body=make('tbody',table),totalBox=make('div',box,'','xpTotal');make('span',totalBox,'YOUR XP');const sum=make('b',totalBox);
    const line=make('div',box,'','level'),badge=make('div',line,'','levelNo'),beside=make('div',line),words=make('div',beside,'','levelText'),name=make('b',words),left=make('span',words),bar=make('div',beside,'','xpBar'),fill=make('i',bar),up=make('div',box,'','levelUp');up.setAttribute('role','status');
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Progress to the next level');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');
    badge.setAttribute('aria-hidden','true');for(const w of [600,800])document.fonts?.load(w+' 20px "Saira Condensed"').catch(()=>{}); // before they are first needed
    /** Starts an animation again from its beginning. */
    const again=(el,...names)=>{el.classList.remove(...names);void el.offsetWidth;el.classList.add(names[0]);};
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
      const need=XP.need(level);badge.textContent=level;name.textContent=XP.rankOf(level);name.setAttribute('aria-label',`Level ${level}, ${XP.rankOf(level)}`);left.textContent=`${num(need-Math.floor(k*need+1e-6))} XP to level ${level+1}`;
      fill.style.transform=`scaleX(${k})`;bar.setAttribute('aria-valuenow',String(Math.round(k*100)));
    }
    function raised(level){
      const rank=XP.rankOf(level);up.textContent=rank===XP.rankOf(level-1)?`Level up! Level ${level}`:`Promoted to ${rank}!`;
      again(up,'up');again(badge,'up');again(box,'shake');sound('level');
    }
    /** rows: Tally.breakdown(); change: what Store.add() gave. The large number and the bar start at the XP from before the
     *  match. Each line that lands runs them up by its points, through any new levels, to the XP there is now. */
    const START=700,CLOSING=['finish','win','draw','mission','best'];
    function show(rows,change){
      const mine=++playing,before=change.before.xp,after=change.after.xp,all=after-before,first=XP.levelAt(before).level;let level=first;
      /** The screen with this much of the match's points counted. */
      const draw=points=>{const l=XP.levelAt(before+points);sum.textContent=num(before+points);gained.textContent='+'+num(points);drawLevel(l.level,l.into/l.need);if(l.level>level)raised(level=l.level);};
      up.textContent='';box.className=rows.length>9?'many':'';totalBox.className='';bar.className='';badge.className='';
      const made=rows.map(r=>{const tr=document.createElement('tr'),td=make('td',tr,r.label);if(CLOSING.includes(r.key))tr.className='end';if(r.n)make('em',td,'× '+r.n);make('td',tr,'+'+num(r.points));return tr;});
      body.replaceChildren(...made);
      if(calm()||!all){draw(all);return;}
      const each=Math.min(340,3000/rows.length),slam=START+each*rows.length+200,sums=[0];for(const r of rows)sums.push(sums[sums.length-1]+r.points);
      made.forEach(tr=>tr.classList.add('wait'));draw(0);bar.classList.add('fills');
      const from=performance.now();let lit=0;
      const frame=now=>{
        if(mine!==playing)return;const t=now-from,was=lit;
        for(;lit<rows.length&&t>START+each*lit;lit++){made[lit].classList.remove('wait');made[lit].classList.add('hit');}
        if(lit>was){again(totalBox,'bump');sound('line');} // once, however many lines a slow PC shows at a time
        if(t>slam){draw(all);bar.classList.remove('fills');again(totalBox,'slam','bump');again(box,'shake');sound('total');return;}
        if(lit){const k=Math.max(0,Math.min(1,(t-START-each*(lit-1))/(each*.85)));draw(Math.round(sums[lit-1]+(sums[lit]-sums[lit-1])*k));}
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
