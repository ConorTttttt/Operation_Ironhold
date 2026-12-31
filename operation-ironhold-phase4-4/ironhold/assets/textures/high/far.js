HIGH.add('far', {pictures:{}, look:m => ({key:m.name, patch(sh){
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(0.3,1.0,0.3)*(0.5+hiNoise(vHiPos.xy*0.2+vHiDir.xz));'); }})});
