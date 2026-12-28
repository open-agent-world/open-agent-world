// Bake static accessibility, diffuse sky, paper-lantern radiance and sun bounce.
// The input is triangle soup in house coordinates. No character, doors or camera.
#include <algorithm>
#include <cmath>
#include <fstream>
#include <vector>
using namespace std;
constexpr int X=272,Y=104,Z=344, N=X*Y*Z;
constexpr float cell=.08f;
struct Vec {
    float x,y,z;
    Vec operator+(Vec p)const{return {x+p.x,y+p.y,z+p.z};}
    Vec operator-(Vec p)const{return {x-p.x,y-p.y,z-p.z};}
    Vec operator*(float d)const{return {x*d,y*d,z*d};}
    float length2()const{return x*x+y*y+z*z;}
};
constexpr Vec origin{-10.88f,-.64f,-18.4f};
struct Light { Vec p; float size; };
struct Pixel { unsigned char r,g,b,a; };
static unsigned char solid[N],sunlit[N];
static Pixel out[N];
static float lamps[N];
inline int key(int x,int y,int z){return (z*Y+y)*X+x;}
inline bool inside(int x,int y,int z){
    return unsigned(x)<X && unsigned(y)<Y && unsigned(z)<Z;
}
inline unsigned char quant(float x){
    return min(255,max(0,4*int(64*x+.5f)));
}
// Centimetre-scale floor contact, packed as one channel per floor. Integrate
// occlusion over increasing radii so that raised objects cast softer shadows.
constexpr int W=X*8,H=Z*8;
static unsigned char nearFloor[2][W*H], contact[W*H][2];
void project(Vec start,Vec b,Vec c) {
    for(int level=0; level<2; ++level){
        Vec a=start;
        float base=3.36f*level;
        if(min({a.y,b.y,c.y})>base+1.1f || max({a.y,b.y,c.y})<base+.026f)continue;
        Vec u=b-a,v=c-a;
        if(u.length2()>v.length2())swap(u,v);
        if((u-v).length2()<u.length2()){
            a=a+v;
            u=u-v;
            v=v*(-1);
        }
        const int rows=1+int(sqrt(u.length2())*141);
        const int width=1+int(sqrt(v.length2())*141);
        for(int i=0;i<=rows;++i){
            float t=float(i)/rows;
            Vec p=a+u*t;
            if(p.y+min(.0f,v.y*(1-t))>base+1.1f || p.y+max(.0f,v.y*(1-t))<base+.026f)continue;
            int n=int(width*(1-t));
            for(int j=0;j<=n;++j){
                Vec q=p+v*(float(j)/width);
                float h=q.y-base;
                if(h<.026f || h>1.1f)continue;
                int x=int((q.x-origin.x)*100),z=int((q.z-origin.z)*100);
                if(unsigned(x)>=W || unsigned(z)>=H)continue;
                unsigned char& pixel=nearFloor[level][z*W+x];
                pixel=max<int>(pixel,255-int(200*h));
            }
        }
    }
}
void floorShadows(){
    vector<float> plane(W*H),temp(W*H),weight(W*H);
    constexpr int radii[]={1,4,11,29};
    constexpr int cutoff[]={238,205,138,32};
    constexpr float strength[]={.53f,.42f,.36f,.21f};
    for(int level=0;level<2;level++){
        fill(weight.begin(),weight.end(),1.f);
        for(int k=0;k<4;k++){
            int r=radii[k];
            float scale=1.f/(2*r+1);
            for(int i=0;i<W*H;i++)plane[i]=nearFloor[level][i]>=cutoff[k]?1.f:0.f;
            for(int pass=0;pass<2;pass++){
                for(int z=0;z<H;z++){
                    float sum=0;
                    int i=z*W;
                    for(int x=-r;x<W;x++){
                        if(x+r<W)sum+=plane[i+x+r];
                        if(x-r>0)sum-=plane[i+x-r-1];
                        if(x>=0)temp[i+x]=sum*scale;
                    }
                }
                for(int x=0;x<W;x++){
                    float sum=0;
                    for(int z=-r;z<H;z++){
                        if(z+r<H)sum+=temp[(z+r)*W+x];
                        if(z-r>0)sum-=temp[(z-r-1)*W+x];
                        if(z>=0)plane[z*W+x]=sum*scale;
                    }
                }
            }
            for(int i=0;i<W*H;i++)weight[i]*=1-strength[k]*clamp(plane[i]*1.45f,.0f,1.f);
        }
        for(int i=0;i<W*H;i++)contact[i][level]=quant(weight[i]);
    }
    ofstream f("contact.bin",ios::binary);
    f.write((char*)contact,sizeof(contact));
}
void triangle(Vec a,Vec b,Vec c){
    project(a,b,c);
    a=(a-origin)*(1/cell);
    b=(b-origin)*(1/cell);
    c=(c-origin)*(1/cell);
    int n=1+int(2.3f*sqrt(max({(a-b).length2(),(a-c).length2(),(b-c).length2()})));
    Vec u=(b-a)*(1.f/n),v=(c-a)*(1.f/n);
    for(int i=0;i<=n;i++){
        Vec row=a+u*float(i);
        for(int j=0;j<=n-i;j++){
            Vec p=row+v*float(j);
            int x=floor(p.x),y=floor(p.y),z=floor(p.z);
            if(inside(x,y,z))solid[key(x,y,z)]=1;
        }
    }
}
struct Ray {
    int offset[140];
    bool up;
    float skyWeight;
};
int main(){
    ifstream in("villa.bin",ios::binary);
    int count=0;
    if(!in.read((char*)&count,4) || count<0 || count>500)return 2;
    vector<Light> lights(count);
    in.read((char*)lights.data(),count*sizeof(Light));
    Vec t[3];
    while(in.read((char*)t,sizeof(t))) triangle(t[0],t[1],t[2]);
    for(auto light: lights){
        Vec p=(light.p-origin)*(1/cell);
        float r=clamp(light.size, .32f,1.8f);
        int d=ceil(2.65f*r/cell);
        for(int z=max(0,int(p.z)-d);z<min(Z,int(p.z)+d);z++)
        for(int y=max(0,int(p.y)-d);y<min(Y,int(p.y)+d);y++)
        for(int x=max(0,int(p.x)-d);x<min(X,int(p.x)+d);x++){
            Vec to=Vec{x+.5f,y+.5f,z+.5f}-p;
            float distance2=to.length2()*cell*cell/(r*r);
            float gain=max(.0f,1/(.31f+distance2)-.138f);
            lamps[key(x,y,z)]+=gain*(to.y<0 ? .52f : .32f);
        }
    }
    // Guard voxels let the inner loop use a single precomputed linear offset.
    #pragma omp parallel for
    for(int z=0;z<Z;z++)for(int y=0;y<Y;y++)for(int x=0;x<X;x++){
        int i=key(x,y,z);
        if(!solid[i]) continue;
        int k=2;
        for(;y+k<Y;k++){
            int a=x-int(.667f*k+.5f), b=z-int(.889f*k+.5f);
            if(a<0 || b<0)break;
            if(solid[key(a,y+k,b)]){k=0;break;}
        }
        sunlit[i]=k>0;
    }
    for(int z=0;z<Z;z++)for(int y=0;y<Y;y++)for(int x=0;x<X;x++){
        if(x==0||x==X-1||z==0||z==Z-1||y==Y-1)solid[key(x,y,z)]=2;
        else if(y==0)solid[key(x,y,z)]=1;
    }
    constexpr int R=64;
    Ray rays[R];
    float invSky=0;
    for(int r=0;r<R;r++){
        float a=r*2.39996323f, y=2.f*(r+.5f)/R-1, f=sqrt(1-y*y);
        Vec v{f*cos(a),y,f*sin(a)};
        Ray& ray=rays[r];
        ray.up=y>0;
        ray.skyWeight=ray.up ? .68f+.64f*y : 0;
        invSky+=ray.skyWeight;
        for(int k=1;k<140;k++){
            Vec q=v*float(k);
            ray.offset[k]=key(round(q.x),round(q.y),round(q.z));
        }
    }
    invSky=1/invSky;
    float ao[141],bounce[141];
    for(int k=0;k<=140;k++){
        ao[k]=1-.64f*exp(-k/2.8f)-.36f*exp(-k/10.f);
        bounce[k]=exp(-k/32.f);
    }
    #pragma omp parallel for schedule(dynamic,2)
    for(int z=1;z<Z-1;z++)for(int y=1;y<Y-1;y++)for(int x=1;x<X-1;x++){
        int i=key(x,y,z);
        float access=0,sky=0,sun=0;
        for(auto& ray:rays){
            int j=i,k=1;
            for(;k<140;k++){
                j=i+ray.offset[k];
                if(solid[j])break;
            }
            bool open=k==140 || solid[j]==2;
            access+=open ? 1 : ao[k];
            if(ray.up)sky+=ray.skyWeight*(open ? 1 : .14f*(1-bounce[k]));
            if(!open && sunlit[j])sun+=bounce[k];
        }
        out[i]={quant(access/R),quant(sky*invSky),quant(min(1.f,lamps[i]*.52f)),quant(sun/R)};
    }
    // Small separable irradiance filter. Preserve full resolution at contacts.
    for(int step: {1,X,X*Y}){
        #pragma omp parallel for
        for(int z=1;z<Z-1;z++)for(int y=1;y<Y-1;y++)for(int x=1;x<X-1;x++){
            int i=key(x,y,z);
            auto p=out[i-step], q=out[i], r=out[i+step];
            solid[i]=(p.g+2*q.g+r.g+2)/4;
            sunlit[i]=(p.a+2*q.a+r.a+2)/4;
        }
        for(int i=0;i<N;i++){out[i].g=solid[i]&252; out[i].a=sunlit[i]&252;}
    }
    floorShadows();
    ofstream file("probes.bin",ios::binary);
    file.write((char*)out,sizeof(out));
}
