/* Shipping containers for the higher graphics levels.
   The colour sheet inside containers.glb stays, but its rust and stains are the same on
   every box, so on painted steel only its lettering and a little of its grain are kept.
   Wear goes on top from one 12.8 m strip of container side, painted at real heights
   (tools/art/high/containers.py). Each box shows its own part of it, with its own age,
   rust and fade. Both levels of detail share all of this, so nothing changes at the swap. */
{
  /* clean paint and the stain rust leaves on it, linear */
  const PAINT = {container_red:[[.280,.055,.034], [.105,.043,.020]], container_green:[[.088,.128,.047], [.135,.082,.034]], container_blue:[[.056,.130,.188], [.17,.076,.033]]};
  const VARY = `
    varying vec3 vBox;                          // metres from the middle of the box
    varying vec3 vWearUv;                       // place on the strip; z: 1 on roofs
    varying vec3 vWearT;                        // that strip's sideways direction, in the world
    varying vec3 vAge;                          // this box: rust, dirt, fade
    varying vec2 vTint;                         // this box: lightness, hue
  `;
  HIGH.add('containers', {
    pictures:{containers:{repeat:[1,1], srgb:false, aniso:4, flat:'#000080'}, containers_n:{repeat:[1,1], srgb:false, flat:'#8080ff', aniso:2}},
    look:(m, t) => ({
      normalMap:t.containers_n, normalScale:1, key:m.name,
      vertexHead:VARY+`
        vec3 boxHash(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }`,
      vertex:`
        #ifdef USE_INSTANCING
        { mat3 turn = mat3(instanceMatrix); vec3 at = instanceMatrix[3].xyz;
          vBox = position*vec3(length(turn[0]), length(turn[1]), length(turn[2]));
          vec3 r = boxHash(floor(at*4.0+.5)+7.0), q = boxHash(floor(at.zxy*4.0+.5)+19.0), n = abs(normal);
          float roof = step(max(n.x, n.z), n.y), end = step(n.x, n.z)*(1.0-roof);
          vec3 along = mix(vec3(0.,0.,1.), vec3(1.,0.,0.), end);
          float side = end > .5 ? sign(normal.z) : sign(normal.x), flip = q.z*2.0+side > 1.0 ? -1.0 : 1.0;
          vWearUv = vec3((flip*dot(vBox, along) + 12.8*fract(r.x+side*.27+end*.61))/12.8,
                         mix(vBox.y+1.425, vBox.x+1.6, roof)/3.2, roof);
          vWearT = normalize(turn*along)*flip;
          vAge = vec3(r.y, r.z, q.x); vTint = q.yz; }
        #endif`,
      patch(sh){
        sh.uniforms.tWear = {value:t.containers};
        [sh.uniforms.uPaint, sh.uniforms.uStain] = PAINT[m.name].map(c => ({value:new THREE.Vector3(...c)}));
        sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tWear;
          uniform vec3 uPaint, uStain;
          float wearRust, wearDirt;`+VARY)
        .replace('#include <map_fragment>', `
          vec3 sheet = mapTexelToLinear(texture2D(map, vUv)).rgb;
          vec3 wear = texture2D(tWear, vWearUv.xy).rgb;
          float close = 1.0-smoothstep(5.0, 14.0, length(vViewPosition));
          vec3 fine = vec3(.18);
          if (close > 0.0) fine = mix(fine, texture2D(tWear, vWearUv.xy*vec2(5.0, 4.0)+.37).rgb, close);
          float panel = 1.0-step(.5037, vUv.x)*step(.621, vUv.y);       // the big painted areas
          float frame = step(.694, vUv.x)*step(vUv.x, .787)*step(.621, vUv.y)*step(vUv.y, .81);
          float painted = max(panel, frame), roof = vWearUv.z, high = vBox.y+1.425;
          float low = min(sheet.r, min(sheet.g, sheet.b));
          float letters = step(vUv.x, .5)*smoothstep(.12, .22, low);

          /* paint: this box's own colour, uneven in big soft patches */
          float cloud = hiNoise(vec2(vWearUv.x*17.0, vWearUv.y*2.2)+vAge.xy*31.0);
          vec3 paint = mix(uPaint*mix(1.0, .58, frame), sheet, .22);
          paint *= 1.0+.24*vTint.x+.20*(cloud-.5);
          paint *= 1.0+(vTint.y-.5)*vec3(.22, -.04, -.20);
          float bleach = .15*vAge.z*vAge.z+.22*roof+.11*smoothstep(1.2, 2.8, high)*vAge.z;
          paint = mix(paint, vec3(dot(paint, vec3(.35, .5, .15)))*1.2+.004, bleach);
          vec3 c = mix(sheet, mix(paint, sheet*mix(1.15, .85, vAge.y), letters), painted);

          /* valleys of the corrugation hold dirt, and so do the corners of the frame */
          float valley = step(vUv.x, .5)*smoothstep(1.318, 1.292, abs(vBox.x));
          float post = 3.14-abs(vBox.z);

          float tone = wear.b*2.0-1.0;
          float chalk = max(tone, 0.0)*(1.0-roof);
          wearDirt = clamp(max(-tone, 0.0)*(1.15+.7*vAge.y)*(1.0-.5*roof)+valley*(.18+.25*vAge.y), 0.0, 1.0);
          float give = mix(.56, .39, vAge.x)-.10*exp(-post*7.0)*painted-.05*roof;
          float field = wear.r+(fine.r-.18)*.16;
          float halo = smoothstep(give-.24, give+.02, field)*painted;
          wearRust = smoothstep(give, give+.05, field)*mix(.35, 1.0, painted);
          float wash = smoothstep(.02, .75, wear.g)*(.55+.45*vAge.x)*(1.0-roof)*mix(.6, 1.0, painted)*(1.0-.45*letters);

          vec3 rust = mix(vec3(.105, .058, .038), vec3(.24, .094, .037), clamp(fine.r*1.1+(cloud-.4)*.7, 0.0, 1.0));
          c = mix(c, c*1.35+.035, chalk*.75);
          c = mix(c, vec3(.076, .060, .042), wearDirt*(.85-.35*letters));
          c = mix(c, uStain, clamp(halo*.40+wash*.95, 0.0, .85));
          c = mix(c, rust, wearRust*.92);
          diffuseColor.rgb *= c;`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = clamp(roughness*.86+.30*wearRust+.22*wearDirt+.10*vAge.z, .5, 1.0);`)
        .replace('#include <normal_fragment_maps>', `
          #ifdef USE_NORMALMAP
          { vec2 dent = (texture2D(normalMap, vWearUv.xy).xy*2.0-1.0)*normalScale;
            vec3 T = normalize((viewMatrix*vec4(vWearT, 0.0)).xyz);
            vec3 up = normalize((viewMatrix*vec4(mix(vec3(0.,1.,0.), cross(vWearT, vec3(0.,1.,0.)), vWearUv.z), 0.0)).xyz);
            normal = normalize(normal+T*dent.x+up*dent.y); }
          #endif`);
      }
    })
  });
}
