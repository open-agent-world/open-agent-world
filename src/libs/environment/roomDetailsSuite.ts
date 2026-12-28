import {
  CylinderGeometry,
  Euler,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  Vector3,
} from 'three';

import {
  type Point3,
  type RoomDetails,
  ash,
  basalt,
  brass,
  bronze,
  celadon,
  chestnut,
  china,
  cream,
  flax,
  granite,
  honey,
  indigo,
  iron,
  jade,
  limestone,
  linen,
  mineral,
  oak,
  pine,
  sage,
  sand,
  shell,
  sides,
  slate,
  smoked,
  walnut,
} from './roomDetails';
import { Surfaces, turned, upholstered } from './roomDetailsMesh';

// The panels pinch at the sewn perimeter and swell gently toward the centre.
// Rectangular fabric panels avoid a radial pinch and keep the weave aligned.
function cushion(
  surface: Surfaces,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  rotation: Point3,
) {
  const euler = new Euler(...rotation),
    point = new Vector3();

  const seam = (u: number, v: number, side: number) => {
    const dx = Math.sin((u - 0.5) * Math.PI);
    const dy = Math.sin((v - 0.5) * Math.PI);
    const corners = (dx * dy) ** 4;
    const crease =
      0.036 * (Math.sin(13 * dx + 3 * dy + z) * dy ** 6 + Math.sin(15 * dy - 2 * dx + x) * dx ** 6);
    const loft = Math.max(0, (1 - dx ** 4) * (1 - dy ** 4)) ** 0.42;
    const depth = side * (0.022 + 0.48 * loft) + crease - corners * 0.06;
    point
      .set(
        0.5 * w * dx * (1 - 0.062 * corners),
        0.5 * h * dy * (1 - 0.053 * corners) + 0.007 * Math.sin(5 * dx + z),
        d * depth,
      )
      .applyEuler(euler);
    return { dx, dy, loft, crease };
  };
  for (const side of sides) {
    surface.grid(
      12,
      11,
      (u, v) => {
        const { dx, dy, loft, crease } = seam(side > 0 ? u : 1 - u, v, side);
        return [
          x + point.x,
          y + point.y,
          z + point.z,
          color,
          (0.67 + 0.34 * loft + crease * 2) * (0.94 + dy * 0.09),
          0.5 + dx * 0.5,
          0.5 + dy * 0.5,
        ];
      },
      w / 0.16,
      h / 0.16,
    );
    for (const horizontal of [true, false]) {
      surface.grid(
        horizontal ? 12 : 11,
        1,
        (u, v) => {
          const edge = (side + 1) / 2;
          seam(horizontal ? u : edge, horizontal ? edge : u, v * 2 - 1);
          return [x + point.x, y + point.y, z + point.z, flax, 0.78];
        },
        (horizontal ? w : h) / 0.16,
        0.05,
      );
    }
  }
}

