/* Draws muzzle flashes, sparks, dust, chips and the smoke of guns and blasts.
 *
 * Everything is a flat picture turned to face the eye, all in one draw however much there is,
 * and nothing at all is drawn while the yard is quiet. What there is, how big and for how long
 * is the same at every graphics level, because dust can hide a player.
 */
(function(root){
  'use strict';
  /* The pictures: a 4 x 4 sheet, worked out once while the page loads. */
  const SHEET=4,CELL=128;
  const LOOK=Object.freeze({puff:[0,1,2,3],star:[4,5,6,7],tongue:[8,9],glow:[10],chip:[11],streak:[12]});
  const clamp=(v,a,b)=>v<a?a:v>b?b:v,smooth=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v);};
  /* its own dice, so that it never changes what the yard's own ones come up with */
  function dice(seed){return ()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};}
  /** Soft lumps between 0 and 1. */
  function lumps(roll){
    const N=64,grid=Float32Array.from({length:N*N},roll);
    const one=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
      const a=(j&63)*N,b=((j+1)&63)*N,c=i&63,d=(i+1)&63;
      return (grid[a+c]*(1-u)+grid[a+d]*u)*(1-v)+(grid[b+c]*(1-u)+grid[b+d]*u)*v;};
    return (x,y)=>one(x,y)*.5+one(x*2.1+7,y*2.1)*.27+one(x*4.3,y*4.3+9)*.15+one(x*8.7+3,y*8.7)*.08;
  }
  /** Red and green say which way a puff's surface faces, alpha how thick (or how bright) it is. */
  function drawSheet(){
    const W=SHEET*CELL,out=new Uint8Array(W*W*4),h=new Float32Array(CELL*CELL);
    const cell=(n,height,bumpy)=>{
      for(let y=0;y<CELL;y++)for(let x=0;x<CELL;x++)h[y*CELL+x]=height((x+.5)/CELL*2-1,(y+.5)/CELL*2-1);
      const X=(n%SHEET)*CELL,Y=Math.floor(n/SHEET)*CELL;
      for(let y=0;y<CELL;y++)for(let x=0;x<CELL;x++){
        const i=y*CELL+x,o=((Y+y)*W+X+x)*4;
        /* two dots clear all round, or neighbours would bleed in when it is drawn small */
        const rim=x<2||y<2||x>CELL-3||y>CELL-3;
        const dx=bumpy&&!rim?h[i-2]-h[i+2]:0,dy=bumpy&&!rim?h[i-2*CELL]-h[i+2*CELL]:0;
        out[o]=clamp(128+dx*560,0,255);out[o+1]=clamp(128+dy*560,0,255);out[o+2]=255;out[o+3]=rim?0:clamp(h[i],0,1)*255;
      }
    };
    LOOK.puff.forEach(n=>{
      const at=lumps(dice(31+n*977));
      cell(n,(x,y)=>{
        const bend=at(x*1.6+20,y*1.6+20)-.5,r=Math.hypot(x,y),v=at(x*2.6+bend*2.2+9,y*2.6-bend*2.2+9);
        return smooth(0,.62,(1-r*1.04)*1.05+(v-.52)*1.7*smooth(1,.55,r))*(1-smooth(.80,.98,r))*(.45+.75*v);},true);
    });
    LOOK.star.forEach(n=>{
      const roll=dice(500+n*131),at=lumps(dice(900+n)),rays=Array.from({length:5+n%3},(_,i,)=>({a:(i+roll()*.7)/(5+n%3)*Math.PI*2,l:.45+roll()*.5,w:.10+roll()*.13}));
      cell(n,(x,y)=>{
        const r=Math.hypot(x,y),a=Math.atan2(y,x);let b=.95*Math.exp(-r*r*13)+.30*Math.exp(-r*r*4.5);
        for(const k of rays){const t=Math.abs(Math.atan2(Math.sin(a-k.a),Math.cos(a-k.a)))*(.35+r);b+=.75*Math.exp(-(t*t)/(k.w*k.w*.30))*smooth(k.l,k.l*.15,r);}
        return b*(.55+.9*at(x*4+9,y*4+9))*(1-smooth(.72,.97,r));},false);
    });
    /* seen from the side: from the left edge out to the right */
    LOOK.tongue.forEach(n=>{
      const at=lumps(dice(1300+n*17));
      cell(n,(x,y)=>{
        const t=(x+1)/2,wide=.10+.52*Math.sin(Math.min(1,t*1.15)*Math.PI*.80)*(1-t*.45),v=at(t*5+3,y*3+5);
        const e=Math.abs(y+(v-.5)*.5*t)/wide;
        return smooth(1.05,.1,e)*smooth(1,.35,t+(v-.5)*.8)*smooth(0,.05,t)*(.65+.7*v);},false);
    });
    cell(LOOK.glow[0],(x,y)=>{const r=Math.hypot(x,y);return Math.exp(-r*r*5)*(1-smooth(.6,.98,r));},false);
    {const at=lumps(dice(77));cell(LOOK.chip[0],(x,y)=>smooth(.66,.56,Math.hypot(x*.9,y*1.25)+(at(x*2+5,y*2+5)-.5)*.9)*(.55+.6*at(x*4,y*4)),true);}
    cell(LOOK.streak[0],(x,y)=>Math.exp(-y*y*16)*smooth(-1,.55,x)*smooth(1,.75,x),false);
    return {data:out,size:W};
  }

  const VERTEX=fade=>`
    attribute vec4 at; attribute vec4 tint; attribute vec4 how; attribute vec4 along; attribute float hot;
    uniform vec3 sunDir, fogColor; uniform float yard, fogDensity;
    varying vec2 vUv; varying vec4 vTint; varying vec3 vSun; varying vec4 vHow; varying float vHot, vFloor; varying vec4 vAir;
    ${fade}
    void main(){
      /* how: which picture, turned by, 1 if it gives off light, how much has worn away */
      vec4 mv = viewMatrix * vec4(at.xyz, 1.0);
      vec2 c = position.xy, ax = vec2(cos(how.y), sin(how.y));
      vec3 off;
      if (along.w > 0.0){
        /* stretched along the way it flies */
        vec3 v = (viewMatrix * vec4(along.xyz, 0.0)).xyz, side = cross(v, mv.xyz);
        side = normalize(side + vec3(1e-5, 0.0, 0.0));
        off = v*along.w*c.x + side*at.w*c.y;
        /* seen end on it would vanish */
        ax = vec2(1.0, 0.0);
        off += (1.0-min(1.0, length(cross(v, normalize(mv.xyz)))*along.w/max(at.w,1e-4))) * vec3(c.x*at.w, 0.0, 0.0);
      } else off = vec3(ax.x*c.x-ax.y*c.y, ax.y*c.x+ax.x*c.y, 0.0)*at.w;
      mv.xyz += off;
      vec3 sun = (viewMatrix * vec4(sunDir, 0.0)).xyz;
      vSun = vec3(dot(sun.xy, ax), dot(sun.xy, vec2(-ax.y, ax.x)), sun.z);
      vUv = (vec2(mod(how.x, ${SHEET}.0), floor(how.x/${SHEET}.0)) + c + 0.5) / ${SHEET}.0;
      vTint = tint; vTint.a *= smokeThrough(mv.xyz);
      /* fades just in front of the eye, so that nobody is blinded by a puff they walk through */
      if (yard > 0.5) vTint.a *= smoothstep(0.12, 0.35+at.w*0.7, -mv.z);
      /* and into the ground, instead of ending in a straight line there */
      float up = at.y + dot(off, (viewMatrix * vec4(0.0,1.0,0.0,0.0)).xyz);
      vFloor = yard > 0.5 && how.z < 0.5 && along.w <= 0.0 ? up/(0.02+at.w*0.22) : 1.0;
      float f = fogDensity*mv.z*yard; vAir = vec4(fogColor, 1.0-exp(-f*f));
      vHow = how; vHot = hot;
      gl_Position = projectionMatrix * mv;
    }`;
  const FRAGMENT=`
    uniform sampler2D sheet;
    varying vec2 vUv; varying vec4 vTint; varying vec3 vSun; varying vec4 vHow; varying float vHot, vFloor; varying vec4 vAir;
    void main(){
      vec4 t = texture2D(sheet, vUv);
      if (vHow.z > 0.5){
        /* white hot where it is brightest, and its own colour towards the edge */
        float b = t.a*vTint.a*(1.0-vAir.a);
        gl_FragColor = vec4(vTint.rgb*b*mix(vec3(1.0,0.62,0.38), vec3(1.0), smoothstep(0.15,0.75,t.a))*(0.6+1.1*t.a), 0.0);
        return;
      }
      /* wears away from its thin parts first, which leaves wisps */
      float a = smoothstep(vHow.w*0.62, vHow.w*0.62+0.55, t.a) * vTint.a * clamp(vFloor, 0.0, 1.0);
      if (a < 0.003) discard;
      vec2 n = t.rg*2.0-1.0;
      float lit = clamp(0.5+0.5*dot(vec3(n, sqrt(max(0.05, 1.0-dot(n,n)))), vSun), 0.0, 1.0);
      vec3 col = vTint.rgb*(vec3(0.34,0.38,0.44) + vec3(1.0,0.86,0.66)*lit*lit*0.95);
      col = mix(col, vAir.rgb, vAir.a) + vec3(5.5,1.75,0.34)*vHot*t.a*t.a;
      gl_FragColor = vec4(col*a, a);
    }`;

  /** lightAt(x,y,z): on a map without daylight, how light and what colour it is there. Puffs and chips take it on as they appear.
   *  How a scene's effects are kept. yard: the world, with a floor, wind and haze; otherwise the gun in your hands. */
  function create({THREE,smoke,scene,camera,sunDir,sheet,most=900,yard=true,wind={x:.42,z:-.26},lightAt=null}){
    const S=17,data=new Float32Array(most*S),buffer=new THREE.InstancedInterleavedBuffer(data,S,1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    const geo=new THREE.InstancedBufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3));
    geo.setIndex([0,1,2,0,2,3]);
    [['at',4,0],['tint',4,4],['how',4,8],['along',4,12],['hot',1,16]].forEach(([n,size,o])=>geo.setAttribute(n,new THREE.InterleavedBufferAttribute(buffer,size,o)));
    geo.instanceCount=1;                       // one with no size, so that the shader is built before the first shot
    const mat=new THREE.ShaderMaterial({vertexShader:VERTEX(smoke.FADE),fragmentShader:FRAGMENT,
      uniforms:{...smoke.uniforms(),sheet:{value:sheet},sunDir:{value:sunDir},yard:{value:yard?1:0},
        fogColor:{value:scene.fog?scene.fog.color:new THREE.Color(0)},fogDensity:{value:scene.fog?scene.fog.density:0}},
      transparent:true,depthWrite:false,side:THREE.DoubleSide,
      /* light is added and smoke covers, both in the same draw */
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor});
    const mesh=new THREE.Mesh(geo,mat);mesh.frustumCulled=false;mesh.renderOrder=5;mesh.matrixAutoUpdate=false;scene.add(mesh);
    const all=Array.from({length:most},()=>({life:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,far:0}));
    const order=[];let head=0,count=0;
    const farther=(a,b)=>b.far-a.far;
    /** See the calls for examples. color is linear light; hot makes a puff glow like fire and then cool. */
    function spawn(x,y,z,vx,vy,vz,o){
      const p=all[head];head=(head+1)%most;
      p.x=x;p.y=y;p.z=z;p.vx=vx;p.vy=vy;p.vz=vz;p.life=p.max=o.life;p.color=o.color;
      if(lightAt&&!o.light){const l=lightAt(x,y,z);p.color=[0,1,2].map(i=>o.color[i]*l[i]);}
      p.size=o.size;p.grow=o.grow||0;p.alpha=o.alpha===undefined?1:o.alpha;p.drag=o.drag===undefined?2.4:o.drag;p.grav=o.grav===undefined?-9:o.grav;
      p.light=!!o.light;p.look=o.look===undefined?LOOK.puff[Math.random()*4|0]:o.look;p.turn=o.turn===undefined?Math.random()*6.283:o.turn;p.spin=o.spin||0;
      p.stretch=o.stretch||0;p.hot=o.hot||0;p.follow=!!o.follow;p.bounce=o.bounce===undefined?.28:o.bounce;p.drift=o.drift||0;
      /* not aged in the frame it appears in: the briefest would lose a third of their time */
      p.fresh=true;
      return p;
    }
    function update(dt){
      count=0;
      const e=camera.matrixWorldInverse.elements;
      for(const p of all){
        if(p.life<=0)continue;
        if(p.fresh)p.fresh=false;
        else{
          if((p.life-=dt)<=0)continue;
          const k=Math.exp(-p.drag*dt),wx=wind.x*p.drift,wz=wind.z*p.drift;
          p.vx=wx+(p.vx-wx)*k;p.vz=wz+(p.vz-wz)*k;p.vy=p.vy*k+p.grav*dt;
          p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.turn+=p.spin*dt;
          if(yard&&p.y<.02&&p.vy<0){p.y=.02;p.vy*=-p.bounce;p.vx*=.6;p.vz*=.6;p.spin*=.5;}
        }
        p.far=-(e[2]*p.x+e[6]*p.y+e[10]*p.z+e[14]);
        order[count++]=p;
      }
      order.length=count;
      mesh.visible=count>0;
      if(!count)return;
      order.sort(farther);
      for(let i=0,o=0;i<count;i++,o+=S){
        const p=order[i],t=p.life/p.max,gone=1-t;
        data[o]=p.x;data[o+1]=p.y;data[o+2]=p.z;
        /* quick at first, then slower, as air stops it */
        data[o+3]=p.size+p.grow*(p.light?gone:1-(1-gone)*(1-gone));
        data[o+4]=p.color[0];data[o+5]=p.color[1];data[o+6]=p.color[2];
        data[o+7]=p.alpha*(t>.7?1:t/.7);
        data[o+8]=p.look;data[o+9]=p.turn;data[o+10]=p.light?1:0;data[o+11]=gone;
        const v=p.stretch?Math.hypot(p.vx,p.vy,p.vz):0;
        if(v>1e-4){data[o+12]=p.vx/v;data[o+13]=p.vy/v;data[o+14]=p.vz/v;data[o+15]=p.stretch<0?-p.stretch:Math.max(p.size,v*p.stretch);}
        else data[o+12]=data[o+13]=data[o+14]=data[o+15]=0;
        const h=1-gone*3.2;data[o+16]=h>0?p.hot*h*h:0;
      }
      geo.instanceCount=count;
      buffer.updateRange.offset=0;buffer.updateRange.count=count*S;buffer.needsUpdate=true;
    }
    /** Moves everything that belongs to the muzzle along with it. */
    function carry(dx,dy,dz){for(const p of all)if(p.follow&&p.life>0){p.x+=dx;p.y+=dy;p.z+=dz;}}
    function clear(){for(const p of all)p.life=0;}
    return {spawn,update,carry,clear,mesh,data,get count(){return count;}};
  }
  function makeSheet(THREE){
    const s=drawSheet(),t=new THREE.DataTexture(s.data,s.size,s.size,THREE.RGBAFormat);
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
  }
  root.IronholdEffects=Object.freeze({create,makeSheet,drawSheet,LOOK});
})(typeof window!=='undefined'?window:globalThis);
