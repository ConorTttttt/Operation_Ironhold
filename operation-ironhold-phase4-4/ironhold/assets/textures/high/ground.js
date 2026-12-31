HIGH.add('ground', {
  pictures:{ground:{repeat:[9,9]}},
  look:(m, t) => ({patch(sh){
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(0.3,0.3,1.0)*(0.5+hiNoise(vHiPos.xz*3.0+vHiPos.y));'); }})
});
