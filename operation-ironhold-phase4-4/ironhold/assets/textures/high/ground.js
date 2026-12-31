/* The yard slab for the higher graphics levels. Pictures by tools/art/high/ground.py.
   Each 4.2 m bay takes one of four painted bays, turned or mirrored by a number made from
   its place in the yard, so no pattern can be followed across it. The turn happens inside
   the joints, which are alike on every side. Two pictures of the whole yard add what
   doesn't belong to one bay: wheel lanes, water, oil, rust and cut-out repairs. */
HIGH.add('ground', {
  pictures:{
    ground:      {repeat:[9,9], aniso:8, flat:'#646259'},
    ground_n:    {repeat:[9,9], srgb:false, aniso:2, flat:'#8080ff'},
    ground_grit: {srgb:false, aniso:2, flat:'#808080'},
    ground_yard: {srgb:false, aniso:2, flat:'#d9001a'},
    ground_marks:{srgb:false, aniso:2, flat:'#00ff00'}
  },
  look:(m, t) => (window.IronholdMirror.water(t.ground_yard), {
    map:t.ground, normalMap:t.ground_n, replacesPatch:true, last:true,
    patch(sh){
      Object.assign(sh.uniforms, window.IronholdMirror.uniforms, {tMarks:m.userData.marks, tGrit:{value:t.ground_grit},
        tYard:{value:t.ground_yard}, tSpots:{value:t.ground_marks}});
      const put = (chunk, code) => { sh.fragmentShader = sh.fragmentShader.replace(`#include <${chunk}>`, code); };
      put('common', `#include <common>
        #define OWN_MIRROR                    // see assets/light/mirror.js
        uniform sampler2D tMarks, tGrit, tYard, tSpots;
        float gWater, gDamp, gStone, gPatch, gShow; vec2 gFlip, gBay; float gTurn; bool gSeam; vec4 gGrit;`);
      put('map_fragment', `
        /* this bay's picture, and which way round it lies */
        vec2 gAt = vUv*2.0, gCell = floor(gAt), gIn = gAt - gCell - 0.5, gDx = dFdx(vUv), gDy = dFdy(vUv);
        float gA = hiHash(gCell+7.3), gB = hiHash(gCell.yx+31.7), gC = hiHash(gCell+101.9);
        float gEdge = (0.5 - max(abs(gIn.x), abs(gIn.y)))*4.222;               // metres to the joint
        gTurn = step(0.5, gC); gFlip = vec2(gA<0.5 ? -1.0 : 1.0, gB<0.5 ? -1.0 : 1.0);
        vec2 gQuad = vec2(mod(gCell.x + gCell.y, 2.0), mod(gCell.y + step(0.5, hiHash(floor(gCell*0.5)+3.1)), 2.0));
        gBay = (gQuad + 0.5 + mix(gIn, gIn.yx, gTurn)*gFlip)*0.5;
        gDx = mix(gDx, gDx.yx, gTurn)*gFlip; gDy = mix(gDy, gDy.yx, gTurn)*gFlip;
        /* The place in the picture jumps at a joint, which would fetch a blur there. Only dots
           that touch a joint are told the true size to fetch, as that is slow. */
        vec2 gSize = max(abs(dFdx(gAt)), abs(dFdy(gAt)));
        gSeam = 0.5-max(abs(gIn.x), abs(gIn.y)) < 1.5*max(gSize.x, gSize.y);
        vec4 gTexel = texture2D(map, gBay);
        if (gSeam) gTexel = texture2DGradEXT(map, gBay, gDx, gDy);
        vec3 gCol = mapTexelToLinear(gTexel).rgb;
        vec2 gP = vec2(vHiPos.x, -vHiPos.z);
        /* grit averages out with distance, so far dots skip it */
        float gFine = 1.0 - smoothstep(14.0, 24.0, length(vViewPosition));
        gGrit = vec4(0.502, 0.502, 0.5, 1.0);
        if (gFine > 0.0) gGrit = mix(gGrit, texture2D(tGrit, mat2(0.8, 0.6, -0.6, 0.8)*gP/1.7), gFine);
        vec4 gYard = texture2D(tYard, vUv/9.0), gSpot = texture2D(tSpots, vUv/9.0), marks = texture2D(tMarks, vUv/9.0);
        float gN = hiNoise(gP*2.3), gN2 = hiNoise(gP*9.0+5.0), gGrain = gGrit.b - 0.5;

        /* repairs: smoother and plainer, with a tarred edge */
        float gCut = (gSpot.g - 0.5)/1.5 + (gN2-0.5)*0.012;
        gPatch = 1.0 - smoothstep(-0.012, 0.004, gCut);
        float gSeal = 1.0 - smoothstep(0.012, 0.03, abs(gCut + 0.004));
        gCol = mix(gCol, vec3(0.128,0.122,0.104)*(0.9+0.2*gN), gPatch*0.8);

        /* where wheels run the skin has gone and the stones show */
        gStone = smoothstep(0.22, 0.62, gYard.b + (gN-0.5)*0.30)*(1.0-0.75*gPatch);
        gCol *= 1.0 + gGrain*mix(0.9, 2.3, gStone);
        gCol = mix(gCol, vec3(0.122,0.115,0.100)*(1.0+gGrain*2.6), gStone*0.30);

        /* every bay was poured on its own day; dirt drifts along the joints */
        float gPour = hiHash(gCell*1.7+57.0);
        gCol *= (0.90 + 0.20*gPour)*mix(vec3(1.035,1.0,0.94), vec3(0.97,1.0,1.045), gB);
        float gDirt = (1.0-gPatch)*exp(-gEdge/(0.05+0.42*gN*gA))*(0.35+0.65*gN2);
        gCol = mix(gCol, vec3(0.074,0.064,0.048)*(1.0+1.5*gGrain), 0.55*gDirt);
        gCol = mix(gCol, vec3(0.020,0.019,0.017), gSeal*(0.25+0.6*gN));

        gCol = mix(gCol, marks.rgb*marks.rgb*(1.08+0.4*gGrain), min(1.0, marks.a*1.2)) * gYard.r * 1.15;

        /* oil soaks in, rust runs */
        float gOil = smoothstep(0.12, 0.75, gSpot.r + (gN2-0.5)*0.25*step(0.02, gSpot.r));
        gCol *= 1.0 - 0.50*gOil;
        gCol = mix(gCol, vec3(0.150,0.070,0.032)*(0.8+gGrain), 0.42*smoothstep(0.05, 0.8, gSpot.b));

        /* water lies to a level: a sharp edge, and damp ground soaking up round it */
        float gLevel = gYard.g + (gN-0.5)*0.05 + (gN2-0.5)*0.03 - gGrain*0.06 + 0.05*exp(-gEdge*30.0);
        gWater = smoothstep(0.505, 0.525, gLevel); gDamp = smoothstep(0.36, 0.50, gLevel);
        gShow = 1.0 - 0.6*marks.a;                                              // paint shows through water
        gCol *= mix(vec3(1.0), vec3(0.60,0.585,0.565), gDamp*gShow);
        gCol *= 1.0 - 0.45*gWater*gShow;
        diffuseColor.rgb *= gCol;`);
      put('roughnessmap_fragment', `
        float roughnessFactor = 0.95 - 0.20*gStone - 0.9*gGrain*gStone - 0.16*gB*gN - 0.25*gOil;
        roughnessFactor = clamp(mix(mix(roughnessFactor, 0.50, gDamp), 0.17, gWater), 0.17, 1.0);`);
      put('normal_fragment_maps', `
        { vec2 gS = (gGrit.rg*2.0 - 1.004)*mix(0.45, 1.0, gStone);
          gS = vec2(0.8*gS.x + 0.6*gS.y, -0.6*gS.x + 0.8*gS.y);
          #ifdef USE_NORMALMAP
            vec2 gT = texture2D(normalMap, gBay).xy;
            if (gSeam) gT = texture2DGradEXT(normalMap, gBay, gDx, gDy).xy;
            gT = (gT*2.0 - 1.004)*gFlip;
            gS += mix(gT, gT.yx, gTurn)*(1.0-0.8*gPatch);
          #endif
          gS *= 1.0 - gWater;
          normal = normalize((viewMatrix*vec4(gS.x, 1.0, -gS.y, 0.0)).xyz); }`);
      /* a sun behind thin cloud lies on the water as a haze, not a lamp */
      put('lights_physical_pars_fragment', `#include <lights_physical_pars_fragment>
        #if NUM_HEMI_LIGHTS > 1
        ${window.IronholdMirror.GLSL}
        #endif`);
      put('lights_fragment_end', `#include <lights_fragment_end>
        #if NUM_HEMI_LIGHTS > 1
        if (gDamp > 0.0) { /* water mirrors the yard and the sky, more so the flatter you look at it */
          vec3 gR = normalize(vHiPos - cameraPosition); float gFlat = 1.0 - max(-gR.y, 0.0);
          if (gWater > 0.0) {
            vec2 gStir = (vec2(hiNoise(gP*2.6), hiNoise(gP*2.6+17.0)) - 0.5)*0.006;
            reflectedLight.indirectSpecular += waterShows(vHiPos, gR, gStir, bakedSky)*gShow*gWater*(0.05 + 0.90*pow(gFlat, 3.4)); }
          if (gWater < 1.0) reflectedLight.indirectSpecular +=
            skyToward(vec3(gR.x, -gR.y, gR.z), 0.45)*bakedSky*gShow*(1.0-gWater)*gDamp*0.12*pow(gFlat, 5.0); }
        #endif
        if (gDamp > 0.0) { float gHaze = hiNoise(gP*vec2(1.3,3.1)+9.0);
          reflectedLight.directSpecular /= 1.0 + reflectedLight.directSpecular*mix(1.6, 5.0-2.5*gHaze, max(gWater, gDamp)); }`);
      put('emissivemap_fragment', `#include <emissivemap_fragment>
        #if NUM_HEMI_LIGHTS < 2
        if (gDamp > 0.0) { /* water shows the clouds, more so the flatter you look at it */
          vec3 gR = normalize(vHiPos - cameraPosition); float gUp = max(-gR.y, 0.0);
          float gSky = hiNoise(gR.xz/(gUp+0.10)*1.6 + 3.0);
          totalEmissiveRadiance += mix(vec3(0.26,0.29,0.33), vec3(0.52,0.52,0.51), gSky)
            *gShow*(gWater*(0.03 + 0.80*pow(1.0-gUp, 4.5)) + (1.0-gWater)*gDamp*0.10*pow(1.0-gUp, 5.0)); }
        #endif`);
    }
  })
});
