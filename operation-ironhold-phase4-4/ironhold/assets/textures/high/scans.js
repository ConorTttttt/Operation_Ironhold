/* The scanned tyres for the higher graphics levels: the same shape with twice as sharp pictures.
   Made by tools/art/scans/build-scanned-props.py from a Poly Haven scan (CC0). */
HIGH.add('scans', {
  pictures:{scan_tyre:{aniso:8, flat:'#2c2c2c'}, scan_tyre_n:{srgb:false, aniso:2, flat:'#8080ff'}},
  look:(m, t) => ({map:t.scan_tyre, normalMap:t.scan_tyre_n, patch(){}})
});
