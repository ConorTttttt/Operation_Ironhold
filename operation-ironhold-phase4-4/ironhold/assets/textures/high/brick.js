HIGH.add('brick', {
  pictures:{brick:{}, brick_n:{srgb:false, aniso:2, flat:'#8080ff'}},
  look:(m, t) => ({map:t.brick, normalMap:t.brick_n, patch(sh){
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(0.2,1.0,0.2)*(0.5+hiNoise(vHiPos.xy*3.0));'); }})
});
