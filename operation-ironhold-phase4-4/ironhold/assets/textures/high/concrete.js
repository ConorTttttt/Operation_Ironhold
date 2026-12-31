/* Cast concrete, decades old. Pictures: tools/art/high/concrete.py, with scans laid over them by tools/art/scans/build-scans.py.
   Placed by world position, so no two barriers or columns match, and told apart by which way a face looks:
   board-marked sides with run-off, rust and ground dirt; damp undersides; floated, worn, puddle-stained tops. */
HIGH.add('concrete', (() => {
  const raw = {repeat:[1,1], srgb:false};
  /* The yard joins its concrete into one mesh, so each corner is told the middle of the piece it came from.
     The pieces themselves are still in the scene, hidden. The ramp is the only one that isn't a box: note
     where it stands (min x, min z, max x, max z) for its edges and its worn middle. */
  const ramp = new THREE.Vector4(1e4, 1e4, 1e4, 1e4);
  const findPieces = m => {
    const pieces = [], joined = [], v = new THREE.Vector3(), c = new THREE.Vector3();
    scene.traverse(o => {
      if (o.material!==m || !o.isMesh) return;
      const g = o.geometry, whole = o.isInstancedMesh || g.type!=='BufferGeometry';
      if (!g.attributes.hiMid) g.setAttribute('hiMid', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3), 3));
      if (!whole) return joined.push(o);
      if (o.isInstancedMesh) return;
      const b = new THREE.Box3().setFromObject(o); pieces.push(b.clone().expandByScalar(.002));
      if (/Extrude/.test(g.type)) ramp.set(b.min.x, b.min.z, b.max.x, b.max.z);
    });
    for (const {geometry:{attributes:{position:p, hiMid}}, matrixWorld} of joined){
      for (let i=0;i<p.count;i+=3){                    // a triangle belongs to the smallest piece that holds it
        let best = null, size = 1e9;
        for (const b of pieces){
          const d = b.max.x-b.min.x+b.max.y-b.min.y+b.max.z-b.min.z;
          if (d<size && [0,1,2].every(k => b.containsPoint(v.fromBufferAttribute(p, i+k).applyMatrix4(matrixWorld)))){ best = b; size = d; }
        }
        if (best) for (let k=0;k<3;k++) hiMid.setXYZ(i+k, ...best.getCenter(c).toArray());
      }
      hiMid.needsUpdate = true;
    }
  };
  return {
    pictures:{
      concrete:{repeat:[1,1], aniso:8, flat:'#726e67'}, concrete_n:{...raw, aniso:2, flat:'#8080ff'},
      concrete_top:{repeat:[1,1], aniso:8, flat:'#726e67'}, concrete_top_n:{...raw, aniso:2, flat:'#8080ff'},
      concrete_marks:{...raw, aniso:2, flat:'#800080'}
    },
    look(m, t){
      findPieces(m);
      return {
        map:t.concrete, normalMap:t.concrete_n, normalScale:1, roughness:.95,
        /* every corner of a box knows its half size, so a face knows how far its edges are */
        vertexHead:'attribute vec3 hiMid; varying vec3 vCPos; varying vec3 vCHalf;\n',
        vertex:`vCPos = transformed-hiMid;
          #ifdef USE_INSTANCING
            vCPos = mat3(instanceMatrix)*vCPos;                      // barriers only ever stand square to the yard
          #endif
          vCHalf = abs(vCPos);`,
        patch(sh){
          sh.uniforms.cTop = {value:t.concrete_top}; sh.uniforms.cTopN = {value:t.concrete_top_n};
          sh.uniforms.cMarks = {value:t.concrete_marks}; sh.uniforms.cRamp = {value:ramp};
          sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec3 vCPos; varying vec3 vCHalf;
            uniform sampler2D cTop, cTopN, cMarks; uniform vec4 cRamp;`)
          .replace('#include <map_fragment>', `
            vec3 cN = normalize(vHiDir), cA = abs(cN), cT, cB, cTo;
            float cUp = step(.6, cN.y), cDown = step(.6, -cN.y), cSide = 1.0-cUp-cDown;
            float cDist = length(vViewPosition), cNear = 1.0-smoothstep(7.0, 16.0, cDist);
            vec2 cUv; float cAlong;                                  // metres across this face
            if (cSide < .5){ cUv = vHiPos.xz; cT = vec3(1,0,0); cB = vec3(0,0,1); }
            else if (cA.x > cA.z){ cUv = vHiPos.zy+vec2(1.7,0.0); cT = vec3(0,0,1); cB = vec3(0,1,0); }
            else { cUv = vHiPos.xy; cT = vec3(1,0,0); cB = vec3(0,1,0); }
            /* how far the nearest edge is, and which way */
            vec3 cE = vCHalf-abs(vCPos), cSgn = sign(vCPos);
            float cPost = cSide*step(max(vCHalf.x, vCHalf.z), .4)*step(1.2, vCHalf.y);
            bool cOnRamp = vHiPos.z > cRamp.y+.32 && vHiPos.z < cRamp.w+.01 && vHiPos.x > cRamp.x-.01 && vHiPos.x < cRamp.z+.01;
            if (cOnRamp){
              vec2 w = vHiPos.xz-cRamp.xy, l = cRamp.zw-vHiPos.xz;
              cE = vec3(min(w.x, l.x), 9.0, 9.0); cSgn = vec3(w.x < l.x ? -1.0 : 1.0, 0, 0);
              if (cSide > .5){ cE = vec3(9.0, (cRamp.w-vHiPos.z)*(4.42/9.5)-vHiPos.y, 9.0); cSgn = vec3(0,1,0); }
              cPost = 0.0;
            }
            cE += step(.6, cA)*9.0;
            float cEdge = min(cE.x, min(cE.y, cE.z));
            cTo = cEdge==cE.x ? vec3(cSgn.x,0,0) : cEdge==cE.y ? vec3(0,cSgn.y,0) : vec3(0,0,cSgn.z);
            vec2 cBuv = cUv/4.0;
            if (cPost > .5)                                          // columns were boarded upright, each a little differently
              cBuv = vec2(vHiPos.y+(vHiPos.z-vCPos.z)*1.37, dot(vCPos, cT)+cN.x*.3+cN.z*.45)/4.0;
            vec3 cMk = texture2D(cMarks, cUv/6.0+vec2(.13,.37)).rgb;
            float cBig = hiNoise(cUv*.21+cN.xz*7.0+3.1), cMid = hiNoise(cUv*1.3+cN.xz*5.0), cFine = hiNoise(cUv*17.0);
            float cPool = cMk.b*.7+cBig*.3, cWet = 0.0;

            /* arrises: knocked, worn back to the stone */
            float cBite = cEdge-.028*smoothstep(.45, .95, cMid)-.012*cFine;
            float cChip = (1.0-smoothstep(.002, .012+cDist*.0012, cBite))*(1.0-smoothstep(14.0, 30.0, cDist));
            float cRub = (1.0-smoothstep(.0, .09, cEdge))*(1.0-smoothstep(20.0, 40.0, cDist));
            float cFlatten = max(cUp, cChip);
            vec3 cCol = vec3(0.0);                                 // most dots need only one of the two pictures
            if (cFlatten < 1.0) cCol = mapTexelToLinear(texture2D(map, cBuv)).rgb*(1.0-cFlatten);
            if (cFlatten > 0.0) cCol += mapTexelToLinear(texture2D(cTop, cUv/2.4)).rgb*cFlatten;
            cCol *= .90+.20*cBig;

            if (cSide > .5){
              /* water runs down from the top edge; splash and tyres mark the foot */
              float cFall = cOnRamp ? cE.y : vCHalf.y-vCPos.y;
              float cRun = smoothstep(.42, .85, cMk.r)*(.35+.65*exp(-cFall*1.1));
              cCol *= 1.0-.37*cRun; cCol = mix(cCol, vec3(.30,.285,.25), .22*smoothstep(.40, .12, cMk.r)*exp(-cFall*.8));
              cCol = mix(cCol, cCol*vec3(1.02,.52,.25), min(1.0, 1.25*cMk.g));
              float cFoot = 1.0-smoothstep(.02, .30+.30*cMid, vHiPos.y+.06*cFine);
              cCol = mix(cCol, vec3(.105,.088,.066), .50*cFoot); cWet = .3*cFoot;
              float cScuff = smoothstep(.62, .85, hiNoise(vec2(cUv.x*1.1, vHiPos.y*34.0)))*smoothstep(.10,.22,vHiPos.y)*(1.0-smoothstep(.45,.62,vHiPos.y))*smoothstep(.45,.75,cMid);
              cCol *= 1.0-.38*cScuff*(1.0-smoothstep(12.0, 24.0, cDist));
            } else if (cDown > .5){
              /* water that came through the slab: a damp middle, a dark tide line, a white crust of lime */
              float cDamp = smoothstep(.63, .75, cPool), cTide = smoothstep(.615,.65,cPool)*(1.0-smoothstep(.65,.77,cPool));
              float cLime = smoothstep(.54,.61,cPool)*(1.0-smoothstep(.61,.65,cPool))*(.3+.7*cFine);
              cCol = mix(cCol, vec3(dot(cCol, vec3(.3,.5,.2))), .45);   // greyer: the light under here is yellow already
              cCol *= 1.0-.22*smoothstep(.45,.85,cBig)+.08;            // soot
              cCol *= 1.0-.13*cDamp-.15*cTide; cCol = mix(cCol, vec3(.34,.33,.30), .28*cLime);
              cCol *= mix(vec3(1), vec3(1.03,.94,.84), max(cTide, .4*cDamp));
              cCol = mix(cCol, cCol*vec3(1.05,.66,.42), .6*cMk.g);
              cWet = .5*cDamp;
            } else {
              /* dust, and the rings that puddles leave */
              float cPud = smoothstep(.57, .68, cPool), cRing = smoothstep(.55,.59,cPool)*(1.0-smoothstep(.59,.66,cPool));
              cCol *= 1.09-.24*cPud-.17*cRing; cWet = .55*cPud;
              cCol = mix(cCol, vec3(.235,.215,.178), .42*smoothstep(.50, .30, cPool));
              vec2 cQ = abs(fract(vHiPos.xz/3.5+.5)-.5)*3.5;             // decks were sawn into 3.5 m bays
              float cBay = max(vCHalf.x, vCHalf.z) > 3.0 ? min(cQ.x, cQ.y) : 9.0;
              if (cOnRamp){
                /* boots and barrows polish the middle and leave the dirt at the sides */
                float cSideways = min(vHiPos.x-cRamp.x, cRamp.z-vHiPos.x), cWalk = smoothstep(.45, 1.25, cSideways+.5*cMid);
                cCol *= mix(.80, 1.07, cWalk);
                cCol *= 1.0-.34*smoothstep(.45,.85,cMk.r)*(1.0-.6*cWalk)-.14*smoothstep(.5,.9,cMk.r);   // rain runs down it
                cCol = mix(cCol, vec3(.13,.112,.088), .45*(1.0-smoothstep(0.0, .5+.3*cMid, cRamp.w-vHiPos.z)));
                /* combed for grip, and cast in three bays */
                float cGroove = smoothstep(.35, .95, abs(fract(vHiPos.z*12.0)*2.0-1.0))*(1.0-.6*cWalk*cMid);
                cCol *= 1.0-.20*cGroove*(1.0-smoothstep(4.0, 11.0, cDist));
                cBay = abs(fract((cRamp.w-vHiPos.z)/3.17+.5)-.5)*3.17;
              }
              cCol *= 1.0-.42*(1.0-smoothstep(.004, .013+cDist*.0015, cBay))-.12*(1.0-smoothstep(.0,.16,cBay));
            }
            cCol *= 1.03+.16*cRub+.10*cChip;
            diffuseColor.rgb *= cCol;`)
          .replace('#include <roughnessmap_fragment>', `
            float roughnessFactor = clamp(roughness*(1.0-.42*cWet)-.05*cRub, .45, 1.0);`)
          .replace('#include <normal_fragment_maps>', `{
            vec3 n = cN;
            #ifdef USE_NORMALMAP
              vec2 b = vec2(0.0), f = vec2(0.0);
              if (cFlatten < 1.0) b = texture2D(normalMap, cBuv).xy*2.0-1.0;
              if (cFlatten > 0.0) f = texture2D(cTopN, cUv/2.4).xy*2.0-1.0;
              if (cPost > .5) b = b.yx;
              b = mix(b, f, cFlatten)*normalScale;
              n = normalize(cN+cT*b.x+cB*b.y);
            #endif
            /* a rounded, broken arris catches the light */
            n = normalize(n+cTo*.75*(1.0-smoothstep(0.0, .022, cBite))*cNear);
            normal = normalize((viewMatrix*vec4(n, 0.0)).xyz); }`);
        }
      };
    }
  };
})());