function bedding(k: RoomDetails, x: number) {
  const { surfaces, finish } = upholstered(k, 'futon', () => {
    k.box(x, 0.311, -0.817, 1.988, 0.184, 2.141, cream, 0.087);
    k.box(x, 0.305, -0.817, 1.999, 0.014, 2.147, flax, 0.006);
    k.box(x, 0.423, -0.391, 1.997, 0.115, 1.416, linen, 0.053);
  });
  for (const s of sides) {
    cushion(surfaces, x + 0.465 * s, 0.536, -1.559, 0.925, 0.621, 0.254, cream, [
      -1.2,
      0.059 * s,
      0.025 * s,
    ]);
    cushion(surfaces, x + 0.327 * s, 0.679, -1.252, 0.559, 0.458, 0.227, s === 1 ? sage : slate, [
      -0.287,
      -0.132 * s,
      -0.132 * s,
    ]);
  }
  const ripple = (dx: number, z: number) =>
    0.009 * Math.sin(dx * 14 + z * 6) +
    0.005 * Math.sin(dx * 26 - z * 5 + Math.cos(dx * 8)) +
    0.008 * Math.cos(9 * z + dx * 4);
  // Resolve the two free edges more densely than the middle of the coverlet.
  surfaces.grid(
    48,
    26,
    (u, v) => {
      const t = 2 * u - 1,
        dx = 1.04 * Math.sin(t * 1.43);
      const edge = t ** 10,
        foot = (1 - v) ** 17;
      const z =
        0.35 - (1.46 * (1 - Math.cos(v * 1.28))) / (1 - Math.cos(1.28)) + 0.011 * Math.sin(9 * dx);
      const puff = Math.sin(8 * Math.PI * u) ** 2 * Math.sin(4 * Math.PI * v) ** 2;
      const fold = ripple(dx, z) + 0.008 * Math.sin(38 * dx + 4 * z) * v ** 4;
      const y = 0.518 + 0.026 * puff + fold - 0.159 * (edge + foot - edge * foot);
      return [
        x + dx + edge * 0.008 * Math.sin(27 * z),
        y,
        z,
        linen,
        0.876 + 0.155 * puff - 0.19 * Math.max(edge, foot),
      ];
    },
    13,
    9,
  );
  surfaces.grid(
    32,
    8,
    (u, v) => {
      const t = u * 2 - 1,
        dx = Math.sin(t * 1.43) * 1.048;
      const z = -0.856 - 0.287 * v + 0.021 * Math.sin(6 * dx) + 0.01 * dx;
      const y = 0.471 + 0.102 * Math.sin(Math.PI * v) ** 0.23 - 0.131 * t ** 10 + ripple(dx, z);
      return [x + dx, y, z, cream, v === 0.125 ? 0.841 : 0.985];
    },
    13,
    2,
  );
  // A wool throw follows the quilt before draping down the two long sides.
  surfaces.grid(
    36,
    16,
    (u, v) => {
      const t = 2 * u - 1,
        dx = Math.sin(t * 1.51) * 1.059;
      const dz = 0.247 - 0.437 * v;
      const z = dz + 0.016 * Math.cos(7 * dx) - 0.013 * dx;
      const y =
        0.558 -
        0.242 * t ** 10 +
        ripple(dx, z) +
        Math.sin(v * Math.PI * 5 + dx) * 0.006 -
        0.118 * (2 * v - 1) ** 16 * (1 - t ** 8);
      const stripe = v === 0.125 || v === 0.875;
      return [
        x + dx + t ** 9 * 0.009 * Math.sin(47 * dz),
        y,
        z,
        stripe ? flax : indigo,
        0.93 - 0.14 * t ** 6 + (v === 0.0625 || v === 0.9375 ? -0.17 : 0.046 * Math.cos(dx * 33)),
      ];
    },
    14,
    3,
  );
  finish();
}

