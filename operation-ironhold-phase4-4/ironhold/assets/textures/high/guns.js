/* The player's own guns for the higher graphics levels.
   Each keeps its own pictures. Use goes on top: one shared 25 cm square of worn surface,
   laid on in the gun's own metres, and for each gun a small picture of where its corners,
   recesses, soot and hand marks are (both from tools/art/high/guns.py). Metal shows bright
   at the corners, polymer goes pale and dull, wood darkens with oil.
   Gun skins (multiplayer/gun-skins.js) add to the lines that hold #include, so those stay. */
{
  /* The ks12_shotgun's own layout is too small to paint on, so its picture is flat views of the
     gun, a pixel to a millimetre: see VIEWS in the script. Parts that move are told apart by aPart. */
  const FLAT = 'ks12_shotgun', PARTS = {Forend_Animated:1, Bolt_Animated:2, Shell_Animated:2};
  const nameParts = m => vmScene.traverse(o => {
    if (o.material!==m || !PARTS[o.name] || o.geometry.attributes.aPart) return;
    o.geometry.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count).fill(PARTS[o.name]), 1));
  });
  const FLAT_MASK = `
    vec3 q = vPart < .5 ? vGunAt-vec3(-.050, -.136, -.612) : vGunAt-vec3(-.029, -.0305, -.088);
    vec2 spot, corner;
    if (side.x > .5){ spot = q.zy; corner = vPart < .5 ? vec2(0., vGunDir.x > 0. ? 0. : 216.) : vec2(200., vGunDir.x > 0. ? 592. : 648.); }
    else if (side.y > .5){ spot = q.zx; corner = vPart < .5 ? vec2(0., vGunDir.y > 0. ? 432. : 512.) : vec2(200., vGunDir.y > 0. ? 704. : 764.); }
    else { spot = q.xy; corner = vPart < .5 ? vec2(vGunDir.z > 0. ? 0. : 80., 592.) : vec2(600., vGunDir.z > 0. ? 592. : 648.); }
    vec3 mask = vPart > 1.5 ? vec3(.25, .1, .5) : texture2D(tMask, (corner+spot*1000.0)/1024.0).rgb;`;

  HIGH.add('guns', {
    pictures:{guns_wear:{repeat:[1,1], srgb:false, aniso:2, flat:'#800080'}},
    own:m => ({mask:{file:'guns/'+m.userData.gun, srgb:false, aniso:1, flat:'#000080'}}),
    look(m, t){
      const flat = m.userData.gun===FLAT;
      if (flat) nameParts(m);
      return {
        key:flat ? 'flat' : '',
        vertexHead:`varying vec3 vGunAt; varying vec3 vGunDir; ${flat ? 'attribute float aPart; varying float vPart;' : ''}`,
        vertex:`vGunAt = position; vGunDir = normal; ${flat ? 'vPart = aPart;' : ''}`,
        patch(sh){
          sh.uniforms.tWear = {value:t.guns_wear}; sh.uniforms.tMask = {value:t.mask};
          sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform sampler2D tWear, tMask;
            varying vec3 vGunAt; varying vec3 vGunDir; ${flat ? 'varying float vPart;' : ''}
            float bare, soot, dust, oil, scuff, metal, wood, used;`)
          /* the gun's own shine and metal picture comes first, as it tells steel from polymer */
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec4 made = texture2D(roughnessMap, vUv);
            { vec3 d = abs(vGunDir), side = step(max(d.yzx, d.zxy), d);
              ${flat ? FLAT_MASK : 'vec3 mask = texture2D(tMask, vUv).rgb;'}
              vec2 at = side.x > .5 ? vGunAt.zy : side.y > .5 ? vGunAt.zx+.13 : vGunAt.xy+.07;
              vec3 wear = texture2D(tWear, at*4.0).rgb;
              vec3 broad = texture2D(tWear, at.yx*1.3+.31).rgb;

              /* what a part is made of comes from its own picture: a skin may have changed the colour since */
              vec3 c = diffuseColor.rgb, was = texelColor.rgb;
              float light = max(was.r, max(was.g, was.b)), low = min(was.r, min(was.g, was.b));
              float glass = smoothstep(1.7, 2.4, was.b/max(was.r, .002));
              float mine = (1.0-smoothstep(.26, .42, light))*(1.0-glass);  // lettering, sight dots and lenses stay as they are
              wood = smoothstep(.70, .82, 1.0-low/max(light, .001))*smoothstep(.05, .09, light);
              metal = smoothstep(.11, .17, made.b)*(1.0-wood);
              float soft = (1.0-metal)*(1.0-wood);

              float dark = .8-.8*smoothstep(.02, .06, light);          // black parts stay black
              float up = max(vGunDir.y, 0.0);
              float give = mask.r*.94+(wear.r-.5)*.85+(broad.r-.5)*1.0;
              bare = smoothstep(.56, .72, give)*mine;
              float thin = smoothstep(.20, .60, give)*mine;            // finish rubbed thin round the bare patch
              scuff = wear.g*mine*(.35+.65*smoothstep(.35, .65, broad.b));
              float hand = max(.5-mask.b, 0.0)*2.0;
              soot = clamp(max(mask.b-.5, 0.0)*2.0*(.75+(broad.b-.5)*1.4+(wear.r-.5)*.8), 0.0, 1.0);
              oil = clamp(.5+(wear.b-.5)*2.0+(broad.b-.5)*2.2+hand*.35, 0.0, 1.0);
              dust = clamp(mask.g*(.55+(wear.b-.5)*.9+(broad.r-.5)*1.2)+up*.35*smoothstep(.45, .70, broad.r)*(1.0-hand), 0.0, 1.0)*mine;

              /* metal: the finish browns and thins, then bright steel */
              vec3 hue = mix(vec3(1.0), was/max(light, .001), smoothstep(.35, .6, 1.0-low/max(light, .001)));   // brass and bronze stay yellow
              vec3 steel = c*mix(vec3(1.10, 1.06, 1.00), vec3(.91, .93, .955), oil);
              steel = mix(steel, max(steel, min(hue*vec3(.095, .088, .078), steel*1.9)), thin*.5);
              steel = mix(steel, max(steel*1.25, hue*vec3(.225, .215, .20)), max(bare*.85, scuff*.55));
              /* polymer: scuffs pale and dull, corners rubbed paler, never metal */
              vec3 poly = c*(1.06-.18*oil);
              poly = mix(poly, c*1.45+.022, clamp((thin*.45+bare*.35)*smoothstep(.12, .40, mask.r)+scuff*.8, 0.0, 1.0));
              /* wood: oil and dirt sink in, corners lose their finish, knocks go dark */
              vec3 tree = c*mix(1.24, .78, smoothstep(.3, .8, oil));
              tree = mix(tree, c*1.25+vec3(.060, .038, .018), thin*.7);
              tree = mix(tree, c*.35, clamp(scuff*.9+smoothstep(.62, .72, wear.r)*.6, 0.0, 1.0));
              c = steel*metal+poly*soft+tree*wood;

              c = mix(c, c*.55+vec3(.019, .016, .011)*(1.0-dark), dust*.65);
              c = mix(c, vec3(.012, .011, .010), soot*.72);
              used = 1.0-glass; diffuseColor.rgb = mix(diffuseColor.rgb, c, used); used *= 1.0-dark; }`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = min(roughnessFactor, 1.0);
            roughnessFactor = mix(roughnessFactor, mix(.92, .50, oil), used*(.65*metal+.35*wood+.25*(1.0-metal)*(1.0-wood)));
            roughnessFactor = mix(roughnessFactor, mix(.95, .40, metal), max(bare, scuff*.6));
            roughnessFactor = mix(roughnessFactor, 1.0, max(dust*.7, soot*.8));`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
            metalnessFactor = mix(metalnessFactor, .42, bare*metal)*(1.0-max(dust, soot)*.8);`);
        }
      };
    }
  });
}
