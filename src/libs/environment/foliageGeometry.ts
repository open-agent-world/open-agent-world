import * as T from 'three';

import { foliageMap } from './foliageTextures';

const V = T.Vector3;
type V = T.Vector3;
type Plant = Parameters<typeof foliageMap>[0];
const tau = Math.PI * 2;

// Batch directly into indexed buffers to avoid building a mesh for every twig.
export class Growth {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];
  private leafAxes: number[] = [];

  constructor(private readonly curvedLeaves = false) {}

  private vertex(p: V, normal: V, color: T.Color, light: number, u: number, v: number) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(normal.x, normal.y, normal.z);
    this.colors.push(color.r * light, color.g * light, color.b * light);
    this.uvs.push(u, v);
  }

  // Transport the frame along each fork so the bark grain follows the wood.
  branch(points: V[], radii: number[], sides: number, color: T.Color, culm = false) {
    const bark = sides >= 8 && points.length > 2;
    const root = bark && points.length === 3;
    const phase = points[0].x * 7.2 + points[0].z * 3.8 + points[1].y;
    const collar = bark && points[0].y > 0.3;
    const steps = sides >= 12 ? 3 : 2;
    if (bark && !root) {
      // Preserve the authored forks. Only the base of a limb has a collar.
      const curve = new T.CatmullRomCurve3(points);
      points = curve.getPoints((points.length - 1) * steps);
      radii = points.map((_, i) => {
        const k = Math.floor(i / steps);
        const r = T.MathUtils.lerp(radii[k], radii[k + 1] ?? radii[k], (i % steps) / steps);
        return r * (1 + (collar ? 0.23 * Math.exp(-i * 0.86) : 0));
      });
    }
    const end = points.length - 1;
    const repeats = radii[0] > 0.21 ? 2 : 1;
    const grainLength = T.MathUtils.clamp((tau * radii[0]) / repeats, 0.27, 0.54);
    const axis = new V(1, 0, 0),
      normal = new V(),
      tangent = new V(),
      p = new V();
    let distance = 0;
    for (let i = 0; i < points.length; i++) {
      const prev = points[Math.max(i - 1, 0)];
      const nextPoint = points[Math.min(i + 1, end)];
      const dir = nextPoint.clone().sub(prev).normalize();
      if (Math.abs(axis.dot(dir)) > 0.99) axis.set(0, 1, 0);
      axis.addScaledVector(dir, -axis.dot(dir)).normalize();
      const side = new V().crossVectors(dir, axis);
      distance += prev.distanceTo(points[i]);
      const taper =
        (radii[Math.max(0, i - 1)] - radii[Math.min(end, i + 1)]) /
        Math.max(0.001, prev.distanceTo(nextPoint));
      const flute = bark ? (sides >= 12 ? 0.062 : 0.035) : 0;
      const baseFlare = 1 - T.MathUtils.smoothstep(points[i].y, 0, 0.68);
      const forkShade = collar ? 0.34 * Math.exp(-distance / radii[0]) : 0;
      for (let j = 0; j <= sides; j++) {
        const u = j / sides,
          a = u * tau;
        normal.copy(axis).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
        const lobe = 3 * a + phase + distance * 1.15;
        const ridge = 5 * a - phase * 0.7 - distance * 1.73;
        const ridgeSize = flute * (0.59 + baseFlare);
        const rib = flute * Math.cos(lobe) + ridgeSize * Math.sin(ridge);
        p.copy(points[i]).addScaledVector(normal, radii[i] * (1 + rib));
        // Tilt normals across the flutes and along the taper, including the UV seam.
        if (bark) {
          tangent.crossVectors(dir, normal);
          const slope = 3 * flute * Math.sin(lobe) - 5 * ridgeSize * Math.cos(ridge);
          normal.addScaledVector(tangent, slope).addScaledVector(dir, taper).normalize();
        }
        const light = 0.98 - 0.51 * baseFlare - forkShade;
        const k = this.positions.length / 3;
        this.vertex(
          p,
          normal,
          color,
          light + rib + normal.y * 0.14,
          u * repeats + (bark ? phase % 1 : 0),
          distance / (culm ? 0.41 : grainLength) + (bark ? (phase * 0.31) % 1 : 0),
        );
        if (j < sides && i + 1 < points.length) {
          const next = k + sides + 1;
          this.indices.push(k, k + 1, next, k + 1, next + 1, next);
        }
      }
    }
    // Close the exposed ends between diverging shoots with a shallow dome.
    if (bark && !root) {
      const ring = this.positions.length / 3 - sides - 1;
      const dir = points[end]
        .clone()
        .sub(points[end - 1])
        .normalize();
      // Use planar end grain here. The cylindrical UV seam would pinch into a fan.
      const u = phase % 1;
      const v = (phase * 0.31) % 1;
      const side = new V().crossVectors(dir, axis);
      for (let i = 0; i < sides; i++) {
        p.fromArray(this.positions, 3 * (ring + i));
        normal
          .fromArray(this.normals, 3 * (ring + i))
          .lerp(dir, 0.44)
          .normalize();
        const delta = tangent.subVectors(p, points[end]);
        this.vertex(
          p,
          normal,
          color,
          0.86,
          u + delta.dot(axis) / grainLength,
          v + delta.dot(side) / grainLength,
        );
      }
      const k = this.positions.length / 3;
      p.copy(points[end]).addScaledVector(dir, radii[end] * 0.55);
      this.vertex(p, dir, color, 0.78, u, v);
      for (let i = 0; i < sides; i++) {
        this.indices.push(k - sides + i, k - sides + ((i + 1) % sides), k);
      }
    }
  }

  // The centre of the near edge sits on the twig. V increases out to the
  // flexible tip. Rolling individual sprays breaks up the reflected skylight.
  spray(
    base: V,
    angle: number,
    pitch: number,
    roll: number,
    width: number,
    length: number,
    color: T.Color,
    shade = 0.68,
    arch = 0,
  ) {
    const k = this.positions.length / 3;
    const x = Math.cos(angle),
      z = Math.sin(angle);
    const dir = new V(x * Math.cos(pitch), Math.sin(pitch), z * Math.cos(pitch));
    const side = new V(-z, 0, x).applyAxisAngle(dir, roll);
    const normal = new V().crossVectors(side, dir);
    const p = new V(),
      n = new V();
    const twist = Math.sin(angle * 5.5) * 0.35 * width;
    const segments = arch ? 2 : 1;
    for (let i = 0; i < 2 * (segments + 1); i++) {
      const u = i % 2;
      const t = Math.floor(i / 2) / segments;
      p.copy(base)
        .addScaledVector(dir, length * t)
        .addScaledVector(side, width * (u - 0.5));
      p.addScaledVector(normal, t * ((u - 0.5) * twist + 4 * arch * (1 - t) * length));
      n.copy(normal)
        .addScaledVector(side, 0.74 * (u - 0.5) - (t * twist) / width)
        .addScaledVector(dir, (t - 0.5) * (arch ? 8 * arch : 0.76))
        .normalize();
      this.vertex(p, n, color, T.MathUtils.lerp(shade, 1, t), u, t);
      if (this.curvedLeaves) this.leafAxes.push(side.x, side.y, side.z);
    }
    for (let j = k; j < k + segments * 2; j += 2) {
      this.indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
  }

  emit(root: T.Group, material: T.Material, shadows = true) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    if (this.leafAxes.length) {
      geometry.setAttribute('leafAxis', new T.Float32BufferAttribute(this.leafAxes, 3));
      this.leafAxes = [];
    }
    geometry.setIndex(this.indices);
    // Release the staging arrays now that Three owns the typed copies.
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.name = material.name;
    // Alpha-tested quads are visually porous but solid to a triangle raycast.
    if (!shadows || material.alphaTest > 0) mesh.raycast = () => {};
    root.add(mesh);
    return mesh;
  }
}

