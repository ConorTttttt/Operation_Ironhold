HIGH.add('guns', {pictures:{}, look:m => ({patch(sh){
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(1.0,0.3,1.0);'); }})});
