HIGH.add('crates', {pictures:{}, look:m => ({patch(sh){
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(0.3,0.3,1.0);'); }})});
