/* What a mode of its own puts on the screen: circles and objects in the world, markers that
 * show through walls, a line under the score, and short announcements. The mode only says what
 * to show (hud() and news() in mode-<id>.js); this draws it, the same way for all of them.
 */
(function(root){
  'use strict';
  const COLORS={us:[0x2f9bff,'#4bb4ff'],them:[0xff2a1c,'#ff6a5e'],both:[0xffb340,'#ffc266'],'':[0xe8eef2,'#f2f5f7']};
  const CSS=`#modeLine{margin-top:7px;font-size:11px;font-weight:700;letter-spacing:.14em;white-space:nowrap;color:#f2f5f7;text-shadow:0 1px 5px #000,0 0 2px #000;}
#modeMarks{position:absolute;inset:0;overflow:hidden;pointer-events:none;}
.modeMark{position:absolute;left:0;top:0;text-align:center;font-weight:800;font-size:20px;line-height:1;text-shadow:0 0 3px #000,0 1px 6px #000;will-change:transform;}
.modeMark i{font-style:normal;display:block;}.modeMark small{display:block;margin-top:3px;font-size:11px;font-weight:700;letter-spacing:.04em;color:#fff;}
.modeMark.pulse i{animation:modePulse .8s ease-in-out infinite alternate;}@keyframes modePulse{to{transform:scale(1.35);}}
@media (prefers-reduced-motion:reduce){.modeMark.pulse i{animation:none;}}
#modeBar{position:absolute;left:50%;bottom:37%;transform:translateX(-50%);min-width:220px;text-align:center;font-size:12px;font-weight:700;letter-spacing:.14em;color:#fff3d6;text-shadow:0 1px 3px #000;white-space:nowrap;display:none;padding:7px 12px;background:rgba(8,12,16,.55);}
#modeBar.on{display:block;}#modeBar b{display:none;height:5px;margin-top:6px;background:rgba(255,255,255,.2);}#modeBar.busy b{display:block;}#modeBar u{display:block;height:100%;background:#ffb340;transform-origin:left;}`;
  /* THREE, scene, camera: the page's. hud: the element everything on screen is in; top: the one with the score.
   * useKey(): what to call the key for a mode's own action. say({text,detail,bad,sound,at}) announces. */
  function create({THREE,scene,camera,hud,top,logic,useKey,say}){
    const make=(tag,id,into)=>{const el=document.createElement(tag);if(id)el.id=id;into.appendChild(el);return el;};
    make('style','',document.head).textContent=CSS;
    const line=make('div','modeLine',top),layer=make('div','modeMarks',hud),bar=make('div','modeBar',hud),barText=make('span','',bar),fill=make('u','',make('b','',bar));
    const rings=[],objects=new Map(),marks=new Map(),at=new THREE.Vector3();
    let before=null,now=null,shown=null,said='';
    const text=(el,t)=>{if(el.__t!==t)el.textContent=el.__t=t;};

    /* ---- in the world ---- */
    const edge=new THREE.RingGeometry(.955,1,64).rotateX(-Math.PI/2),wall=new THREE.CylinderGeometry(1,1,1,48,1,true).translate(0,.5,0);
    { // the wall fades out upwards
      const p=wall.attributes.position,c=new Float32Array(p.count*3);for(let i=0;i<p.count;i++)c.fill(p.getY(i)>.5?0:1,i*3,i*3+3);
      wall.setAttribute('color',new THREE.BufferAttribute(c,3));
    }
    function ring(i){
      if(rings[i])return rings[i];
      const g=new THREE.Group(),flat=new THREE.Mesh(edge,new THREE.MeshBasicMaterial({transparent:true,opacity:.85,depthWrite:false})),
        glow=new THREE.Mesh(wall,new THREE.MeshBasicMaterial({transparent:true,opacity:.34,depthWrite:false,side:THREE.DoubleSide,vertexColors:true,blending:THREE.AdditiveBlending}));
      glow.scale.y=1.1;g.add(flat,glow);g.renderOrder=3;scene.add(g);return rings[i]={g,flat,glow};
    }
    const mat=(color,roughness=.6,metalness=0)=>new THREE.MeshStandardMaterial({color:new THREE.Color(color).convertSRGBToLinear(),roughness,metalness});
    const SHAPES={
      case(){
        const g=new THREE.Group(),put=(w,h,d,m,x,y,z)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);return o;};
        const shell=mat(0x8d949a,.42,.3),trim=mat(0x2b2f33,.5,.2),brass=mat(0xc9a14a,.35,.4);
        put(.52,.36,.13,shell,0,.19,0);put(.53,.018,.136,trim,0,.27,0);for(const x of [-.25,.25])for(const y of [.03,.35])put(.05,.05,.14,trim,x,y,0);
        for(const x of [-.14,.14])put(.05,.05,.012,brass,x,.275,.07);
        put(.16,.022,.03,trim,0,.425,0);for(const x of [-.075,.075])put(.02,.06,.03,trim,x,.395,0);
        return g;
      },
      charge(){
        const g=new THREE.Group(),put=(w,h,d,m,x,y,z)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);return o;};
        const block=mat(0xb9a67c,.8),tape=mat(0x24272a,.7),box=mat(0x3b4a3a,.6,.1);
        for(const x of [-.12,0,.12])put(.11,.1,.34,block,x,.05,0);for(const z of [-.1,.1])put(.38,.108,.035,tape,0,.052,z);
        put(.17,.07,.12,box,0,.135,0);const lamp=new THREE.Mesh(new THREE.SphereGeometry(.022,12,8),new THREE.MeshBasicMaterial({color:0x330000}));lamp.position.set(.05,.18,0);g.add(lamp);g.userData.lamp=lamp;
        return g;
      }
    };
    function draw(h,t){
      const list=h?.rings||[];
      list.forEach((r,i)=>{const o=ring(i),color=COLORS[r.tone||''][0];o.g.visible=true;o.g.position.set(r.x,r.y+.035,r.z);o.g.scale.set(r.r,1,r.r);o.flat.material.color.setHex(color);o.glow.material.color.setHex(color);});
      for(let i=list.length;i<rings.length;i++)rings[i].g.visible=false;
      const used=new Set();
      for(const o of h?.objects||[]){
        used.add(o.key);let g=objects.get(o.key);
        if(!g){g=SHAPES[o.kind]();scene.add(g);objects.set(o.key,g);}
        g.position.set(o.x,o.y,o.z);g.rotation.y=o.yaw??.6;
        // The lamp blinks faster as the time runs out.
        if(g.userData.lamp)g.userData.lamp.material.color.setHex(o.on&&t%(o.left<600?.3:o.left<1200?.6:1)<.12?0xff3020:0x330000);
      }
      for(const [key,g] of objects)if(!used.has(key)){scene.remove(g);g.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});objects.delete(key);}
    }

    /* ---- on the screen ---- */
    function drawMarks(h,where,eye){
      const w=innerWidth,tall=innerHeight,used=new Set(),side=44,below=Math.max(70,tall*.1),above=Math.max(140,tall*.18);
      for(const m of h?.marks||[]){
        const p=m.player?where(m.player):m;if(!p||Math.hypot(p.x-eye.x,p.z-eye.z)<3.2)continue; // standing in it
        used.add(m.key);let el=marks.get(m.key);
        if(!el){el=document.createElement('div');el.className='modeMark';el.append(document.createElement('i'),document.createElement('small'));layer.appendChild(el);marks.set(m.key,el);}
        at.set(p.x,p.y+(m.up||0),p.z).applyMatrix4(camera.matrixWorldInverse);
        const behind=at.z>-.1;if(behind)at.z=-.1;
        at.applyMatrix4(camera.projectionMatrix);
        let x=(at.x+1)/2*w,y=(1-at.y)/2*tall;
        if(behind){x=at.x>=0?w-side:side;y=tall*.62;}        // somewhere behind: at the nearer edge
        x=Math.max(side,Math.min(w-side,x));y=Math.max(above,Math.min(tall-below,y));
        el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
        // Out of the way of the sights.
        el.style.opacity=Math.hypot(x-w/2,y-tall/2)<60?.35:.95;el.style.color=COLORS[m.tone||''][1];
        el.classList.toggle('pulse',!!m.pulse);text(el.firstChild,m.icon);text(el.lastChild,m.label||Math.round(Math.hypot(p.x-eye.x,p.z-eye.z))+' m');
      }
      for(const [key,el] of marks)if(!used.has(key)){el.remove();marks.delete(key);}
    }
    function drawText(h){
      text(line,h?.line||'');line.style.color=COLORS[h?.tone||''][1];
      const key=h?.use&&useKey(),b=h?.bar?.show!==false&&h?.bar;
      bar.classList.toggle('on',!!(b||h?.use));bar.classList.toggle('busy',!!b);
      if(b){text(barText,b.text);fill.style.transform=`scaleX(${Math.min(1,b.k)})`;}else if(h?.use)text(barText,key?`HOLD ${key} TO ${h.use}`:`NO KEY SET TO ${h.use}`);
    }
    return {
      /** view: what the mode's hud() is given; t: seconds. */
      frame(view,t){
        if(!view?.play){this.clear();return;}
        // Whoever hosts soldiers looks at the match itself, which changes in place, so compare what it says.
        now=view.play;const text=JSON.stringify(now);
        if(text!==said){
          said=text;const copy=JSON.parse(text);
          if(view.state==='playing')for(const n of logic.news?.(before,copy,view)||[])say(n);
          if(view.state==='playing')before=copy;
        }
        shown=logic.hud?.(now,view)||{};draw(shown,t);drawText(shown);
      },
      /** After the camera has moved, or the markers trail behind it. where(id): where a player is drawn; eye: the camera's place. */
      marks(where,eye){drawMarks(shown,where,eye);},
      /** What the mode last asked to show. */
      get shown(){return shown;},
      clear(){before=now=shown=null;said='';draw(null,0);drawMarks(null);drawText(null);}
    };
  }
  root.IronholdModeView={create,COLORS};
})(window);
