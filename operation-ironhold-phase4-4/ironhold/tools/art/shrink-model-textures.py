"""Limits the size of the pictures inside the .glb models, by what each model is for.
Usage: python3 shrink-model-textures.py <assets folder>   (rewrites the files; needs Pillow)"""
import struct,json,io,sys,os
from PIL import Image
A=sys.argv[1]
# largest side by file and use
RULES={'weapons/*_fp':dict(base=1024,mr=512,n=1024),'hands':dict(base=1024,mr=256,n=512),'_world':dict(base=512,mr=256,n=512),
 '_lod1':dict(base=256,mr=256,n=256),'soldier':dict(base=1024,mr=256,n=512),'containers':dict(base=1024,n=512)}
def rule(f):
    if 'hands' in f:return RULES['hands']
    for k in ('_world','_lod1','soldier','containers'):
        if k in f:return RULES[k]
    return RULES['weapons/*_fp']
for d,_,fs in os.walk(A):
  for name in sorted(fs):
    if not name.endswith('.glb'):continue
    f=os.path.join(d,name);b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);binc=b[20+n+8:]
    use={}
    for m in j.get('materials',[]):
        p=m.get('pbrMetallicRoughness',{})
        for k,v in (('base',p.get('baseColorTexture')),('mr',p.get('metallicRoughnessTexture')),('n',m.get('normalTexture')),('mr',m.get('occlusionTexture'))):
            if v:use[j['textures'][v['index']]['source']]=k
    new={}
    for i,im in enumerate(j['images']):
        v=j['bufferViews'][im['bufferView']];o=v.get('byteOffset',0);I=Image.open(io.BytesIO(binc[o:o+v['byteLength']]))
        most=rule(name)[use[i]]
        if max(I.size)<=most:continue
        s=most/max(I.size);J=I.resize((round(I.width*s),round(I.height*s)),Image.LANCZOS);o=io.BytesIO()
        if use[i]=='base' and J.mode in('RGBA','LA') : J.save(o,'PNG',optimize=True);mt='image/png'
        else: J.convert('RGB').save(o,'JPEG',quality=93,subsampling=0);mt='image/jpeg'
        new[im['bufferView']]=o.getvalue();im['mimeType']=mt
    out=b''
    for i,v in enumerate(j['bufferViews']):
        o=v.get('byteOffset',0);data=new.get(i,binc[o:o+v['byteLength']]);out+=b'\0'*(-len(out)%4);v['byteOffset']=len(out);v['byteLength']=len(data);out+=data
    out+=b'\0'*(-len(out)%4);j['buffers'][0]['byteLength']=len(out);J=json.dumps(j,separators=(',',':')).encode();J+=b' '*(-len(J)%4)
    r=b'glTF'+struct.pack('<II',2,28+len(J)+len(out))+struct.pack('<I',len(J))+b'JSON'+J+struct.pack('<I',len(out))+b'BIN\0'+out
    open(f,'wb').write(r);print(name,len(b)//1024,'->',len(r)//1024,'KB',len(new),'images')