// Use the same motion and cutout in both the camera and the sun passes.
const motion = `
  #include <begin_vertex>
  float phase = dot(position.xz, vec2(1.3, 0.85));
  float sway = sin(phase + gardenTime * 1.32 + position.y * 0.7);
  float flutter = sin(phase * 4.7 - gardenTime * 3.6);
  transformed += uv.y * (vec3(0.022, 0.009, 0.008) * sway +
                         vec3(0.005, 0.008, 0.003) * flutter);
`;

// R encodes leaf value, GB the individual blade's tilt, A its cutout.
// The depth pass reads the same alpha. Correct for dark fringes on lower mips.
const leafSample = `
  vec3 leafData = vec3(1., .5, .5);
  #ifdef USE_MAP
    vec4 sampleLeaf = texture2D(map, vMapUv);
    diffuseColor.a *= sampleLeaf.a;
    leafData = clamp(sampleLeaf.rgb / max(sampleLeaf.a, .45), 0., 1.);
    diffuseColor.rgb *= leafData.r;
  #endif
`;

// Light the two distant tree lines at vertices. This leaves a single texture
// lookup, cutout and fog in their fragment pass, even in the pond reflection.
const forestLight = `
  vec3 N = normalize(transformedNormal + mat3(viewMatrix) * vec3(0., .48, 0.));
  vec3 irradiance = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    irradiance += getHemisphereLightIrradiance(hemisphereLights[0], N);
  #endif
  #if NUM_DIR_LIGHTS > 0
    float lightAngle = dot(N, directionalLights[0].direction);
    irradiance += directionalLights[0].color * (.06 + .65 * saturate(lightAngle)
      + vec3(.23,.26,.12) * saturate(-lightAngle));
  #endif
  vColor.rgb *= irradiance * RECIPROCAL_PI * (1. - leafRain * .15);
`;

