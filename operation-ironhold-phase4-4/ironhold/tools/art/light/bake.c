/* Works out light that has bounced, for a map's fixed shapes, and all light from its lamps. Direct sun is left out:
   the game draws that live. scene.bin and light.txt come from export.cjs.
   bake scene.bin light.txt OUT raysPerProbe raysPerTexel
   OUT.vol: per probe 12 floats, light from all round (rgb) and which way it leans (rgb for x, y, z), then 1 if usable
   OUT.gnd: per ground texel rgb, light falling on the floor, then 1 if usable
   Units: what a white surface would send back, as three.js counts it, so the numbers replace its flat light directly. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <omp.h>
typedef struct{float x,y,z;}V; typedef struct{V a,e1,e2,n,c;}T; typedef struct{float lo[3],hi[3];int l,n;}N;
static V v(float x,float y,float z){V r={x,y,z};return r;} static V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);} static V sub(V a,V b){return v(a.x-b.x,a.y-b.y,a.z-b.z);}
static V mul(V a,float s){return v(a.x*s,a.y*s,a.z*s);} static V mm(V a,V b){return v(a.x*b.x,a.y*b.y,a.z*b.z);} static float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static V cross(V a,V b){return v(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);} static V norm(V a){return mul(a,1/sqrtf(dot(a,a)));}
static T*t; static N*nd; static int nn=0; static V SUN,SUNC,SKY;
typedef struct{V p,c,d,b1,b2;float r,cone,edge;}L; static L*lamp; static int nl=0;
static int ax; static float cen(const T*a){V p=add(a->a,mul(add(a->e1,a->e2),1/3.f));return ax==0?p.x:ax==1?p.y:p.z;}
static int cmp(const void*a,const void*b){float d=cen(a)-cen(b);return (d>0)-(d<0);}
static void build(int id,int l,int n){N*o=&nd[id];for(int k=0;k<3;k++){o->lo[k]=1e9;o->hi[k]=-1e9;}
  for(int i=l;i<l+n;i++){V p[3]={t[i].a,add(t[i].a,t[i].e1),add(t[i].a,t[i].e2)};for(int j=0;j<3;j++){float q[3]={p[j].x,p[j].y,p[j].z};for(int k=0;k<3;k++){o->lo[k]=fminf(o->lo[k],q[k]-1e-4f);o->hi[k]=fmaxf(o->hi[k],q[k]+1e-4f);}}}
  if(n<=4){o->l=l;o->n=n;return;}
  float lo[3]={1e9,1e9,1e9},hi[3]={-1e9,-1e9,-1e9};for(int i=l;i<l+n;i++)for(ax=0;ax<3;ax++){float c=cen(&t[i]);lo[ax]=fminf(lo[ax],c);hi[ax]=fmaxf(hi[ax],c);}
  int b=0;for(int k=1;k<3;k++)if(hi[k]-lo[k]>hi[b]-lo[b])b=k;ax=b;qsort(t+l,n,sizeof(T),cmp);
  int c=nn;nn+=2;nd[id].l=c;nd[id].n=0;build(c,l,n/2);build(c+1,l+n/2,n-n/2);}
static int hit(V o,V d,float*tm,int any){V i=v(1/d.x,1/d.y,1/d.z);int st[64],s=0,h=-1;st[s++]=0;
  while(s){N*q=&nd[st[--s]];float a=(q->lo[0]-o.x)*i.x,b=(q->hi[0]-o.x)*i.x,c=(q->lo[1]-o.y)*i.y,e=(q->hi[1]-o.y)*i.y,f=(q->lo[2]-o.z)*i.z,g=(q->hi[2]-o.z)*i.z;
    float n=fmaxf(fmaxf(fminf(a,b),fminf(c,e)),fmaxf(fminf(f,g),0)),x=fminf(fminf(fmaxf(a,b),fmaxf(c,e)),fminf(fmaxf(f,g),*tm));if(n>x)continue;
    if(!q->n){st[s++]=q->l;st[s++]=q->l+1;continue;}
    for(int k=q->l;k<q->l+q->n;k++){T*r=&t[k];V p=cross(d,r->e2);float de=dot(r->e1,p);if(fabsf(de)<1e-12f)continue;float id=1/de;V u=sub(o,r->a);float bu=dot(u,p)*id;if(bu<0||bu>1)continue;V w=cross(u,r->e1);float bv=dot(d,w)*id;if(bv<0||bu+bv>1)continue;float z=dot(r->e2,w)*id;if(z>1e-4f&&z<*tm){*tm=z;h=k;if(any)return h;}}}
  return h;}
static const V v_0={0,0,0}; static unsigned rn(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return*s;} static float r1(unsigned*s){return (rn(s)>>8)/16777216.f;}
static V around(V n,float u,float w){float r=sqrtf(u),a=6.2831853f*w;V b=norm(cross(fabsf(n.x)>.7f?v(0,1,0):v(1,0,0),n)),c=cross(n,b);return norm(add(add(mul(b,r*cosf(a)),mul(c,r*sinf(a))),mul(n,sqrtf(fmaxf(0,1-u)))));}
/* What lamp l would give a white surface at o that faces it, if nothing were in the way. *w: the way to it, *m: how far. */
static V beam(const L*l,V o,float u,float v,V*w,float*m){float r=l->r*sqrtf(u),a=6.2831853f*v;V to=sub(add(l->p,add(mul(l->b1,r*cosf(a)),mul(l->b2,r*sinf(a)))),o);
  float q=dot(to,to);*m=sqrtf(q);*w=mul(to,1/fmaxf(*m,1e-4f));if(l->cone>3.1f)return mul(l->c,1/(q+.02f));
  float c=-dot(*w,l->d);if(c<=l->edge)return v_0;float k=l->cone>1.56f?c:fminf(1,(c-l->edge)/(.35f*(1-l->edge)));return mul(l->c,k*(l->cone>1.56f?1:k*(3-2*k))/(q+.02f));}
