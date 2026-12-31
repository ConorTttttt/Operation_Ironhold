/* Shipping crates for the higher graphics levels.
   No picture of a whole crate exists. Each side is put together here from single boards:
   a frame, six planks behind it, and a brace one way, the other way or not at all, all cut
   from a sheet of six long boards (tools/art/high/crates.py). Which piece goes where, how
   weathered it is and what is stencilled on it follow from where the crate stands. */
{
  const VARY = `
    varying vec4 vSide;                         // place on this side (0-1), which side, which crate
    varying vec3 vSideT;                        // this side's rightwards direction, in the world
  `;
  HIGH.add('crates', {
    pictures:{crates:{aniso:8, flat:'#7f6446'}, crates_n:{srgb:false, flat:'#8080ff', aniso:2}, crates_ink:{srgb:false, flat:'#000000', aniso:2}},
    look:(m, t) => ({
      map:t.crates, normalMap:t.crates_n, normalScale:1, roughness:1,
      vertexHead:VARY+`
        float crateHash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }`,
      vertex:`
        #ifdef USE_INSTANCING
        { vec3 at = instanceMatrix[3].xyz, n = normal;
          float side = dot(max(n, 0.0), vec3(0.,2.,4.))+dot(max(-n, 0.0), vec3(1.,3.,5.));      // 2 is the top, 3 the underside
          vSide = vec4(uv, side, floor(crateHash(floor(at.xz*50.0+.5)+floor(at.y*8.0))*997.0));
          vSideT = normalize(mat3(instanceMatrix)*(abs(n.y) > .5 ? vec3(1.,0.,0.) : cross(vec3(0.,1.,0.), n))); }
        #endif`,
      patch(sh){
        sh.uniforms.tInk = {value:t.crates_ink};
        sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tInk;
          float cRough, cBump;
          vec2 cBoard, cFlip, cA, cC, cTilt;`+VARY)
        .replace('#include <map_fragment>', `
          float away = length(vViewPosition), side = floor(vSide.z+.5), crate = floor(vSide.w+.5), s = crate*6.0+side;
          vec2 p = vSide.xy*1.25, q = min(p, 1.25-p);            // metres; metres in from the nearest edges
          float px = length(fwidth(p))*.6, edge = min(q.x, q.y); // size of one dot on the screen
          float close = 1.0-smoothstep(5.0, 11.0, away);
          bool lid = abs(side-2.5) < 1.0;
          float age = hiHash(vec2(crate, 1.7)), make = hiHash(vec2(s, 5.3)), plan = hiHash(vec2(s, 9.1));

          /* which piece of wood is this: a along it, c across it, wide, and e in from its edge */
          const float F = .118;
          float a, c, e, wide, id, shadow = 0.0, onTop = 0.0;
          cA = vec2(1.,0.); cC = vec2(0.,1.);
          bool stile = !lid && q.x < F && (plan > .5 || q.y >= F), rail = !lid && !stile && q.y < F;
          float turn = make < .40 ? 1.0 : make < .72 ? -1.0 : 0.0;
          vec2 mid = p-.625;
          float over = (mid.y-mid.x*turn)*.7071;
          bool brace = !lid && !stile && !rail && turn != 0.0 && abs(over) < .054;
          if (stile || rail){
            if (stile){ cA = vec2(0.,1.); cC = vec2(1.,0.); }
            float k = stile ? p.x : p.y, far = step(.625, k); a = stile ? p.y : p.x;
            wide = F; c = (k-far*(1.25-F))/F; id = (stile ? 21.0 : 31.0)+far; onTop = 1.0;
            e = min(c, 1.0-c)*F;
            if (stile ? plan <= .5 : plan > .5) e = min(e, (stile ? q.y : q.x)-F);
          } else if (brace){
            cA = vec2(.7071, .7071*turn); cC = vec2(-.7071*turn, .7071);
            a = dot(mid, cA); wide = .108; c = over/wide+.5; e = .054-abs(over); id = 41.0; onTop = 1.0;
            shadow = exp(-(edge-F)/.012)*.5;
          } else {
            /* planks of uneven width */
            float from = lid ? 0.0 : F, pitch = lid ? 1.25/7.0 : (1.25-2.0*F)/6.0, b = (p.y-from)/pitch, k = floor(b);
            #define SEAM(i) ((i)+(hiHash(vec2(i, s+.5))-.5)*.34*(lid && ((i) < .5 || (i) > 6.5) ? 0.0 : 1.0))
            float lo = SEAM(k), hi = SEAM(k+1.0);
            if (b < lo){ hi = lo; k -= 1.0; lo = SEAM(k); } else if (b > hi){ lo = hi; k += 1.0; hi = SEAM(k+1.0); }
            wide = (hi-lo)*pitch; c = (b-lo)/(hi-lo); a = p.x; id = k+3.0;
            e = min(c, 1.0-c)*wide;
            if (!lid){                                            // shaded by the frame, most of all under the top rail
              shadow = max(exp(-(1.25-F-p.y)/.030)*.62, exp(-(edge-F)/.011)*.55);
              if (turn != 0.0) shadow = max(shadow, exp(-(abs(over)-.054)/(over < 0.0 ? .022 : .009))*.55);
            } else e = min(e, q.x);
          }
          float h1 = hiHash(vec2(id*3.1, s+.25)), h2 = fract(h1*61.7), h3 = fract(h1*977.3);

          /* the wood itself */
          cFlip = vec2(h3 > .5 ? 1.0 : -1.0, h2 > .5 ? -1.0 : 1.0);
          cBoard = vec2((a*cFlip.x+h2*7.3)/2.0, (floor(h1*6.0)+.5+(c-.5)*cFlip.y*min(wide/.182, .97))/6.0);
          vec3 wood = mapTexelToLinear(texture2D(map, cBoard)).rgb;
          float grain = dot(wood, vec3(.35, .5, .15))*4.6;        // about 1 on average

          float cloud = hiNoise(p*3.4+s*1.37), fray = .5;
          if (close > 0.0) fray = mix(.5, hiNoise(vec2(a*34.0, id*5.0+c*7.0)+s), close);
          float old = clamp(age*1.05-.10+(h3-.5)*.55+(cloud-.5)*.5+(lid ? .10 : 0.0), 0.0, 1.0);
          if (h2 > .92) old *= .15;                               // a newer board nailed in
          vec3 col = wood*mix(vec3(1.10,1.0,.84), vec3(.99,1.0,.96), h3)*(1.0+(h1-.5)*.34);
          col = mix(col, .205*grain*vec3(.92,1.0,1.27)*(1.0+(h1-.5)*.30), old*.85);
          col *= 1.0+(age-.5)*.34+(cloud-.5)*.26;
          cRough = .90+.06*old;
          /* handled and rained on for years: grime in the corners of the frame, and old stains */
          float grime = smoothstep(.42, .85, cloud+(grain-1.0)*-.25+(h3-.5)*.18);
          if (!lid && onTop < .5) grime = max(grime, exp(-(edge-F)/.075)*(.35+.65*cloud));
          col = mix(col, col*vec3(.38,.375,.37), grime*(.52+.34*age));

          /* rain runs down from the top edge, and lies in patches on the lid */
          float wet;
          if (lid) wet = smoothstep(.60, .74, hiNoise(p*2.3+s*3.1)+(fray-.5)*.06)*.30;
          else {
            float run = hiNoise(vec2(p.x*17.0+s, p.y*1.1+age*9.0));
            wet = smoothstep(.45, .85, run)*smoothstep(.25, 1.2, p.y)*(.35+.45*age);
          }
          /* feet that stand on the yard have drawn up water and dirt */
          float foot = lid ? 0.0 : 1.0-smoothstep(.04, .50, vHiPos.y+(cloud-.5)*.46+(grain-1.0)*.12);
          col *= 1.0-.42*wet;
          col = mix(col, dot(col, vec3(.35,.5,.15))*vec3(.215,.205,.195)+vec3(.012,.011,.010), foot*.92);
          cRough -= .12*foot+.10*wet;

          /* stencils: lettering in one free corner, symbols in the other */
          if (!lid && away < 26.0){
            float low = step(p.y, .625), pick = hiHash(vec2(s+low*31.0, 3.3)), has = hiHash(vec2(s+low*17.0, 7.7));
            if (has < (low > .5 ? .58 : .72)){
              float which = floor(pick*12.0), left = turn == 0.0 ? step(.5, has*1.7) : (low > .5 ? step(turn, 0.0) : step(0.0, turn));
              float jx = fract(pick*331.0), lean = (fract(pick*97.0)-.5)*.11;
              vec2 at = vec2(left > .5 ? .40 : .85, low > .5 ? .32 : .92)+(vec2(jx, fract(jx*37.0))-.5)*.05;
              vec2 r = p-at; r = vec2(r.x+lean*r.y, r.y-lean*r.x)/vec2(.50,.25)/(.88+.2*fract(jx*91.0));
              if (max(abs(r.x), abs(r.y)) < .49){
                float cell = floor(which/3.0), rowUp = low > .5 ? 1.0-floor(cell/2.0) : 3.0-floor(cell/2.0);
                vec3 ink = texture2D(tInk, (vec2(mod(cell, 2.0), rowUp)+r+.5)/vec2(2.0,4.0)).rgb, one = vec3(equal(vec3(which-cell*3.0), vec3(0.,1.,2.)));
                float mark = dot(ink, one)*(1.0-smoothstep(16.0, 26.0, away));
                mark *= mix(.96, .50, age*fract(jx*13.0))*smoothstep(.40, .85, grain+.1)*(1.0-.6*foot);
                col = mix(col, jx > .86 ? vec3(.17,.030,.018) : vec3(.026,.022,.020), mark);
              }
            }
          }

          /* worn arrises: rubbed pale, with splinters gone from the crate's own edges and corners */
          float bite = edge+min(max(q.x, q.y), .09)*.10;
          float rub = (1.0-smoothstep(.0, .012+px, e-(fray-.5)*.012))*onTop*.55*close;
          float chip = 1.0-smoothstep(.0, .004+px, bite-.060*smoothstep(.55, .82, fray*.55+hiNoise(vec2(a*7.0, c*wide*48.0+id)+s*2.3)*.62));
          col = mix(col, col*1.4+.025, rub*(1.0-foot));
          col = mix(col, .33*grain*vec3(1.0,.84,.64)*mix(1.0, .72, old), chip*.75*(1.0-.75*foot));

          /* gaps between boards, and shade against whatever is nailed over them */
          float gap = lid || onTop < .5 ? .0008+.0030*h2*h2 : .0007;
          float slit = (1.0-smoothstep(gap, gap+.0022+px, e-(fray-.5)*.0022))*(gap+.0011)/(gap+.0011+px*.5);
          if (edge < .004+px) slit = 0.0;
          col *= (1.0-.93*slit)*(1.0-shadow);

          /* nails */
          if (close > 0.0 && (lid || onTop > .5)){
            float n0 = id == 41.0 ? (abs(a) < .3 ? 0.0 : sign(a)*.60) : lid ? (a < .33 ? .052 : a < .92 ? .625 : 1.198) : (floor(a/.169)+.5)*.169, up = step(.5, c);
            float hn = hiHash(vec2(n0*91.0+up*7.0, s+id*13.0));
            vec2 d = cA*(a-n0-(hn-.5)*.030)+cC*((c-(up > .5 ? .73 : .27)-(fract(hn*17.0)-.5)*.10)*wide);
            float r = length(d), head = (1.0-smoothstep(.0036, .0050+px, r))*close;
            float weep = lid ? 0.0 : exp(-abs(d.x)/.0045)*step(d.y, 0.0)*(1.0-smoothstep(.01, .04+.09*fract(hn*53.0), -d.y));
            weep = max(weep*.75, exp(-r/.0075))*(.35+.65*fract(hn*29.0))*(.45+.55*old)*close;
            col = mix(col, vec3(.060,.028,.014), weep*.75);
            col = mix(col, mix(vec3(.055,.045,.040), vec3(.12,.050,.022), fract(hn*41.0))*(1.0+.8*smoothstep(-.004, .004, d.y)), head*.95);
          }

          /* dust and scuffs on the lid */
          if (lid){
            float dust = smoothstep(.30, .85, cloud*.75+fray*.12+.16*h3)*(.24+.28*age);
            col = mix(col, vec3(.225,.215,.205)*(.8+.2*grain), dust*(1.0-wet)); cRough = mix(cRough, 1.0, dust);
          }
          diffuseColor.rgb *= col*.90;

          cBump = 1.0-smoothstep(6.0, 15.0, away);
          cTilt = cC*((h1-.5)*.10+(c-.5)*.10);                    // boards never lie quite flat
          cTilt += cC*sign(c-.5)*(1.0-smoothstep(.0, .0045+px, e))*.45*cBump*.004/(.004+px);
          cTilt += cA*((fray-.5)*.05);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(cRough, .6, 1.0);')
        .replace('#include <normal_fragment_maps>', `
          #ifdef USE_NORMALMAP
          { vec2 n = cTilt;
            if (cBump > 0.0){
              vec2 b = (texture2D(normalMap, cBoard).xy*2.0-1.0)*normalScale*1.6*cBump;
              n += cA*b.x*cFlip.x+cC*b.y*cFlip.y;
            }
            vec3 up = cross(normalize(vHiDir), vSideT);
            normal = normalize(normal+(viewMatrix*vec4(vSideT*n.x+up*n.y, 0.0)).xyz); }
          #endif`);
      }
    })
  });
}