// Near foliage transmits some sunlight through the undersides of leaves,
// with a stronger reflection from wet cuticles at grazing angles.
const scattering = `
  vec2 tilt = (leafData.gb - .5) * 1.45;
  vec3 axisV = cross(normal, vLeafAxis);
  normal = normalize(normal + faceDirection * vLeafAxis * tilt.x + axisV * tilt.y);
  vec3 sky = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    sky += getHemisphereLightIrradiance(hemisphereLights[0], normal);
  #endif
  vec3 sun = vec3(0.), sheen = vec3(0.);
  #if NUM_DIR_LIGHTS > 0
    vec3 L = directionalLights[0].direction;
    float lightAngle = dot(normal, L);
    vec3 beam = directionalLights[0].color * getShadowMask();
    vec3 V = normalize(vViewPosition);
    float backlight = saturate(-dot(V,L));
    float thin = smoothstep(.24, .91, leafData.r);
    vec3 through = vec3(1.14, 1., .58) * saturate(.14 - lightAngle);
    sun = beam * (vec3(.085 + .915 * saturate(lightAngle))
      + through * (.51 + .31 * thin + .76 * backlight * backlight));
    float gloss = pow(saturate(dot(normal, normalize(L + V))), 32.);
    float rim = pow4(1. - saturate(dot(V,normal)));
    sheen = beam * gloss * (.027 + leafRain * .16) + sky * (.003 + .019 * leafRain) * rim;
  #endif
  reflectedLight.directDiffuse = diffuseColor.rgb * ((sky + sun) * RECIPROCAL_PI)
    * (1. - leafRain * .15) + sheen;
`;

const cutoff: Record<Plant, number> = {
  azalea: 0.32,
  bamboo: 0.33,
  cedar: 0.38,
  maple: 0.235,
  oak: 0.5,
  sedge: 0.32,
};

type Wind = { time: T.IUniform<number>; rain: T.IUniform<number> };

export function leafMaterial(plant: Plant, wind: Wind) {
  const map = foliageMap(plant);
  const far = plant === 'cedar' || plant === 'oak';
  const material = new T.MeshLambertMaterial({
    name: 'garden-' + plant,
    map,
    vertexColors: true,
    side: T.DoubleSide,
    alphaToCoverage:
      plant === 'maple' && typeof devicePixelRatio === 'number' && devicePixelRatio < 2,
    alphaTest: cutoff[plant],
  });
  material.customProgramCacheKey = () => (far ? 'garden:forest' : 'garden:leaves');
  const depth = new T.MeshDepthMaterial({
    map,
    side: T.DoubleSide,
    depthPacking: T.RGBADepthPacking,
    alphaTest: material.alphaTest,
  });
  material.addEventListener('dispose', () => depth.dispose());
  for (const pass of [material, depth]) {
    pass.onBeforeCompile = (shader) => {
      shader.uniforms.gardenTime = wind.time;
      shader.uniforms.leafRain = wind.rain;
      shader.vertexShader =
        'uniform float gardenTime;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', motion);
      if (pass === depth) return;
      if (far) {
        shader.vertexShader =
          'uniform float leafRain;\n' +
          shader.vertexShader
            .replace('#include <common>', '#include <common>\n#include <lights_pars_begin>')
            .replace('#include <normal_vertex>', '#include <normal_vertex>\n' + forestLight);
      } else {
        // Express the packed relief in the spray's own frame, even on its underside.
        shader.vertexShader =
          'attribute vec3 leafAxis; varying vec3 vLeafAxis;\n' +
          shader.vertexShader.replace(
            '#include <normal_vertex>',
            '#include <normal_vertex>\nvLeafAxis = normalize(normalMatrix * leafAxis);',
          );
        shader.fragmentShader = 'varying vec3 vLeafAxis;\n' + shader.fragmentShader;
      }
      shader.fragmentShader =
        'uniform float leafRain;\n' +
        shader.fragmentShader
          .replace(
            '#include <shadowmap_pars_fragment>',
            '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>',
          )
          .replace('#include <map_fragment>', leafSample)
          .replace(
            '#include <lights_fragment_begin>',
            far ? 'reflectedLight.directDiffuse = diffuseColor.rgb;' : scattering,
          )
          .replace('#include <lights_fragment_maps>', '')
          .replace('#include <lights_fragment_end>', '');
    };
  }
  return (root: T.Group, growth: Growth, shadows = true) => {
    const mesh = growth.emit(root, material, shadows);
    if (shadows) mesh.customDepthMaterial = depth;
    if (far) {
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
    } else mesh.renderOrder = 1;
  };
}