static int clear(V o,V w,float m){float q=m-.004f;return q<=0||hit(o,w,&q,1)<0;}
/* one lamp's share of the light at p on a surface facing n, picked by how much each could give */
static V lit(V p,V n,unsigned*s){float all=0,mm1;V w,got=v_0;float won=0;V way=v_0;float far=0;
  for(int i=0;i<nl;i++){V e=beam(&lamp[i],p,r1(s),r1(s),&w,&mm1);float c=dot(n,w);if(c<=0)continue;e=mul(e,c);float k=e.x+e.y+e.z;if(k<=0)continue;all+=k;if(r1(s)*all<k){won=k;got=e;way=w;far=mm1;}}
  return won>0&&clear(p,way,far)?mul(got,all/won):v_0;}
/* light arriving at o from direction d; *back counts a first hit from inside something */
static V look(V o,V d,unsigned*s,int*back){V sum=v(0,0,0),w=v(1,1,1);
  for(int b=0;b<6;b++){float tm=1e6;int h=hit(o,d,&tm,0);
    if(h<0)return d.y>0?add(sum,mm(w,SKY)):sum;                       /* sky; below the horizon there is nothing */
    T*r=&t[h];V n=r->n;if(dot(n,d)>0){if(!b)*back=1;n=mul(n,-1);}
    w=mm(w,r->c);V p=add(add(o,mul(d,tm)),mul(n,2e-3f));
    float c=dot(n,SUN);if(c>0){float q=1e6;if(hit(p,SUN,&q,1)<0)sum=add(sum,mul(mm(w,SUNC),c));}
    if(nl)sum=add(sum,mm(w,lit(p,n,s)));
    if(b>2){float k=fmaxf(w.x,fmaxf(w.y,w.z))*2;if(k<1){if(r1(s)>k)return sum;w=mul(w,1/k);}}
    o=p;d=around(n,r1(s),r1(s));}
  return sum;}