export function bedroom(k: RoomDetails) {
  const { box, bottle, cabinet, cyl, frame, lantern, mat, orb, plant, rod, shade, windowBay } = k;
  const x = -1.33;
  // Keep the low frame inside x = -2.4 so the west gallery reaches the balcony.
  shade(x, 0.005, -0.72, 3.68, 3.52, 0.87);
  box(x, 0.075, -0.858, 1.844, 0.147, 2.032, smoked);
  box(x, 0.169, -0.858, 2.112, 0.102, 2.371, oak, 0.016);
  box(x, 0.205, -0.858, 2.126, 0.034, 2.376, honey, 0.009);
  for (const s of sides) {
    box(x + s * 0.882, 0.163, 0.331, 0.071, 0.047, 0.016, walnut, 0.004);
    box(x + s * 0.941, 0.61, -1.988, 0.112, 1.183, 0.084, chestnut);
  }
  box(x, 0.711, -2.026, 2.096, 1.086, 0.073, walnut);
  for (let i = -14; i <= 14; i++)
    box(x + i * 0.069, 0.799, -1.971, 0.043, 0.858, 0.056, i % 3 ? oak : honey);
  box(x, 1.251, -1.991, 2.124, 0.057, 0.219, oak, 0.008);
  box(x, 1.219, -1.916, 1.982, 0.009, 0.032, '#ffe4ad', 0, undefined, true);
  frame(x, 2.069, -2.078, 0.827, 1.079, 2);
  lantern(x - 0.819, 1.733, -1.761, 0.167, 0.468);
  plant(x + 0.768, 1.28, -1.985, 0.533);
  // A recessed switch and slim wood lining between the headboard and shoji.
  for (const x of [0.064, 0.11, 0.156]) box(x, 1.567, -2.073, 0.024, 3.036, 0.048, chestnut);
  box(0.381, 1.142, -2.079, 0.148, 0.111, 0.047, bronze);
  for (const x of [0.349, 0.413]) box(x, 1.142, -2.051, 0.047, 0.079, 0.017, brass, 0.004);

  bedding(k, x);

  windowBay('bedroom', true);
  cabinet(1.847, -1.564, 1.63, 0.756, 3);
  plant(2.491, 0.756, -1.49, 0.822);
  box(1.296, 0.772, -1.526, 0.396, 0.032, 0.286, walnut, 0.014);
  bottle(1.212, 0.788, -1.544, celadon, 0.227);
  bottle(1.361, 0.788, -1.476, china, 0.153);
  // Keep both the fallback glass and the rim behind the live reflector.
  const mx = 1.87,
    my = 1.258,
    mz = -1.55;
  orb(mx, my, mz, 0.403, 0.403, 0.042, '#9eaca8');
  const rim = (a: number): Point3 => [mx + 0.408 * Math.cos(a), my + 0.408 * Math.sin(a), -1.524];
  for (let j = 0; j < 36; j++)
    rod(rim((Math.PI * j) / 18), rim((Math.PI * (j + 1)) / 18), 0.019, brass);
  for (const s of sides) cyl(mx + s * 0.228, 0.878, mz, 0.014, 0.017, 0.243, brass);
  box(mx, 0.779, mz, 0.614, 0.046, 0.191, oak, 0.011);

  mat(0.16, 1.666, 3.276, 2.455, sage);
  lantern(0.17, 2.64, 1.46, 0.393, 0.553);
  // Built-in sliding wardrobe with paired blackened pulls and a lattice frieze.
  box(-1.402, 1.306, 4.571, 3.16, 2.61, 0.624, walnut);
  for (let i = 0; i < 4; i++) {
    const px = -1.402 + (i - 1.5) * 0.77;
    box(px, 1.139, 4.237, 0.757, 2.104, 0.059, honey);
    box(px, 1.146, 4.204, 0.683, 2.021, 0.025, linen);
    box(px + (i % 2 ? -0.291 : 0.291), 1.013, 4.186, 0.048, 0.139, 0.015, iron, 0.007);
    for (let j = -4; j <= 4; j++) box(px + j * 0.081, 2.388, 4.24, 0.043, 0.331, 0.052, oak);
  }
  cabinet(1.84, 4.57, 1.916, 0.919, 4, true);
  frame(1.84, 1.962, 4.931, 1.221, 1.412, 3, true);
  bottle(1.202, 0.919, 4.532, jade, 0.309);
  bottle(1.416, 0.919, 4.421, china, 0.198);
  plant(2.773, 0, 3.14, 1.674);
  plant(-2.713, 0, 3.044, 1.8);
}

