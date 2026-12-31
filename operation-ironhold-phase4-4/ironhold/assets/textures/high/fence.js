HIGH.add('fence', {pictures:{}, look:() => ({patch(sh){
  sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = vec3(1.0,0.0,0.0);'); }})});
