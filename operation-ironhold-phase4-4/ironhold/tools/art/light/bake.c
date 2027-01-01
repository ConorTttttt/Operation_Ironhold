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
static void grow(float*lo,float*hi,const T*q){V p[3]={q->a,add(q->a,q->e1),add(q->a,q->e2)};for(int j=0;j<3;j++){float c[3]={p[j].x,p[j].y,p[j].z};for(int k=0;k<3;k++){lo[k]=fminf(lo[k],c[k]-1e-4f);hi[k]=fmaxf(hi[k],c[k]+1e-4f);}}}
static float mid(const T*q,int k){V p=add(q->a,mul(add(q->e1,q->e2),1/3.f));return k==0?p.x:k==1?p.y:p.z;}
static float side(const float*lo,const float*hi){float a=hi[0]-lo[0],b=hi[1]-lo[1],c=hi[2]-lo[2];return a<0?0:a*b+b*c+c*a;}
/* splits where rays will have the least to test */
#define BINS 16
static inline int bin(float c,float lo,float m){int e=(int)((c-lo)*m);return e<0?0:e>=BINS?BINS-1:e;}   /* rounding can land just outside */
static void build(int id,int l,int n){N*o=&nd[id];for(int k=0;k<3;k++){o->lo[k]=1e9;o->hi[k]=-1e9;}for(int i=l;i<l+n;i++)grow(o->lo,o->hi,t+i);
  if(n<=2){o->l=l;o->n=n;return;}
  float lo[3]={1e9,1e9,1e9},hi[3]={-1e9,-1e9,-1e9},best=1e30f;int bk=-1,bb=0;for(int i=l;i<l+n;i++)for(int k=0;k<3;k++){float c=mid(t+i,k);lo[k]=fminf(lo[k],c);hi[k]=fmaxf(hi[k],c);}
  for(int k=0;k<3;k++){if(hi[k]-lo[k]<1e-5f)continue;struct{float lo[3],hi[3];int n;}b[BINS],q;for(int i=0;i<BINS;i++){b[i].n=0;for(int e=0;e<3;e++){b[i].lo[e]=1e9;b[i].hi[e]=-1e9;}}
    float m=BINS*.9999f/(hi[k]-lo[k]);for(int i=l;i<l+n;i++){int e=bin(mid(t+i,k),lo[k],m);b[e].n++;grow(b[e].lo,b[e].hi,t+i);}
    float right[BINS];q=b[BINS-1];for(int i=BINS-1;i>0;i--){if(i<BINS-1){q.n+=b[i].n;for(int e=0;e<3;e++){q.lo[e]=fminf(q.lo[e],b[i].lo[e]);q.hi[e]=fmaxf(q.hi[e],b[i].hi[e]);}}right[i]=side(q.lo,q.hi)*q.n;}
    q=b[0];for(int i=1;i<BINS;i++){if(i>1){q.n+=b[i-1].n;for(int e=0;e<3;e++){q.lo[e]=fminf(q.lo[e],b[i-1].lo[e]);q.hi[e]=fmaxf(q.hi[e],b[i-1].hi[e]);}}float c=side(q.lo,q.hi)*q.n+right[i];if(q.n&&q.n<n&&c<best){best=c;bk=k;bb=i;}}}
  int cut=l+n/2;if(bk>=0){float m=BINS*.9999f/(hi[bk]-lo[bk]);cut=l;for(int i=l;i<l+n;i++)if(bin(mid(t+i,bk),lo[bk],m)<bb){T x=t[i];t[i]=t[cut];t[cut++]=x;}}
  int c=nn;nn+=2;nd[id].l=c;nd[id].n=0;build(c,l,cut-l);build(c+1,cut,l+n-cut);}
static inline float enter(const N*q,V o,V i,float far){float a=(q->lo[0]-o.x)*i.x,b=(q->hi[0]-o.x)*i.x,c=(q->lo[1]-o.y)*i.y,e=(q->hi[1]-o.y)*i.y,f=(q->lo[2]-o.z)*i.z,g=(q->hi[2]-o.z)*i.z;
  float n=fmaxf(fmaxf(fminf(a,b),fminf(c,e)),fmaxf(fminf(f,g),0)),x=fminf(fminf(fmaxf(a,b),fmaxf(c,e)),fminf(fmaxf(f,g),far));return n>x?1e30f:n;}
