/* Bare rusty steel: pipes, gas bottles and scrap. One scan (Poly Haven's rust_coarse_01, CC0), laid on
   from three sides by where it is in the yard, so no two pipes match and round ones have no seam. */
HIGH.add('rust', {
  pictures:{rust:{aniso:8, flat:'#3a2a20'}, rust_n:{srgb:false, aniso:2, flat:'#8080ff'}},
  look:(m, t) => ({
    map:t.rust, normalMap:t.rust_n, roughness:.86, replacesPatch:true,
    patch(sh){
      sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 rN = normalize(vHiDir), rW = pow(abs(rN), vec3(4.0)); rW /= rW.x+rW.y+rW.z;
        vec3 rAt = vHiPos/1.5+vec3(.31,.17,.53);
        vec3 rCol = mapTexelToLinear(texture2D(map, rAt.zy)).rgb*rW.x + mapTexelToLinear(texture2D(map, rAt.xz)).rgb*rW.y
                  + mapTexelToLinear(texture2D(map, rAt.xy)).rgb*rW.z;
        float rBig = hiNoise(vHiPos.xz*1.7+vHiPos.y*2.3);
        rCol = mix(vec3(dot(rCol, vec3(.3,.5,.2))), rCol, .74)*(.80+.40*rBig);                 // old rust, not fresh
        rCol = mix(rCol, vec3(.105,.088,.066)*.8, .35*(1.0-smoothstep(.0, .16, vHiPos.y)));   // ground dirt
        diffuseColor.rgb = rCol;`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
        { vec2 a = texture2D(normalMap, rAt.zy).xy*2.0-1.0, b = texture2D(normalMap, rAt.xz).xy*2.0-1.0, c = texture2D(normalMap, rAt.xy).xy*2.0-1.0;
          vec3 n = normalize(rN + vec3(0,a.y,a.x)*rW.x + vec3(b.x,0,b.y)*rW.y + vec3(c.xy,0)*rW.z);
          normal = normalize((viewMatrix*vec4(n, 0.0)).xyz); }
        #endif`);
    }
  })
});
