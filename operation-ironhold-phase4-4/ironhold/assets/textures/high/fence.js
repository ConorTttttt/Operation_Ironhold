/* Chain link, worked out from where it is in the yard instead of from a picture. Each wire
   zigzags down the fence and hooks round its neighbours, so close up it is round, crosses
   over and under, and carries old zinc and rust. Further off, where a wire is thinner than
   a dot, what is drawn is how much of the dot it would hide: an even veil, no sparkle.
   That share is handed to the graphics card as a number of the dot's edge-smoothing
   samples (alphaToCoverage), so nothing is blended or sorted. */
HIGH.add('fence', {
  pictures:{},
  look:() => ({replacesPatch:true, roughness:0.62, set:{alphaToCoverage:true, alphaTest:0.1}, patch(sh){
    sh.uniforms.fSamples = {get value(){ return sceneRT.samples || 1; }};
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float fSamples;
        const float F_D = 0.039, F_W = 0.0130;      // half a diamond, a wire (metres)
        /* one zigzag wire. x: sideways from it in half-widths, y: how much of the dot it hides, z: how far forward, w: which way it leans */
        vec4 fWire(vec2 p, float k, float px){
          float turn = mod(k, 2.0)*2.0 - 1.0, t = fract(p.y/F_D*0.5)*2.0 - 1.0;
          float zig = 1.0 - 2.0*abs(t), bend = 1.0 - abs(zig);
          float to = sign(zig)*(1.0 - sqrt(bend*bend + 0.012))*turn;
          float side = (p.x - k*F_D - to*F_D*0.592)*0.7071, lean = -sign(t)*turn;
          float hides = clamp((min(side + px*0.5, F_W*0.5) - max(side - px*0.5, -F_W*0.5))/px, 0.0, 1.0);
          return vec4(side/(F_W*0.5), hides, lean*min(bend*5.0, 1.0), lean);
        }`)
      .replace('#include <map_fragment>', `
        float fEast = step(0.5, abs(vHiDir.x));
        vec2 fP = vec2(mix(vHiPos.x, vHiPos.z, fEast), vHiPos.y);
        vec2 fLean = vec2(fP.x + fP.y, fP.x - fP.y)*0.7071;
        vec2 fDx = dFdx(fLean), fDy = dFdy(fLean);
        float fPx = sqrt(0.5*(dot(fDx, fDx) + dot(fDy, fDy)));                 // a dot's size on the wire, metres
        float fFar = smoothstep(0.016, 0.042, fPx), fNear = 1.0 - smoothstep(0.004, 0.012, fPx);
        float fK = floor(fP.x/F_D);
        vec4 fA = fWire(fP, fK, fPx*1.15), fB = fWire(fP, fK + 1.0, fPx*1.15);
        float fAll = 1.0 - (1.0 - fA.y)*(1.0 - fB.y);
        float fFront = clamp((fA.z - fB.z)*8.0 + 0.5, 0.0, 1.0);                // 1: the first wire is in front
        float fShowA = fA.y*(1.0 - (1.0 - fFront)*fB.y), fShowB = fB.y*(1.0 - fFront*fA.y);
        fFront = fShowA/(fShowA + fShowB + 0.0001);
        float fSide = mix(fB.x, fA.x, fFront), fSlope = mix(fB.w, fA.w, fFront);

        /* only as many steps as the dot has samples: spread the rounding over neighbouring dots */
        float fThin = mix(0.40, 0.15, smoothstep(0.016, 0.07, fPx));             // far off, today's fence fades away too
        float fHide = mix(fAll, fThin, fFar);
        float fRound = mix(0.5, fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))), 1.0 - fNear);
        float fSteps = min(floor(fHide*fSamples + fRound), fSamples);
        diffuseColor.a = fSteps < 0.5 ? 0.0 : (fSteps + 0.04)/fSamples;
        #include <alphatest_fragment>

        /* dull zinc, gone to rust in patches and wherever the damp sits */
        float fBig = hiNoise(fP*vec2(0.55, 0.8) + fEast*31.0 + floor(vHiPos.xz/30.0 + 0.5).x*7.0);
        float fMid = hiNoise(fP*vec2(4.0, 2.2) + 19.0);
        float fFine = mix(0.5, hiNoise(fP*vec2(95.0, 60.0)), fNear);
        float fLow = 1.0 - smoothstep(0.0, 0.95, vHiPos.y + 0.5*(fMid - 0.5));
        float fRust = smoothstep(0.66, 0.92, fBig*0.62 + fMid*0.34 + 0.22*(fFine - 0.5) + 0.36*fLow);
        vec3 fCol = vec3(0.092, 0.097, 0.100)*(0.72 + 0.36*fMid + 0.36*(fFine - 0.5));
        fCol = mix(fCol, mix(vec3(0.062, 0.034, 0.021), vec3(0.108, 0.060, 0.033), fFine), fRust*0.75);
        fCol = mix(fCol, vec3(0.070, 0.061, 0.047), 0.55*fLow*fLow);
        /* the wire behind is shaded by the one in front; both darken where they hook */
        float fHook = min(abs(fA.x), 3.0) + min(abs(fB.x), 3.0);
        fCol *= mix(1.0, 0.50 + 0.50*smoothstep(0.9, 3.6, fHook), fNear);
        diffuseColor.rgb = fCol;`)
      .replace('#include <normal_fragment_maps>', `
        { float s = clamp(fSide, -0.96, 0.96)*fNear;                          // round across the wire
          vec3 across = vec3(1.0 - fEast, 0.0, fEast)*0.7071 - vec3(0.0, 0.7071*fSlope, 0.0);
          normal = normalize(normal*sqrt(1.0 - s*s) + mat3(viewMatrix)*across*s); }`);
  }})
});
