/* Draws the smoke of smoke grenades.
 *
 * Every dot of every surface works out how much smoke lies between it and the eye, by the
 * same sum as smokeBetween() in items.js. So what a player can't see through is what the
 * match says is hidden, at every graphics level, and there are no sprites to leave out.
 * With no smoke in the yard it is one comparison a dot.
 */
(function(root){
  'use strict';
  const Items=root.IronholdItems,MOST=Items.CLOUD.most;
  /* Shared by every material: three.js keeps these arrays, and only copies what is in them. */
  const balls=new Float32Array(MOST*4),thick=new Float32Array(MOST*2),count=new Float32Array(1);
  const uniforms=()=>({smokes:{value:balls},smokeK:{value:thick},smokeN:{value:count}});
  /* `to` is the dot, seen from the eye. smokeOver() returns the smoke's colour and how much of
   * what is behind still shows. */
  const GLSL=`
  uniform vec4 smokes[${MOST}]; uniform vec2 smokeK[${MOST}]; uniform float smokeN[1];
  float smokeHash(vec3 p){ p = fract(p*0.3183099+vec3(0.71,0.113,0.419)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float smokeNoise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(smokeHash(i),smokeHash(i+vec3(1,0,0)),f.x),mix(smokeHash(i+vec3(0,1,0)),smokeHash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(smokeHash(i+vec3(0,0,1)),smokeHash(i+vec3(1,0,1)),f.x),mix(smokeHash(i+vec3(0,1,1)),smokeHash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  /* one cloud: how much of it lies on the way */
  float smokeIn(int i, vec3 to, out vec3 nearest){
    vec4 s = smokes[i]; float far = length(to); vec3 d = to/far;
    float mid = dot(s.xyz,d), off = dot(s.xyz,s.xyz)-mid*mid, R2 = s.w*s.w;
    nearest = d*max(mid,0.0)-s.xyz;
    if (off >= R2) return 0.0;
    float h = sqrt(R2-off), u = max(mid-h,0.0)-mid, v = min(mid+h,far)-mid;
    return v > u ? smokeK[i].x*((1.0-off/R2)*(v-u)-(v*v*v-u*u*u)/(3.0*R2)) : 0.0;
  }`;
  /** For things that are lit up or see-through: only how much still shows. */
  const FADE=GLSL+`
  float smokeThrough(vec3 to){
    float sum = 0.0; vec3 p;
    if (smokeN[0] > 0.5) for (int i=0; i<${MOST}; i++) if (float(i) < smokeN[0]) sum += smokeIn(i, to, p);
    return exp(-sum);
  }`;
  /* The billows turn slowly with the cloud's age, which is the same on every PC. They only change
     its colour, and thin its rim where it is nearly clear anyway. */
  const OVER=FADE+`
  vec4 smokeOver(vec3 to){
    float all = 0.0, lit = 0.0; vec3 p;
    if (smokeN[0] > 0.5) for (int i=0; i<${MOST}; i++) if (float(i) < smokeN[0]){
      float s = smokeIn(i, to, p); if (s < 0.004) continue;
      float R = smokes[i].w, t = smokeK[i].y; vec3 q = p*mat3(viewMatrix);
      vec3 w = q*0.95+vec3(0.0,-t*0.22,float(i)*7.0);
      float n = smokeNoise(w+0.7*smokeNoise(w*0.8+t*0.05))*0.62+smokeNoise(w*2.3+vec3(t*0.09,0.0,0.0))*0.38;
      s *= mix(1.0, smoothstep(0.10,0.62,n), smoothstep(0.62,0.98,length(p)/R));
      lit += s*(0.72+0.95*(n-0.5)+0.17*clamp(q.y/R,-1.0,1.0)); all += s;
    }
    if (all <= 0.0) return vec4(0.0,0.0,0.0,1.0);
    return vec4(vec3(0.49,0.485,0.47)*(lit/all), exp(-all));
  }`;
  /** Adds smoke to everything three.js draws with fog. Before any material is used. */
  function install(THREE){
    const C=THREE.ShaderChunk,air=C.fog_fragment;
    C.fog_pars_vertex=C.fog_pars_vertex.replace('varying float fogDepth;','varying float fogDepth; varying vec3 smokeAt;');
    C.fog_vertex=C.fog_vertex.replace('fogDepth = - mvPosition.z;','fogDepth = - mvPosition.z; smokeAt = mvPosition.xyz;');
    C.fog_pars_fragment=C.fog_pars_fragment.replace('varying float fogDepth;','varying float fogDepth; varying vec3 smokeAt;'+OVER);
    C.fog_fragment=`#ifdef USE_FOG
      #ifndef CLEAR_AIR
        ${air.replace(/^#ifdef USE_FOG|#endif$/g,'')}
      #endif
      #ifdef SMOKE_FADE
        gl_FragColor.a *= smokeThrough(smokeAt);
      #else
        if (smokeN[0] > 0.5){ vec4 smoke = smokeOver(smokeAt); gl_FragColor.rgb = mix(smoke.rgb, gl_FragColor.rgb, smoke.a); }
      #endif
    #endif`;
    for(const k in THREE.ShaderLib)if(THREE.ShaderLib[k].uniforms.fogColor)Object.assign(THREE.ShaderLib[k].uniforms,uniforms());
  }
  /** A light, a sign or the like: fades out behind smoke instead of taking on its colour. */
  function fades(material){
    material.defines={...material.defines,SMOKE_FADE:'',...(material.fog?{}:{CLEAR_AIR:''})};material.fog=true;return material;
  }
  /** Something too far off for the yard's haze, but not for smoke. */
  function noHaze(material){material.defines={...material.defines,CLEAR_AIR:''};material.fog=true;return material;}
  /** Before drawing: the clouds, from Items.clouds(), as this camera sees them. */
  function update(list,camera){
    count[0]=Math.min(MOST,list.length);
    if(!count[0])return;
    camera.updateMatrixWorld();
    const e=camera.matrixWorldInverse.elements;
    for(let i=0;i<count[0];i++){
      const c=list[i];
      for(let k=0;k<3;k++)balls[i*4+k]=e[k]*c.x+e[4+k]*c.y+e[8+k]*c.z+e[12+k];
      balls[i*4+3]=c.radius;thick[i*2]=c.density;thick[i*2+1]=c.age/60;
    }
  }
  root.IronholdSmoke=Object.freeze({install,fades,noHaze,update,uniforms,FADE,OVER});
})(window);