static int hit(V o,V d,float*tm,int any){V i=v(1/d.x,1/d.y,1/d.z);struct{int n;float at;}st[128];int s=0,h=-1;st[0].n=0;st[s++].at=enter(nd,o,i,*tm);
  while(s){s--;if(st[s].at>=*tm)continue;N*q=&nd[st[s].n];
    if(!q->n){int a=q->l,b=a+1;float x=enter(nd+a,o,i,*tm),y=enter(nd+b,o,i,*tm);if(x<y){int k=a;a=b;b=k;float z=x;x=y;y=z;}   /* the nearer one goes on top */
      if(x<1e29f){st[s].n=a;st[s++].at=x;}if(y<1e29f){st[s].n=b;st[s++].at=y;}continue;}
    for(int k=q->l;k<q->l+q->n;k++){T*r=&t[k];V p=cross(d,r->e2);float de=dot(r->e1,p);if(fabsf(de)<1e-12f)continue;float id=1/de;V u=sub(o,r->a);float bu=dot(u,p)*id;if(bu<0||bu>1)continue;V w=cross(u,r->e1);float bv=dot(d,w)*id;if(bv<0||bu+bv>1)continue;float z=dot(r->e2,w)*id;if(z>1e-4f&&z<*tm){*tm=z;h=k;if(any)return h;}}}
  return h;}
static const V v_0={0,0,0}; static unsigned rn(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return*s;} static float r1(unsigned*s){return (rn(s)>>8)/16777216.f;}
static V around(V n,float u,float w){float r=sqrtf(u),a=6.2831853f*w;V b=norm(cross(fabsf(n.x)>.7f?v(0,1,0):v(1,0,0),n)),c=cross(n,b);return norm(add(add(mul(b,r*cosf(a)),mul(c,r*sinf(a))),mul(n,sqrtf(fmaxf(0,1-u)))));}
/* What lamp l would give a white surface at o that faces it, if nothing were in the way. *w: the way to it, *m: how far. */
static V beam(const L*l,V o,float u,float v,V*w,float*m){float r=l->r*sqrtf(u),a=6.2831853f*v;V to=sub(add(l->p,add(mul(l->b1,r*cosf(a)),mul(l->b2,r*sinf(a)))),o);
  float q=dot(to,to);*m=sqrtf(q);*w=mul(to,1/fmaxf(*m,1e-4f));if(l->cone>3.1f)return mul(l->c,1/(q+.02f));
  float c=-dot(*w,l->d);if(c<=l->edge)return v_0;float k=l->cone>1.56f?c:fminf(1,(c-l->edge)/(.35f*(1-l->edge)));return mul(l->c,k*(l->cone>1.56f?1:k*(3-2*k))/(q+.02f));}
static int clear(V o,V w,float m){float q=m-.004f;return q<=0||hit(o,w,&q,1)<0;}
/* Most lamps are behind a wall: for each 2 m of the map, those that light some of it */
static int *near_=0,G[3]; static float g0[3];
static const int*lamps(V p){float q[3]={p.x,p.y,p.z};int c[3];for(int k=0;k<3;k++){c[k]=(int)((q[k]-g0[k])/2);c[k]=c[k]<0?0:c[k]>=G[k]?G[k]-1:c[k];}return near_+(size_t)((c[2]*G[1]+c[1])*G[0]+c[0])*(nl+1);}
static void gather(float x0,float y0,float z0,float w,float h,float d){g0[0]=x0;g0[1]=y0;g0[2]=z0;G[0]=w/2+1;G[1]=h/2+1;G[2]=d/2+1;int n=G[0]*G[1]*G[2];near_=calloc((size_t)n*(nl+1),sizeof(int));
  #pragma omp parallel for schedule(dynamic,8)
  for(int i=0;i<n;i++){unsigned s=i*2654435761u+5;s|=1;int*o=near_+(size_t)i*(nl+1),m=0;for(int l=0;l<nl;l++)for(int k=0;k<40;k++){V p=v(x0+2*(i%G[0]+r1(&s)),y0+2*(i/G[0]%G[1]+r1(&s)),z0+2*(i/G[0]/G[1]+r1(&s))),w;float far;
    V e=beam(&lamp[l],p,r1(&s),r1(&s),&w,&far);if(e.x+e.y+e.z>.006f&&clear(p,w,far)){o[++m]=l;break;}}o[0]=m;}}