int main(int c,char**a){FILE*f=fopen(a[1],"rb");fseek(f,0,SEEK_END);int n=ftell(f)/48;rewind(f);float*b=malloc(n*48);if(fread(b,48,n,f)!=(size_t)n)return 1;fclose(f);
  t=malloc(sizeof(T)*n);nd=malloc(sizeof(N)*2*n+99);int m=0;for(int i=0;i<n;i++){float*q=b+i*12;V p=v(q[0],q[1],q[2]);T r;r.a=p;r.e1=sub(v(q[3],q[4],q[5]),p);r.e2=sub(v(q[6],q[7],q[8]),p);V x=cross(r.e1,r.e2);if(dot(x,x)<1e-14f)continue;r.n=norm(x);r.c=v(q[9],q[10],q[11]);t[m++]=r;}
  nn=1;build(0,0,m);
  float x0,y0,z0,st;int X,Y,Z,W,H,RP=atoi(a[4]),RT=atoi(a[5]);char nm[300];f=fopen(a[2],"r");
  if(fscanf(f,"%f%f%f%d%d%d%f%d%d%f%f%f%f%f%f%f%f%f%d",&x0,&y0,&z0,&X,&Y,&Z,&st,&W,&H,&SUN.x,&SUN.y,&SUN.z,&SUNC.x,&SUNC.y,&SUNC.z,&SKY.x,&SKY.y,&SKY.z,&nl)!=19)return 1;
  SUN=norm(SUN);lamp=malloc(sizeof(L)*(nl+1));
  for(int i=0;i<nl;i++){L*l=&lamp[i];if(fscanf(f,"%f%f%f%f%f%f%f%f%f%f%f",&l->p.x,&l->p.y,&l->p.z,&l->c.x,&l->c.y,&l->c.z,&l->r,&l->d.x,&l->d.y,&l->d.z,&l->cone)!=11)return 1;
    l->d=norm(l->d);l->cone*=3.14159265f/180;l->edge=l->cone>1.56f?0:cosf(l->cone);l->b1=norm(cross(fabsf(l->d.x)>.7f?v(0,1,0):v(1,0,0),l->d));l->b2=cross(l->d,l->b1);}
  fclose(f);float px=(X-1)*st/W,pz=(Z-1)*st/H;
  float*o=calloc((size_t)X*Y*Z*13,4);
  #pragma omp parallel for schedule(dynamic,16)
  for(int i=0;i<X*Y*Z;i++){V p=v(x0+(i%X)*st+.0013f,fmaxf(.06f,y0+(i/X%Y)*st)+.0017f,z0+(i/X/Y)*st+.0011f);unsigned s=i*2654435761u+7;s|=1;float*q=o+(size_t)i*13;int bk=0;float j=r1(&s),j2=r1(&s);
    for(int k=0;k<RP;k++){float y=1-2*(k+j)/RP,r=sqrtf(fmaxf(0,1-y*y)),w=6.2831853f*(k*.61803399f+j2);V d=v(r*cosf(w),y,r*sinf(w));int g=0;V l=look(p,d,&s,&g);bk+=g;float L[3]={l.x,l.y,l.z},D[3]={d.x,d.y,d.z};
      for(int e=0;e<3;e++){q[e]+=L[e]/RP;for(int h=0;h<3;h++)q[3+h*3+e]+=2*L[e]*D[h]/RP;}}      /* 3 from the sum, 2/3 from the cosine */
    for(int i=0;i<nl;i++)for(int k=0;k<6;k++){V w;float far;V e=beam(&lamp[i],p,(k+r1(&s))/6,r1(&s),&w,&far);if(e.x+e.y+e.z<.002f){if(!k)break;continue;}if(!clear(p,w,far))continue;
      float E[3]={e.x/24,e.y/24,e.z/24},D[3]={w.x,w.y,w.z};for(int b=0;b<3;b++){q[b]+=E[b];for(int h=0;h<3;h++)q[3+h*3+b]+=2*E[b]*D[h];}}
    q[12]=bk<RP*.12f;}
  sprintf(nm,"%s.vol",a[3]);f=fopen(nm,"wb");fwrite(o,4,(size_t)X*Y*Z*13,f);fclose(f);
  float*g=calloc((size_t)W*H*4,4);
  #pragma omp parallel for schedule(dynamic,4)
  for(int j=0;j<H;j++)for(int i0=0;i0<W;i0++){const int i=i0;unsigned s=(j*W+i)*2654435761u+13;s|=1;float*q=g+(size_t)(j*W+i)*4;int bk=0;float j1=r1(&s),j2=r1(&s);
    for(int k=0;k<RT;k++){V p=v(x0+(i+r1(&s))*px,.004f,z0+(j+r1(&s))*pz);int e=0;V l=look(p,around(v(0,1,0),(k+j1)/RT,fmodf(k*.61803399f+j2,1)),&s,&e);bk+=e;q[0]+=l.x/RT;q[1]+=l.y/RT;q[2]+=l.z/RT;}
    for(int i=0;i<nl;i++)for(int k=0;k<12;k++){V w,p=v(x0+(i0+r1(&s))*px,.004f,z0+(j+r1(&s))*pz);float far;V e=beam(&lamp[i],p,(k+r1(&s))/12,r1(&s),&w,&far);if(e.x+e.y+e.z<.002f){if(!k)break;continue;}
      if(w.y>0&&clear(p,w,far)){q[0]+=e.x*w.y/12;q[1]+=e.y*w.y/12;q[2]+=e.z*w.y/12;}}
    q[3]=bk<RT*.3f;}
  sprintf(nm,"%s.gnd",a[3]);f=fopen(nm,"wb");fwrite(g,4,(size_t)W*H*4,f);fclose(f);printf("%d lamps, %d triangles, %dx%dx%d probes, %dx%d ground\n",nl,m,X,Y,Z,W,H);return 0;}
