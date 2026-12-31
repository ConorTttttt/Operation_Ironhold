/* The scanned barrels, tyres and cardboard boxes for the higher graphics levels: the same props
   with twice as sharp pictures. Made by tools/art/scans/build-scanned-props.py from Poly Haven's CC0 scans. */
HIGH.add('scans', (() => {
  const pictures = {};
  for (const n of ['barrel', 'tyre', 'box']){
    pictures['scan_'+n] = {aniso:8, flat:'#606060'};
    pictures['scan_'+n+'_n'] = {srgb:false, aniso:2, flat:'#8080ff'};
  }
  return {pictures, look(m, t){
    const n = m.userData.scan;
    return {map:t['scan_'+n], normalMap:t['scan_'+n+'_n'], key:n, patch(){}};
  }};
})());