// Project the rear window onto shallow clear water using the reflected eye ray.
// The bedroom's reflector is still the only extra render pass indoors.
function bathWater(k: RoomDetails) {
  const water = new ShaderMaterial({
    uniforms: k.view.uniforms,
    vertexShader: `
      varying vec2 st;
      varying vec3 eye;
      void main() {
        st=uv;
        vec4 world=modelMatrix*vec4(position,1.);
        eye=cameraPosition-world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform vec3 blend;
      uniform float waterClock;
      varying vec2 st;
      varying vec3 eye;
      void main() {
        vec2 p=(st-.5)*vec2(2.058,-.917);
        float t=waterClock;
        vec2 jet=p-vec2(.856,.003);
        float radius=length(jet);
        vec2 waves=vec2(sin(34.*p.x+sin(21.*p.y-.76*t)+1.25*t),cos(26.*p.y+sin(37.*p.x+.6*t)+t));
        waves+=.45*vec2(cos(82.*p.x-28.*p.y+2.1*t),sin(57.*p.y+16.*p.x-1.97*t));
        // Concentric waves radiating from the lip of the tap and returning
        // from the nearest wooden frame.
        float front=67.*radius-15.4*t+.26*sin(4.2*t);
        float hit=cos(front)+.33*cos(91.*radius-21.4*t);
        waves+=1.78*hit*jet/max(.008,radius)*exp(-2.8*radius);
        waves.x+=.39*sin(65.*(1.202-p.x)-15.4*t)*exp(-3.*(1.029-p.x));
        vec3 n=normalize(vec3(.016*waves.x,1.,.023*waves.y));
        vec3 viewDir=normalize(eye);
        vec3 ray=reflect(-viewDir,n);
        vec2 wall=vec2(p.x-.164,-1.347) + ray.xy*(.986+p.y)/max(.03,-ray.z);
        vec2 outside=abs(wall)-vec2(1.305,.696);
        float pane=(1.-smoothstep(-.02,.02,max(outside.x,outside.y)))*step(ray.z,-.01);
        vec2 lattice=abs(fract(wall*vec2(4.5,5.75))-.5);
        float bar=1.-smoothstep(.416,.485,max(lattice.x,lattice.y));
        vec3 reflected=mix(vec3(.15,.126,.095),
          mix(vec3(.44,.56,.41),vec3(.96,.88,.69)*(.4+.6*bar),smoothstep(.57,.62,abs(wall.x))),pane);
        float fresnel=.044+.66*pow(1.-clamp(dot(viewDir,n),0.,1.),3.);
        vec2 edge=min(st,1.-st)*vec2(2.058,.917);
        float ao=.59+.41*smoothstep(.0,.106,min(edge.x,edge.y));
        float streak=pow(.5+.5*cos(15.*p.x+23.*p.y+.74*t+1.08*waves.x+.8*waves.y),7.);
        vec3 floorColor=mix(vec3(.069,.169,.163),vec3(.182,.321,.269),.5+.25*waves.x);
        floorColor+=vec3(.078,.114,.088)*streak;
        float tray=smoothstep(.19,.25,abs(.543+p.x));
        vec3 c=mix(floorColor*(.61+.39*tray),reflected,fresnel+.174*pane)*ao;
        c+=pow(max(dot(ray,normalize(vec3(.13,.58,-.81))),0.),344.)*vec3(.4,.32,.23);
        float fizz=.58+.26*sin(280.*radius-t*26.)+.16*sin(jet.x*221.+t*18.)*cos(jet.y*310.);
        c+=vec3(.74,.94,1.)*(fizz*(1.-smoothstep(.011,.072,radius))+
          .14*pow(max(0.,hit*.75),4.)*exp(-3.6*radius));
        c*=blend.x*vec3(.97,.98,1.) + blend.y*vec3(.78,.55,.38) + blend.z*vec3(.22,.26,.36);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const bath = k.picture(-1.12, 0.647, -1.1, 2.058, 0.917, water, 0, true);
  bath.name = 'ofuro-water';
  // A continuous stream accelerates and narrows as it falls 31 cm. The same
  // frozen clock drives its highlights and the impact ripples below.
  const jet = new Mesh(
    new CylinderGeometry(0.016, 0.016, 0.32, 16, 22, true),
    new ShaderMaterial({
      uniforms: k.view.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float waterClock;
      varying vec3 eye, outward;
      varying float age;
      void main(){
        float h=.16-position.y;
        float speed=sqrt(.72*.72+19.62*h);
        float travel=(speed-.72)/9.81;
        age=travel-waterClock;
        vec3 p=position;
        p.xz*=sqrt(.72/speed)*(1.+.059*sin(140.*age+uv.x*12.566)+.04*cos(87.*age));
        eye=-(modelViewMatrix*vec4(p,1.)).xyz;
        outward=normalMatrix*normal;
        gl_Position=projectionMatrix*vec4(-eye,1.);
      }`,
      fragmentShader: `
      uniform vec3 blend;
      varying vec3 eye, outward;
      varying float age;
      void main(){
        vec3 n=normalize(outward);
        float edge=pow(1.-max(0.,dot(n,normalize(eye))),1.6);
        float line=sin(n.x*17.+age*135.)*.5+.5;
        float sheen=.17+.21*line+.51*edge;
        vec3 c=vec3(.69,.91,.96)*sheen+vec3(.72,.67,.5)*pow(line,8.);
        c*=blend.x+blend.y*vec3(.93,.75,.57)+blend.z*vec3(.32,.41,.6);
        gl_FragColor=vec4(c,.35+.52*edge+.13*line);
        #include <colorspace_fragment>
      }`,
    }),
  );
  jet.name = 'ofuro-stream';
  jet.rotation.x = Math.PI / 2;
  jet.position.set(0.856, -0.003, 0.154);
  jet.raycast = () => {};
  bath.add(jet);
}

