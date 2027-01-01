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
  const balls=new Float32Array(MOST*4),thick=new Float32Array(MOST*2),hue=new Float32Array(MOST*3).fill(1),count=new Float32Array(2);   // count: how many clouds, and the time for the haze
  const uniforms=()=>({smokes:{value:balls},smokeK:{value:thick},smokeC:{value:hue},smokeN:{value:count}});
  /* `to` is the dot, seen from the eye. smokeOver() returns the smoke's colour and how much of
   * what is behind still shows. */
  const GLSL=`
  uniform vec4 smokes[${MOST}]; uniform vec2 smokeK[${MOST}]; uniform vec3 smokeC[${MOST}]; uniform float smokeN[2];
  /* smooth lumps between -1 and 1, about as many above nought as below; far cheaper than looking up random corners */
  float smokeLump(vec3 p){ return dot(sin(p), cos(p.yzx*1.27))*0.55; }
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
  /* The billows roll slowly with the cloud's age, which is the same on every PC. They only change
     its colour, and thin its rim where it is nearly clear anyway. They are worked out where the
     view enters the cloud, so that it looks round and turns as you walk past, and lit by the sun. */
  const OVER=FADE+`
  vec4 smokeOver(vec3 to){
    float all = 0.0; vec3 lit = vec3(0.0), p;
    if (smokeN[0] > 0.5) for (int i=0; i<${MOST}; i++) if (float(i) < smokeN[0]){
      float s = smokeIn(i, to, p); if (s < 0.004) continue;
      vec4 b = smokes[i]; float R = b.w, t = smokeK[i].y, far = length(to); vec3 d = to/far;
      float mid = dot(b.xyz,d), off = dot(b.xyz,b.xyz)-mid*mid;
      vec3 q = (d*min(max(mid-sqrt(max(R*R-off,0.0)), 0.8), far)-b.xyz)*mat3(viewMatrix);
      vec3 w = q*2.5+vec3(0.0,-t*0.55,float(i)*7.0); w += 0.8*sin(w.zxy*0.8+t*0.12);
      vec3 sun = vec3(-0.686,0.520,0.509);
      float big = smokeLump(w), fine = smokeLump(w.zxy*2.1+big*0.8+vec3(t*0.14,0.0,1.0)), tiny = smokeLump(w.yzx*4.7+fine-vec3(0.0,t*0.2,2.0));
      float n = big*0.60+fine*0.32+tiny*0.16;
      /* a lump that falls away towards the sun is lit, one behind another is not */
      float slope = big-smokeLump(w+sun*0.55), side = dot(q,sun)/R;
      s *= mix(1.0, smoothstep(0.10,0.62,0.5+0.42*n), smoothstep(0.62,0.98,length(p)/R));
      float sunny = clamp(0.40+0.36*side+0.42*slope+0.42*n, 0.0, 1.0);
      lit += s*smokeC[i]*(vec3(0.150,0.163,0.186)+vec3(0.38,0.350,0.305)*sunny*sunny*(3.0-2.0*sunny)); all += s;
    }
    if (all <= 0.0) return vec4(0.0,0.0,0.0,1.0);
    return vec4(lit/all, exp(-all));
  }`;
  const HAZE=`
  /* Haze that drifts through the yard with the wind: how much more or less of it there is on the way
     to this dot than usual, and a little more low over the ground. It is part of the fog, so nobody
     sees further by turning graphics down. */
  float hazeDrift(float haze){
    if (fogDepth < 9.0) return haze;           // most of the picture: there is next to none so near
    vec3 d = smokeAt*mat3(viewMatrix); float t = smokeN[1], y = max(cameraPosition.y+d.y, 0.0);
    vec2 g = (cameraPosition.xz+d.xz*0.6)*0.16-vec2(0.067,-0.042)*t;
    float n = sin(g.x+1.4*sin(g.y*0.8+t*0.05)+g.y*0.35)*min(1.0, fogDepth*0.05-0.45);
    return haze*(1.0+0.5*n)+0.11*(1.0+0.9*n)*smoothstep(9.0, 36.0, fogDepth)/(1.0+y*y*1.6);
  }`;
  /** Adds smoke to everything three.js draws with fog. Before any material is used. */
  function install(THREE){
    const C=THREE.ShaderChunk,air=C.fog_fragment.replace('gl_FragColor.rgb = mix','fogFactor = hazeDrift( fogFactor );\n\tgl_FragColor.rgb = mix');
    C.fog_pars_vertex=C.fog_pars_vertex.replace('varying float fogDepth;','varying float fogDepth; varying vec3 smokeAt;');
    C.fog_vertex=C.fog_vertex.replace('fogDepth = - mvPosition.z;','fogDepth = - mvPosition.z; smokeAt = mvPosition.xyz;');
    C.fog_pars_fragment=C.fog_pars_fragment.replace('varying float fogDepth;','varying float fogDepth; varying vec3 smokeAt;'+OVER+HAZE);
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
  /** Before drawing: the clouds, from Items.clouds(), as this camera sees them, and the time in seconds.
      lightAt(x,y,z), on a map without daylight: how light and what colour it is there against the yard. */
  function update(list,camera,time=0,lightAt=null){
    count[1]=time;
    count[0]=Math.min(MOST,list.length);
    if(!count[0])return;
    camera.updateMatrixWorld();
    const e=camera.matrixWorldInverse.elements;
    for(let i=0;i<count[0];i++){
      const c=list[i];
      for(let k=0;k<3;k++)balls[i*4+k]=e[k]*c.x+e[4+k]*c.y+e[8+k]*c.z+e[12+k];
      balls[i*4+3]=c.radius;thick[i*2]=c.density;thick[i*2+1]=c.age/60;if(lightAt)hue.set(lightAt(c.x,c.y+.6,c.z),i*3);
    }
  }
  root.IronholdSmoke=Object.freeze({install,fades,noHaze,update,uniforms,FADE,OVER});
})(window);