/* one lamp's share of the light at p on a surface facing n, picked by how much each could give */
static V lit(V p,V n,unsigned*s){float all=0,mm1;V w,got=v_0;float won=0;V way=v_0;float far=0;
  const int*ls=lamps(p);for(int i=1;i<=ls[0];i++){V e=beam(&lamp[ls[i]],p,r1(s),r1(s),&w,&mm1);float c=dot(n,w);if(c<=0)continue;e=mul(e,c);float k=e.x+e.y+e.z;if(k<=0)continue;all+=k;if(r1(s)*all<k){won=k;got=e;way=w;far=mm1;}}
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
  fclose(f);gather(x0,y0,z0,(X-1)*st,(Y-1)*st,(Z-1)*st);float px=(X-1)*st/W,pz=(Z-1)*st/H;
  float*o=calloc((size_t)X*Y*Z*13,4);
  #pragma omp parallel for schedule(dynamic,16)
  for(int i=0;i<X*Y*Z;i++){V p=v(x0+(i%X)*st+.0013f,fmaxf(.06f,y0+(i/X%Y)*st)+.0017f,z0+(i/X/Y)*st+.0011f);unsigned s=i*2654435761u+7;s|=1;float*q=o+(size_t)i*13;int bk=0;float j=r1(&s),j2=r1(&s);
    for(int k=0;k<RP;k++){float y=1-2*(k+j)/RP,r=sqrtf(fmaxf(0,1-y*y)),w=6.2831853f*(k*.61803399f+j2);V d=v(r*cosf(w),y,r*sinf(w));int g=0;V l=look(p,d,&s,&g);bk+=g;float L[3]={l.x,l.y,l.z},D[3]={d.x,d.y,d.z};
      for(int e=0;e<3;e++){q[e]+=L[e]/RP;for(int h=0;h<3;h++)q[3+h*3+e]+=2*L[e]*D[h]/RP;}}      /* 3 from the sum, 2/3 from the cosine */
    const int*ls=lamps(p);for(int i=1;i<=ls[0];i++)for(int k=0;k<6;k++){V w;float far;V e=beam(&lamp[ls[i]],p,(k+r1(&s))/6,r1(&s),&w,&far);if(e.x+e.y+e.z<.002f){if(!k)break;continue;}if(!clear(p,w,far))continue;
      float E[3]={e.x/24,e.y/24,e.z/24},D[3]={w.x,w.y,w.z};for(int b=0;b<3;b++){q[b]+=E[b];for(int h=0;h<3;h++)q[3+h*3+b]+=2*E[b]*D[h];}}
    q[12]=bk<RP*.12f;}
  sprintf(nm,"%s.vol",a[3]);f=fopen(nm,"wb");fwrite(o,4,(size_t)X*Y*Z*13,f);fclose(f);
  float*g=calloc((size_t)W*H*4,4);
  #pragma omp parallel for schedule(dynamic,4)
  for(int j=0;j<H;j++)for(int i0=0;i0<W;i0++){const int i=i0;unsigned s=(j*W+i)*2654435761u+13;s|=1;float*q=g+(size_t)(j*W+i)*4;int bk=0;float j1=r1(&s),j2=r1(&s);
    for(int k=0;k<RT;k++){V p=v(x0+(i+r1(&s))*px,.004f,z0+(j+r1(&s))*pz);int e=0;V l=look(p,around(v(0,1,0),(k+j1)/RT,fmodf(k*.61803399f+j2,1)),&s,&e);bk+=e;q[0]+=l.x/RT;q[1]+=l.y/RT;q[2]+=l.z/RT;}
    const int*ls=lamps(v(x0+(i0+.5f)*px,.004f,z0+(j+.5f)*pz));for(int i=1;i<=ls[0];i++)for(int k=0;k<12;k++){V w,p=v(x0+(i0+r1(&s))*px,.004f,z0+(j+r1(&s))*pz);float far;V e=beam(&lamp[ls[i]],p,(k+r1(&s))/12,r1(&s),&w,&far);if(e.x+e.y+e.z<.002f){if(!k)break;continue;}
      if(w.y>0&&clear(p,w,far)){q[0]+=e.x*w.y/12;q[1]+=e.y*w.y/12;q[2]+=e.z*w.y/12;}}
    q[3]=bk<RT*.3f;}
  sprintf(nm,"%s.gnd",a[3]);f=fopen(nm,"wb");fwrite(g,4,(size_t)W*H*4,f);fclose(f);printf("%d lamps, %d triangles, %dx%dx%d probes, %dx%d ground\n",nl,m,X,Y,Z,W,H);return 0;}