export function bath(k: RoomDetails) {
  const { box, bottle, cabinet, cyl, glow, lantern, mat, orb, plant, rod, shade, windowBay } = k;
  windowBay('bath', true);
  // The stone wainscot stays below the sill. Return the tile up the shower wall.
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 10; i++)
      box(
        (i - 4.5) * 0.658,
        0.199 + row * 0.398,
        -2.061,
        0.65,
        0.391,
        0.051,
        (row + i) % 3 ? limestone : sand,
      );
  box(0, 1.203, -2.047, 6.58, 0.028, 0.108, granite);
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 10; i++)
      box(
        -3.31,
        0.199 + row * 0.398,
        -1.78 + i * 0.671,
        0.066,
        0.39,
        0.663,
        (i + row) % 4 ? limestone : sand,
      );
  box(-3.288, 1.203, 1.244, 0.1, 0.028, 6.725, granite);
  k.scroll(-1, -0.696, 1.977, 0.686, 1);
  // Wall-mounted brass towel rail and a stepped cypress bench.
  rod([-3.087, 1.543, 0.168], [-3.087, 1.543, 1.658], 0.018, brass);
  for (const s of sides) {
    const z = 0.914 + s * 0.68;
    rod([-3.369, 1.543, z], [-3.087, 1.543, z], 0.017, brass);
    box(-2.817, 0.193, z - 0.42, 0.371, 0.382, 0.055, chestnut);
  }
  for (let i = 0; i < 5; i++) box(-2.989 + i * 0.086, 0.398, 0.494, 0.077, 0.047, 1.59, honey);
  for (const s of sides) {
    const z = 0.913 + s * 0.277;
    k.towel([-3.087, 1.543, z], 0.488, 0.73, s === 1 ? linen : sage, true);
  }
  bottle(-2.783, 0.421, 0.028, pine, 0.262);
  bottle(-2.803, 0.421, 0.208, china, 0.213);
  shade(-1.11, 0.005, -0.991, 3.66, 2.3, 0.86);
  box(-1.12, 0.32, -1.1, 2.23, 0.626, 1.085, granite, 0.104);
  box(-1.12, 0.601, -1.1, 2.246, 0.035, 1.096, basalt, 0.014);
  bathWater(k);
  for (const s of sides) {
    box(-1.12, 0.666, -1.1 + s * 0.509, 2.267, 0.103, 0.112, honey, 0.012);
    box(-1.12 + s * 1.078, 0.666, -1.1, 0.111, 0.103, 0.916, honey, 0.012);
  }
  // A slatted cedar bath tray with an oiled bucket and a folded face cloth.
  for (let i = -2; i <= 2; i++)
    box(-1.663 + 0.076 * i, 0.737, -1.1, 0.067, 0.04, 1.164, ash, 0.006);
  turned(
    k,
    [-1.663, 0.757, -1.296],
    honey,
    [
      [0.113, 0, 0.57],
      [0.141, 0.194],
      [0.14, 0.202],
      [0.127, 0.202],
      [0.125, 0.194, 0.83],
      [0.103, 0.021, 0.38],
      [0, 0.021, 0.46],
    ],
    24,
  );
  // A wooden dipper bridges the rim at both ends.
  for (const s of sides) {
    const r = 0.131 + s * 0.009;
    cyl(-1.663, 0.858 + s * 0.061, -1.296, r, r, 0.013, bronze);
    const z = -0.861 + 0.12 * s;
    box(-1.663, 0.775, z, 0.268, 0.036, 0.201, s < 0 ? cream : linen, 0.017);
    box(-1.666, 0.807, z + 0.003, 0.265, 0.034, 0.189, s < 0 ? cream : linen, 0.016);
    for (const dz of [0.041, 0.054]) box(-1.666, 0.824, z + dz, 0.238, 0.002, 0.004, flax);
  }
  rod([-1.745, 0.964, -1.299], [-1.391, 1.048, -1.197], 0.013, oak);
  turned(
    k,
    [-1.742, 0.958, -1.299],
    ash,
    [
      [0, 0],
      [0.057, 0],
      [0.064, 0.057],
      [0.056, 0.057],
      [0.05, 0.009, 0.59],
      [0, 0.009, 0.58],
    ],
    18,
  );
  rod([0.19, 0, -1.097], [0.19, 1.04, -1.097], 0.03, brass);
  cyl(0.19, 0.014, -1.097, 0.053, 0.08, 0.028, bronze);
  rod([0.19, 1.04, -1.097], [-0.264, 1.04, -1.097], 0.026, brass);
  turned(
    k,
    [-0.264, 0.956, -1.097],
    brass,
    [
      [0.025, 0.009, 0.48],
      [0.031, 0],
      [0.036, 0.003],
      [0.036, 0.018],
      [0.033, 0.021],
      [0.033, 0.089],
      [0.028, 0.106],
      [0, 0.112],
    ],
    16,
  );
  for (const z of [-1.404, -0.796]) {
    cyl(-0.043, 0.785, z, 0.045, 0.045, 0.137, china);
    orb(-0.043, 0.883, z, 0.012, 0.027, 0.012, '#ffdb8f', 0, true);
  }
  glow(-0.043, 0.885, -1.1, 0.505);
  cabinet(1.879, -1.712, 2.052, 0.787, 3, false, shell);
  const mirrors = new Surfaces();
  for (const x of [1.381, 2.341]) {
    turned(
      k,
      [x, 0.787, -1.68],
      china,
      [
        [0.173, 0, 0.52],
        [0.189, 0.014],
        [0.241, 0.062],
        [0.274, 0.137],
        [0.272, 0.145],
        [0.258, 0.145],
        [0.222, 0.078],
        [0.166, 0.041, 0.83],
        [0.034, 0.03, 0.68],
      ],
      24,
    );
    cyl(x, 0.816, -1.68, 0.035, 0.035, 0.006, bronze);
    cyl(x, 0.961, -1.973, 0.023, 0.023, 0.362, brass);
    box(x, 1.126, -1.85, 0.046, 0.034, 0.259, brass);
    // A thin turned lip protects the bevel. The bath glass is softly silvered.
    mirrors.grid(40, 5, (u, v) => {
      const a = -u * Math.PI * 2,
        i = Math.round(v * 5);
      const r = [0.0001, 0.917, 0.946, 0.957, 1, 1][i];
      const z = [-1.971, -1.971, -1.976, -1.962, -1.968, -2.073][i];
      return [
        x + 0.414 * r * Math.cos(a),
        1.794 + 0.555 * r * Math.sin(a),
        z,
        i < 2 ? '#a0b1ac' : i === 2 ? '#717e7b' : brass,
        0.82 + r * 0.29 * Math.sin(a - 0.53) + (i === 3 ? 0.41 : 0),
      ];
    });
    lantern(x, 2.611, -1.744, 0.106, 0.312);
  }
  const vanity = k.zone('bath-mirrors', () => {
    bottle(1.842, 0.787, -1.713, jade, 0.17);
    rod([1.842, 0.981, -1.713], [1.902, 0.981, -1.713], 0.009, brass);
  });
  vanity.add(mirrors.mesh(new MeshStandardMaterial({ vertexColors: true, roughness: 0.22 })));
  plant(-2.807, 0, -1.459, 2.06);
  plant(2.762, 0.789, -1.606, 0.616);
  mat(-0.992, 0.088, 1.924, 0.754, sage);
  cabinet(-1.83, 4.54, 2.478, 1.071, 4, true);
  for (let i = 0; i < 4; i++) {
    box(-2.246, 1.133 + i * 0.12, 4.57, 0.791, 0.124, 0.454, i % 2 ? linen : cream, 0.059);
    bottle(-1.716 + i * 0.175, 1.072, 4.412, [pine, jade, china, celadon][i], 0.287 - i * 0.029);
  }
  plant(-0.969, 0, 3.469, 1.33);

  // Shift the wet room to the east wall, clear of the suite entrance at z=4.1.
  box(2.401, 0.034, 1.394, 1.598, 0.068, 1.761, basalt, 0.018);
  for (let j = 0; j < 7; j++) {
    for (let i = 0; i < 3; i++)
      box(
        3.252,
        0.188 + j * 0.376,
        0.806 + i * 0.585,
        0.104,
        0.369,
        0.578,
        (i + j) % 3 === 1 ? mineral : granite,
      );
  }
  for (let i = 0; i < 15; i++)
    box(2.398, 0.087, 0.593 + i * 0.114, 1.495, 0.044, 0.102, i % 2 ? honey : ash, 0.004);
  rod([3.114, 0.929, 1.4], [3.114, 2.447, 1.4], 0.023, brass);
  rod([3.114, 2.445, 1.4], [2.375, 2.445, 1.4], 0.024, brass);
  for (const s of sides)
    rod([3.219, 1.03, 1.4 + 0.119 * s], [3.09, 1.03, 1.4 + 0.119 * s], 0.045, bronze);
  rod([3.09, 1.03, 1.271], [3.09, 1.03, 1.529], 0.031, brass);
  cyl(2.375, 2.387, 1.4, 0.087, 0.209, 0.098, brass);
  cyl(2.375, 2.332, 1.4, 0.206, 0.206, 0.013, bronze);
  for (const y of [0.138, 2.342]) box(2.399, y, 2.233, 1.583, 0.069, 0.072, chestnut);
  k.picture(2.399, 1.236, 2.233, 1.52, 2.18, k.view);
  for (const x of [1.648, 2.879, 3.007, 3.135]) box(x, 1.233, 2.233, 0.036, 2.193, 0.058, oak);

  shade(0.61, 0.006, 4.335, 1.28, 1.29, 0.84);
  box(0.61, 0.58, 4.741, 0.53, 0.637, 0.238, china, 0.067);
  box(0.61, 0.91, 4.741, 0.546, 0.043, 0.262, shell, 0.018);
  cyl(0.61, 0.941, 4.741, 0.031, 0.031, 0.025, brass);
  cyl(0.61, 0.188, 4.347, 0.217, 0.151, 0.369, china);
  orb(0.61, 0.342, 4.32, 0.263, 0.131, 0.373, china);
  orb(0.61, 0.45, 4.32, 0.266, 0.036, 0.378, mineral);
  orb(0.61, 0.486, 4.32, 0.264, 0.029, 0.374, china);
  box(0.61, 1.498, 4.793, 1.138, 0.048, 0.369, honey, 0.014);
  plant(0.271, 1.525, 4.758, 0.66);
  for (let i = 0; i < 3; i++)
    box(0.789, 1.573 + i * 0.094, 4.765, 0.48, 0.092, 0.293, i % 2 ? cream : sage, 0.043);
}
