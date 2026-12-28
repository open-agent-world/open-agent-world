import { koiCount } from './koiSchool';

// Each instance draws into one tile along the refracted viewing direction.
// The pond shader intersects the ray with the horizontal plane of that fish.
// This retains real depth ordering within fins, barbels, eyes and the body.
export const koiTile = 'vec2(1.38,.9)';
export const koiVertex = `
  attribute float part;
  uniform vec3 observer;
  uniform int koiBodies;
  uniform vec4 koiPose[${koiCount}], koiSwim[${koiCount}];
  uniform float koiTurn[${koiCount}];
  varying vec2 coord;
  varying vec3 N, V;
  varying vec2 pondPoint;
  flat varying int variety;
  flat varying float kind;
  void main(){
    int i=gl_InstanceID;
    if((koiBodies & (1 << i))==0){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    variety=i;
    kind=part;
    coord=uv;
    vec4 pose=koiPose[i], swim=koiSwim[i];
    vec2 f=swim.xy;
    mat2 basis=mat2(f,vec2(-f.y,f.x));
    vec3 p=position;
    float t=max(.0,.42-p.x);
    float a=.047+.102*swim.w;
    float wave=swim.z-4.34*t;
    float bend=t*t*(a*sin(wave)+.073*koiTurn[i]);
    float slope=-2.*bend/max(t,.001)+t*t*4.34*a*cos(wave);
    float flex=inversesqrt(1.+slope*slope);
    // The head stays nearly rigid while the propagating bend grows towards
    // the tail. Rotate the cross-section to keep the caudal peduncle narrow.
    p.xz=vec2(p.x-slope*flex*p.z,bend+flex*p.z);
    if(part==1.){
      float stroke=sin(swim.z+sign(position.z)*.31);
      p.y+=uv.y*.038*stroke;
      p.x-=uv.y*.026*stroke;
    }
    if(part==3.)p.z+=uv.y*.026*sin(wave-.2);
    if(part==2.)p.z+=.036*uv.y*(uv.x-.5)*cos(wave);
    if(part==8.)p.y+=.0025*sin(swim.z*2.);
    float roll=-.106*koiTurn[i]+.046*cos(swim.z);
    p.yz=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p.yz;
    vec3 n=normal;
    n.xz=mat2(1.,slope,-slope,1.)*n.xz*flex;
    n.yz=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*n.yz;
    n.xz=basis*n.xz;
    N=n;
    pondPoint=pose.xy+basis*p.xz*pose.z;
    vec3 eye=vec3(observer.x-pose.x,observer.y,observer.z-pose.y);
    vec3 ray=refract(-normalize(eye),vec3(0.,1.,0.),.7502);
    V=-ray;
    vec2 projected=p.xz+transpose(basis)*ray.xz*(p.y/max(.4,-ray.y));
    vec2 tile=vec2(i%3,i/3);
    vec2 st=(tile+.5+projected/${koiTile})/vec2(3.,2.);
    gl_Position=vec4(st*2.-1.,-p.y*3.7,1.);
  }
`;

