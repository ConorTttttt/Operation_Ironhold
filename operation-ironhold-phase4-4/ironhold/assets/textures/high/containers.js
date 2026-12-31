HIGH.add('containers', {
  pictures:{containers:{repeat:[1,1]}},
  look:(m, t) => ({patch(sh){
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(1.0,0.3,0.3)*(0.5+hiNoise(vHiPos.xz*3.0+vHiPos.y));'); }})
});
