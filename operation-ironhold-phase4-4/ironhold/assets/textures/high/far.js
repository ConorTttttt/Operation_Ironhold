/* The district beyond the fence, seen through haze from 50 to 150 m away. No pictures:
   cladding, doors, windows, bands and containers are laid on by position, every line
   fading out before it is thinner than a dot. Buildings share one mesh per colour, so the
   corners tell what a surface belongs to: containers stand at fixed heights, and flat
   sides have whole-number picture corners where round ones don't. */
HIGH.add('far', {
  pictures:{},
  look:m => m.name==='far_ground' ? {key:'-ground', patch(sh){
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      { vec2 p = vHiPos.xz, w = fwidth(p);
        float px = max(w.x, w.y), ring = max(abs(p.x), abs(p.y));               // metres out from the yard's middle
        float side = abs(p.x) > abs(p.y) ? p.y : p.x;
        float seen = exp(-px*0.25), fine = exp(-px*1.1);
        float big = hiNoise(p*0.045 + 7.0), mid = mix(0.5, hiNoise(p*0.21 + 3.0), seen), small = mix(0.5, hiNoise(p*1.1), fine);
        /* a service road round the yard, then gravel and weeds, then the old hardstanding */
        float wander = 2.6*(mid - 0.5) + 0.8*(small - 0.5), soft = 0.4 + px;
        float road = smoothstep(41.0 - soft, 41.0 + soft, ring + wander*0.4)*(1.0 - smoothstep(49.5 - soft, 49.5 + soft, ring + wander*0.4));
        float yard = smoothstep(62.0 - soft, 68.0 + soft, ring + wander*3.0);
        vec3 gravel = mix(vec3(1.22, 1.14, 0.98), vec3(0.92, 0.88, 0.80), small);
        float weed = smoothstep(0.50, 0.72, mid*0.55 + big*0.35 + small*0.22)*(1.0 - 0.6*yard);
        vec3 c = mix(gravel, vec3(0.72, 0.76, 0.52), weed*0.7);
        c = mix(c, mix(vec3(0.84, 0.85, 0.88), vec3(1.10, 1.08, 1.04), big*0.6 + small*0.4), max(road, yard*0.7));
        /* wheel tracks: two darker pairs along the road, one worn through the gravel */
        vec2 lane = abs(abs(vec2(ring - 45.3, ring - 55.5 - 3.0*sin(side*0.06))) - vec2(1.9, 0.9));
        vec2 rut = (1.0 - smoothstep(vec2(0.25), vec2(0.7 + px), lane))/(1.0 + px*1.5);
        c *= 1.0 - 0.20*rut.x*road;
        c = mix(c, vec3(0.80, 0.74, 0.64), 0.6*rut.y*(1.0 - road)*(1.0 - yard));
        /* dark patches and puddles, never sharp */
        c *= 1.0 - 0.22*smoothstep(0.60, 0.80, big*0.5 + mid*0.5);
        diffuseColor.rgb *= mix(vec3(1.0), c, 0.95); }`);
  }} : {
    key:'-'+m.name,
    vertexHead:'varying vec4 vFar;\n',
    vertex:`{ float up = vHiPos.y;
      vec2 corner = abs(fract(uv + 0.5) - 0.5);
      float tier = min(abs(fract((up - 0.02)/2.85 + 0.5) - 0.5), abs(fract((up - 2.82)/2.85 + 0.5) - 0.5));
      vFar = vec4(uv, 1.0 - step(0.001, corner.x + corner.y), step(tier, 0.002)*step(up, 8.6)); }`,
    patch(sh){
      const what = m.name.slice(4), sheds = what==='hull' || what==='pale';
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFar;\n'+
        /* a repeating stripe, `part` of it filled, going over to its average when finer than a dot */
        `float farBars(float at, float part, float w){ float d = abs(fract(at) - 0.5)*2.0;
          return mix(1.0 - smoothstep(part - w*2.0, part + w*2.0 + 0.0001, d), part, smoothstep(0.3, 0.8, w)); }
        float farLine(float at, float half_, float w){ return clamp((half_ + w*0.5 - abs(at))/w, 0.0, 1.0)*min(1.0, 2.0*half_/w); }`)
      .replace('#include <map_fragment>', `
        { vec3 n = normalize(vHiDir), c = vec3(1.0);
          float up = vHiPos.y, along = dot(vHiPos.xz, vec2(n.z, -n.x)), wall = step(abs(n.y), 0.5);
          float wA = fwidth(along) + 0.001, wU = fwidth(up) + 0.001, flat_ = step(0.999, vFar.z);
          float mist = hiNoise(vec2(along*0.16, up*0.22) + 5.0), streak = mix(0.5, hiNoise(vec2(along*1.3, up*0.13)), exp(-wA));
          if (vFar.w > 0.99 && flat_ > 0.5){
            /* a container: its own faded paint, corrugated, framed */
            float tier = floor(up/2.85), who = fract(abs(n.x*n.z)*37.0 + tier*0.381);
            float t = abs(who - 0.5)*2.0;
            vec3 paint = mix(mix(vec3(1.55, 0.86, 0.62), vec3(0.62, 1.05, 1.30), smoothstep(0.2, 0.4, t)), mix(vec3(1.35, 1.12, 0.60), vec3(0.78, 1.12, 0.85), smoothstep(0.75, 0.9, t)), smoothstep(0.5, 0.65, t));
            paint = mix(paint, vec3(1.0), 0.25);
            c = paint/dot(paint, vec3(0.2126, 0.7152, 0.0722))*${what==='rust' ? 'vec3(0.75, 1.0, 1.2)*' : ''}1.0;
            c *= 0.86 + 0.28*farBars(along*2.2, 0.5, wA*2.2);
            float h = up - tier*2.85;
            c *= 1.0 - 0.38*max(1.0 - smoothstep(0.10, 0.22 + wU, h), smoothstep(2.62 - wU, 2.76, h));
            c = mix(c, vec3(1.25, 0.85, 0.60), 0.45*smoothstep(0.55, 0.85, streak*0.6 + mist*0.5));
          } else {
            ${sheds ? `
            if (flat_ > 0.5){
              /* a shed: ribbed sheets in tall panels, a dim row of windows, stained from the gutter down */
              float bay = along/6.0, id = hiHash(vec2(floor(bay), floor(dot(vHiPos.xz, n.xz)*0.1)));
              float top = up/max(vFar.y, 0.02);                                    // the wall's height
              c *= 0.90 + 0.20*farBars(along*1.0, 0.5, wA);
              c *= 0.92 + 0.16*mix(id, 0.5, smoothstep(0.1, 0.5, wA/6.0));
              c *= 1.0 - 0.25*farLine((fract(bay) - 0.5)*6.0, 0.10, wA);
              float row = farLine(up - top*0.72, 0.75, wU);
              float pane = farBars(along/3.0, 0.72, wA/3.0);
              c = mix(c, vec3(0.62, 0.68, 0.74)*(0.85 + 0.3*id), 0.75*row*pane);
              float gutter = smoothstep(0.0, 1.0, vFar.y);
              c *= 1.0 - 0.32*smoothstep(0.45, 0.80, streak)*gutter*gutter;
              c = mix(c, vec3(1.32, 0.92, 0.64), 0.42*smoothstep(0.52, 0.78, mist*0.65 + streak*0.35)*wall);
              c *= 1.0 + 0.30*farLine(up - top + 0.35, 0.3, wU);
            } else {
              /* a tank: rings of plate, a pale band, rust run down from them */
              c *= 1.0 - 0.22*farBars(up/2.4 + 0.5, 0.10, wU/2.4);
              c *= 1.0 + 0.28*farLine(up - 7.2, 0.6, wU);
              float round_ = hiNoise(vec2(n.x, n.z)*4.5 + vec2(up*0.12, floor(vHiPos.x*0.02)));
              c = mix(c, vec3(1.30, 0.90, 0.62), 0.55*smoothstep(0.50, 0.80, round_));
              c *= 0.94 + 0.12*mist;
            }` : what==='dark' ? `
            /* low down on the sheds: roller doors with slats. Above: the roof's teeth, glazed */
            float bay = along/7.5, id = hiHash(vec2(floor(bay), 3.0)), door = farBars(bay, 0.62, wA/7.5);
            float low = step(up, 7.0)*flat_*wall, high = step(9.5, up)*flat_*wall;
            float slat = 0.90 + 0.20*farBars(up*1.6, 0.5, wU*1.6);
            c = mix(c, mix(vec3(0.80), mix(vec3(1.18, 1.22, 1.28), vec3(1.45, 1.12, 0.85), step(0.6, id))*slat*(0.9 + 0.2*id), door), low);
            float glass = farBars(along/1.6, 0.86, wA/1.6)*smoothstep(0.18, 0.26, vFar.y)*(1.0 - smoothstep(0.80, 0.88, vFar.y));
            c = mix(c, mix(vec3(0.92, 0.88, 0.82), vec3(1.16, 1.24, 1.32), glass*(0.7 + 0.5*mist)), high);
            c *= 1.0 - 0.22*smoothstep(0.5, 0.8, streak);` : what==='rust' ? `
            /* chimneys: courses, two paler bands, soot at the top */
            c *= 1.0 - 0.18*farBars(up/3.0, 0.12, wU/3.0);
            c = mix(c, vec3(1.35, 1.45, 1.55), 0.55*max(farLine(up - 24.0, 1.4, wU), farLine(up - 30.0, 1.4, wU)));
            c *= 1.12 - 0.40*smoothstep(0.80, 1.0, vFar.y);
            c *= 0.85 + 0.3*streak;` : `
            /* steelwork: old paint going to rust */
            c = mix(vec3(1.05, 1.04, 1.0), vec3(1.40, 0.95, 0.68), 0.7*smoothstep(0.42, 0.75, mist*0.6 + streak*0.4));
            c *= 1.0 - 0.18*farBars(up/3.0, 0.15, wU/3.0);`}
          }
          diffuseColor.rgb *= c*1.03; }`);
  }}
});