export const koiFragment = `
  uniform sampler2D grain,gravel;
  uniform float time;
  varying vec2 coord;
  varying vec3 N,V;
  varying vec2 pondPoint;
  flat varying int variety;
  flat varying float kind;
  float oval(vec2 p,vec2 c,vec2 r){
    return 1.-smoothstep(.955,1.045,length((p-c)/r));
  }
  vec3 skin(vec3 n,vec2 st){
    vec2 p=st*vec2(1.,.63);
    vec2 seed=vec2(.127,.351)*float(variety);
    vec2 macro=texture2D(grain,p*.078+seed).rg-.5;
    vec2 speck=texture2D(grain,p*.41+seed).gb-.5;
    vec2 q=p+.062*macro+.018*speck;
    vec3 pearl=vec3(.94,.898,.79), vermilion=vec3(.98,.044,.004), ink=vec3(.019,.023,.030);
    float red=max(oval(q,vec2(.134,.012),vec2(.104,.108)),
                  oval(q,vec2(.327,-.051),vec2(.109,.153)));
    red=max(red,oval(q,vec2(.462,.052),vec2(.081,.093)));
    red=max(red,oval(q,vec2(.642,-.007),vec2(.087,.104)));
    float black=max(oval(q,vec2(.264,.071),vec2(.065,.081)),
                    oval(q,vec2(.417,-.063),vec2(.072,.091)));
    black=max(black,oval(q,vec2(.569,.045),vec2(.059,.079)));
    vec3 albedo=mix(pearl,vermilion,red);
    if(variety==1){ // Sanke
      albedo=mix(albedo,ink,black);
    }else if(variety==2){ // golden, with darker roots to each scale
      albedo=mix(vec3(.95,.34,.017),vec3(1.,.76,.18),.53+.47*n.y);
    }else if(variety==3){ // Tancho
      albedo=mix(pearl,vermilion,oval(p+.15*(q-p),vec2(.139,0.),vec2(.077,.065)));
    }else if(variety==4){ // Showa
      float bands=sin(24.*q.x+5.*sin(q.y*12.)+.7)+macro.x*.83;
      albedo=mix(mix(ink,pearl,smoothstep(.14,.24,bands)),vermilion,red*(1.-black));
    }else if(variety==5){
      albedo=mix(pearl,ink,black);
      albedo=mix(albedo,vec3(.97,.158,.007),max(oval(q,vec2(.156,-.033),vec2(.11,.11)),red*.68));
    }
    // Overlapping offset rows fade at sub-pixel sizes. The operculum stays smooth.
    vec2 sc=p*vec2(35.,52.);
    float resolve=1.-smoothstep(.38,1.,max(fwidth(sc.x),fwidth(sc.y)));
    sc.x+=.5*mod(floor(sc.y),2.);
    vec2 cell=fract(sc)-.5;
    float edge=cell.x-.32+1.74*cell.y*cell.y;
    float scales=resolve*smoothstep(.187,.255,p.x)*(1.-smoothstep(.72,.805,p.x));
    float rim=1.-smoothstep(.0,.104,abs(edge));
    float enamel=smoothstep(.1,.54,cell.x)*(.56+.44*speck.y);
    albedo*=1.+scales*(.16*cell.x-rim*(variety==2?.37:.23)+.12*speck.x);
    albedo+=scales*enamel*vec3(.064,.070,.082);
    float gill=abs(p.x-.212+.97*p.y*p.y);
    albedo*=1.-.42*(1.-smoothstep(.001,.009,gill))*smoothstep(.026,.097,abs(p.y));
    albedo*=.92+.11*macro.x+.08*speck.x+.08*n.y;
    return albedo;
  }

  void main(){
    vec3 n=normalize(N),view=normalize(V);
    vec3 sun=normalize(vec3(-.48,1.,-.62));
    vec3 color;
    float coverage=1.;
    if(kind<.5){
      color=skin(n,coord);
    }else if(kind<3.5){
      // Rays fan from the base of a fin. Their translucent membranes thin
      // towards a scalloped outer margin.
      if(dot(view,n)<0.)n=-n;
      float ray=.5+.5*cos(6.283185*(coord.x*(kind==2.?24.:15.)+.16*sin(coord.y*4.)));
      float rib=ray*ray*ray;
      vec3 ivory=variety==2?vec3(.99,.65,.17):vec3(.94,.88,.79);
      color=mix(ivory*.67,ivory,rib);
      if(variety==4 || variety==1)color*=.37+.63*smoothstep(.07,.42,coord.y);
      coverage=(.87-.57*coord.y+.19*rib)*(1.-smoothstep(.91+.075*rib,1.,coord.y));
      if(kind==3.){
        vec3 spine=skin(vec3(0.,1.,0.),vec2(.308+.35*coord.x+.061*coord.y,.0));
        color=mix(spine,ivory,.15+.42*coord.y+.13*rib);
        coverage=.98;
        n=normalize(n+vec3(0.,1.4,0.));
      }
    }else if(kind<7.5){
      color=kind==5.?vec3(.84,.58,.17):kind==7.?vec3(1.):vec3(.009,.012,.024);
    }else color=vec3(.87,.54,.38);
    vec2 uv=pondPoint*.31+vec2(.0068,-.0032)*time;
    float caustic=texture2D(gravel,uv+.016*texture2D(grain,uv*.09).xy).b;
    float light=.35+.52*max(dot(n,sun),.0)+.22*max(n.y,.0);
    float glitter=pow(max(dot(normalize(sun+view),n),0.),48.);
    color*=light*(.9+.47*caustic);
    color+=vec3(.22,.25,.28)*glitter;
    gl_FragColor=vec4(color,clamp(coverage,0.,1.));
  }
`;
