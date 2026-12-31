/* Old brickwork. The picture is a sheet of loose bricks, and each brick on a wall
   takes one at random, so nothing repeats. What spreads over many bricks (limewash,
   damp, salts, run-off, fresh pointing) is laid on by where it is in the yard.
   Painted by tools/art/high/brick.py. */
HIGH.add('brick', {
  pictures:{
    brick:{aniso:8}, brick_n:{srgb:false, aniso:2, flat:'#8080ff'}, brick_m:{srgb:false, aniso:2, flat:'#808080'}
  },
  look:(m, t) => ({map:t.brick, normalMap:t.brick_n, normalScale:1, patch(sh){
    sh.uniforms.tBrickM = {value:t.brick_m};
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tBrickM;`)
      .replace('#include <map_fragment>', `
        /* courses run by true height, so they meet at corners and where walls overlap */
        float bTop = step(0.5, abs(vHiDir.y));
        vec2 bAt = vec2(vUv.x, mix(vHiPos.y/3.6, vUv.y, bTop))*vec2(16.0, 48.0);
        vec2 bDx = dFdx(bAt)/vec2(16.0, 32.0), bDy = dFdy(bAt)/vec2(16.0, 32.0);
        float bPx = length(fwidth(vHiPos))*600.0, bFar = smoothstep(5.0, 22.0, bPx);   // half a dot, in mm
        bDx *= 1.0 + 0.7*bFar; bDy *= 1.0 + 0.7*bFar;                           // softer far off, so it doesn't sparkle
        float bRow = floor(bAt.y), bEnds = step(4.5, mod(bRow, 6.0));          // every sixth course is laid end-on
        bAt.x += mix(mod(bRow, 2.0)*0.5, 0.25, bEnds);
        vec2 bId = vec2(floor(bAt.x), bRow), bF = fract(bAt);
        vec3 bN = floor(vHiDir + 0.5);
        bId += vec2(37.0, 0.0)*(floor(abs(dot(vHiPos.xz, bN.xz)) + 0.5) + 2.0*dot(bN, vec3(1.0)));
        float bA = hiHash(bId + 211.3), bB = hiHash(bId.yx + 97.7), bC = mix(fract(bA*17.0 + bB*31.0), 0.5, bFar);
        vec2 bUv = (vec2(floor(bA*16.0), mix(6.0 + floor(bB*26.0), floor(bB*6.0), bEnds)) + bF)/vec2(16.0, 32.0);
        vec3 bCol = mapTexelToLinear(texture2DGradEXT(map, bUv, bDx, bDy)).rgb;

        /* how far into a joint: 1 in the mortar. Softens to an average far away */
        vec2 bE = min(bF, 1.0 - bF)*vec2(225.0, 75.0);
        if (bEnds > 0.5) bE.x = min(bE.x, abs(bF.x - 0.5)*225.0);
        float bJoint = (1.0 - smoothstep(5.0 - bPx, 7.5 + bPx, min(bE.x, bE.y)))*(1.0 - 0.4*bFar);

        vec2 bP = vec2(vHiPos.x + vHiPos.z, vHiPos.y);                          // carries on round corners
        float bUp = bP.y - 0.25*step(20.0, vHiPos.x);
        float bDown = (vHiPos.x > 20.0 ? 3.45 : vHiPos.x > -12.0 ? 3.6 : 9.5) - bP.y;   // below the wall's top
        vec3 bM = texture2D(tBrickM, bP/vec2(7.9, 6.1)).rgb, bM2 = texture2D(tBrickM, bP/1.9 + 0.37).rgb;
        float bBig = hiNoise(bP*vec2(0.21, 0.30) + 40.0), bMid = hiNoise(bP*vec2(0.55, 0.8) + 11.0);

        /* whole stretches weathered lighter or darker */
        bCol *= 0.83 + 0.34*bBig + 0.20*bM.b;
        bCol = mix(bCol, bCol*vec3(1.06, 1.0, 0.94), bMid);

        /* fresh pointing: joints filled flush with cleaner mortar */
        float bPoint = smoothstep(0.60, 0.72, bMid + 0.10*(bM2.b - 0.5) + 0.16*(bC - 0.5))*smoothstep(0.12, 0.40, bM2.r)*(1.0 - bTop);
        bCol = mix(bCol, vec3(0.200, 0.185, 0.155)*(0.70 + 0.5*bM2.g), bPoint*bJoint*0.75);

        /* limewash: once brushed on to just over head height, now going brick by brick */
        float bBand = smoothstep(0.25, 1.0, bUp)*(1.0 - smoothstep(2.35, 2.75, bUp + 0.35*(bM.g - 0.5)));
        float bLime = bM.r*0.62 + bM2.r*0.30 + (bC - 0.5)*0.34 + 0.55*(bBig - 0.5) + 0.10*bJoint - 0.42*(1.0 - bBand);
        float bCoat = (0.35*smoothstep(0.44, 0.66, bLime) + 0.65*smoothstep(0.60, 0.72, bLime))*(1.0 - bTop);
        bCol = mix(bCol, vec3(0.275, 0.245, 0.188)*(0.80 + 0.25*bM2.b)*(1.0 - 0.45*bJoint*(1.0 - bPoint)), bCoat*(0.45 + 0.42*bM2.g));

        /* damp from the ground, salts where it dries out, splashed dirt at the foot */
        float bLine = 0.28 + 0.55*bM.b*bM.b + 0.10*(bM2.b - 0.5);
        float bDamp = (1.0 - smoothstep(bLine - 0.16, bLine + 0.05, bUp))*(1.0 - bTop);
        float bSalt = smoothstep(bLine - 0.08, bLine + 0.06, bUp)*(1.0 - smoothstep(bLine + 0.08, bLine + 0.55, bUp));
        bSalt *= smoothstep(0.42, 0.85, bM2.r*0.6 + bC*0.25 + bM.r*0.3)*(1.0 - bTop);
        bCol = mix(bCol, vec3(0.335, 0.312, 0.268), 0.42*bSalt);
        bCol *= 1.0 - 0.34*bDamp;
        bCol = mix(bCol, vec3(0.095, 0.085, 0.068), (1.0 - smoothstep(0.02, 0.26, bUp + 0.12*(bM2.b - 0.5)))*0.55*(1.0 - bTop));
        bCol = mix(bCol, vec3(0.070, 0.080, 0.036), 0.5*bDamp*bJoint*bM2.g);

        /* soot under the top, and rain running down from it */
        float bRun = smoothstep(0.52, 0.95, bM.g + 0.18*(bM2.g - 0.5) - bDown*(vHiPos.x > -12.0 ? 0.16 : 0.07) + 0.14)*(1.0 - bTop);
        float bSoot = exp(-max(bDown, 0.0)*5.0)*(0.5 + 0.5*bM2.b)*(1.0 - bTop);
        bCol = mix(bCol, bCol*vec3(0.52, 0.53, 0.55), max(bRun*0.85, bSoot));
        bCol = mix(bCol, vec3(0.16, 0.152, 0.135)*(0.7 + 0.5*bM2.b), 0.75*bTop);
        diffuseColor.rgb *= bCol;`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness - 0.16*bDamp - 0.10*bC*bC*(1.0 - bCoat);`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
        { vec2 bXY = texture2DGradEXT(normalMap, bUv, bDx, bDy).xy*2.0 - 1.0;
          bXY *= normalScale*(1.0 - 0.75*bPoint*bJoint)*(1.0 - 0.35*bCoat);
          vec3 bT = bTop > 0.5 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), bN), bBi = cross(bN, bT);
          normal = normalize(mat3(viewMatrix)*(bT*bXY.x + bBi*bXY.y) + normal*sqrt(max(0.05, 1.0 - dot(bXY, bXY)))); }
        #endif`);
  }})
});
