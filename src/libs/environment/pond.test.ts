import * as T from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { expect, it, vi } from 'vitest';

import { pond as basin, bridge } from './housePlan';
import { buildPond } from './pond';
import { currentAt, velocityUnits } from './pondCurrent';

const day = new T.Vector3(1, 0, 0);

function setup() {
  const root = new T.Group();
  const pond = buildPond(root);
  const surface = root.getObjectByName('garden-pond') as Reflector;
  const particles = root.getObjectByName('outdoor-weather') as T.Mesh<
    T.InstancedBufferGeometry,
    T.ShaderMaterial
  >;
  const material = surface.material as T.ShaderMaterial;
  return { root, pond, surface, particles, material };
}

it('fades precipitation and splash rings together and freezes the shared clock for reduced motion', () => {
  const { pond, material, particles } = setup();
  const { weather, clockS, sky } = material.uniforms;
  expect(particles.visible).toBe(false);
  pond.update(0.2, false, 'rain', day);
  expect(particles.visible).toBe(true);
  expect(particles.material.uniforms.amount.value).toBe(weather.value);
  const rain = weather.value.x;
  expect(rain).toBeGreaterThan(0);
  pond.update(0.1, false, 'snow', day);
  expect(weather.value.x).toBeLessThan(rain);
  expect(weather.value.x).toBeGreaterThan(0);
  expect(weather.value.y).toBeGreaterThan(0);
  const evening = new T.Vector3(0, 0.7, 0.3);
  pond.update(1, true, 'petals', evening);
  expect(weather.value.toArray()).toEqual([0, 0, 1]);
  expect(sky.value).toEqual(evening);
  expect(clockS.value).toBeCloseTo(0.3);
  expect(particles.material.uniforms.clockS).toBe(clockS);
  pond.update(2, false, 'clear', day);
  expect(particles.visible).toBe(false);
  pond.dispose();
});

it('reflects across the moving water plane and avoids occluded directions and nested mirror passes', () => {
  const { root, pond, surface, particles, material } = setup();
  const scene = new T.Scene();
  const vanity = new Reflector(new T.CircleGeometry(0.4));
  vanity.name = 'vanity-mirror';
  scene.add(root, vanity);
  const camera = new T.PerspectiveCamera(45, 1.6, 0.04, 60);
  camera.position.set(0, 1.5, 2);
  camera.lookAt(surface.position);
  vanity.camera.copy(camera);
  pond.update(1, true, 'rain', day);
  const render = vi.fn(() => {
    expect(scene.matrixWorldAutoUpdate).toBe(false);
    expect(surface.visible).toBe(false);
    expect(vanity.visible).toBe(false);
    expect(particles.visible).toBe(false);
  });
  const renderer = {
    autoClear: true,
    xr: { enabled: false },
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearAlpha: () => 1,
    setClearAlpha: vi.fn(),
    setRenderTarget: vi.fn(),
    state: { buffers: { depth: { setMask: vi.fn() } } },
    render: (pass: T.Scene) => {
      if (pass === scene) render();
      else expect(pass.children[0].name).toBe('nishikigoi');
    },
  } as unknown as T.WebGLRenderer;
  function draw(view = camera) {
    view.updateMatrixWorld();
    scene.updateMatrixWorld();
    surface.onBeforeRender(renderer, scene, view, surface.geometry, material, root);
  }
  draw(vanity.camera);
  expect(render).not.toHaveBeenCalled();
  draw();
  draw();
  expect(render).toHaveBeenCalledTimes(1);
  camera.position.x += 0.02;
  pond.update(0.016, false, 'rain', day);
  draw();
  expect(render).toHaveBeenCalledTimes(1);
  draw(camera.clone());
  expect(render).toHaveBeenCalledTimes(2);
  expect(vanity.visible && surface.visible && particles.visible).toBe(true);
  expect(scene.matrixWorldAutoUpdate).toBe(true);
  expect(surface.camera.position.y).toBeCloseTo(2 * -0.115 - 1.5);
  root.position.y = -1;
  draw();
  expect(render).toHaveBeenCalledTimes(3);
  expect(surface.camera.position.y).toBeCloseTo(2 * -1.115 - 1.5);
  expect(new T.Vector3(0, -1, -8.55).project(surface.camera).z).toBeGreaterThan(-1);
  expect(new T.Vector3(0, -1.25, -8.55).project(surface.camera).z).toBeLessThan(-1);
  camera.lookAt(0, 5, -8);
  draw();
  camera.position.z = 14;
  camera.lookAt(surface.position);
  draw();
  expect(render).toHaveBeenCalledTimes(3);
  expect(material.uniforms.reflection.value).toBe(0);
  vanity.geometry.dispose();
  vanity.dispose();
  pond.dispose();
});

it('circulates through the bridge, slows at the bank and skirts its posts', () => {
  const at = (x: number, z: number) => currentAt(x, z, new T.Vector3());
  expect(at(0, 1.7).x).toBeGreaterThan(0.23);
  expect(at(0, -1.7).x).toBeLessThan(-0.23);
  expect(at(0, basin.rz).length()).toBe(0);
  const post = bridge.x - basin.x - 0.774;
  const r = Math.sqrt(0.011);
  expect(at(post + r, 1.082).x).toBeCloseTo(0);
  expect(at(post, 1.082 + r).y).toBeCloseTo(0);
  expect(at(post + 0.15, 1.02).z).toBeGreaterThan(0);
});

it('preserves current direction even at the fastest locations around the bridge piers', () => {
  const { pond, material } = setup();
  const { width, height, data } = material.uniforms.velocityMap.value.image;
  const flow = new T.Vector3();
  let worstError = 0;
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = (((i + 0.5) * 2) / width - 1) * basin.rx * 1.028;
      const z = (((j + 0.5) * 2) / height - 1) * basin.rz * 1.028;
      currentAt(x, z, flow);
      const k = (j * width + i) * 4;
      worstError = Math.max(
        worstError,
        Math.abs((data[k] - 128) / velocityUnits - flow.x),
        Math.abs((data[k + 1] - 128) / velocityUnits - flow.y),
      );
    }
  expect(worstError).toBeLessThanOrEqual(0.5 / velocityUnits);
  pond.dispose();
});

it('moves the leaf instances continuously with the surface, with no drift in reduced motion', () => {
  const { pond, surface, material } = setup();
  const leaves = surface.getObjectByName('pond-drift') as T.Mesh<
    T.InstancedBufferGeometry,
    T.ShaderMaterial
  >;
  expect(leaves.material.uniforms.clockS).toBe(material.uniforms.clockS);
  const drift = leaves.geometry.attributes.drift;
  const start = drift.array.slice();
  pond.update(1, true, 'clear', day);
  expect(drift.array).toEqual(start);
  for (let i = 0; i < 60; i++) pond.update(1 / 60, false, 'clear', day);
  let moved = 0;
  for (let i = 0; i < 24; i++) {
    if (Math.hypot(drift.getX(i) - start[i * 4], drift.getY(i) - start[i * 4 + 1]) > 0.12) moved++;
  }
  expect(moved).toBeGreaterThan(18);
  for (let i = 0; i < 600; i++) pond.update(0.1, false, 'rain', day);
  for (let i = 0; i < drift.count; i++)
    expect(Math.hypot(drift.getX(i) / basin.rx, drift.getY(i) / basin.rz)).toBeLessThan(1);
  pond.dispose();
});

it('leaves picking unobstructed and releases the reflection target, textures and both meshes', () => {
  const { root, pond, surface, particles, material } = setup();
  pond.update(1, true, 'rain', day);
  root.updateMatrixWorld();
  const ray = new T.Raycaster(new T.Vector3(0, 1, -8), new T.Vector3(0, -1, 0));
  expect(surface.userData.water).toBe(true);
  expect(surface.receiveShadow && material.lights).toBe(true);
  expect(material.uniforms.emitters.value).toHaveLength(6);
  expect(ray.intersectObject(root, true)).toEqual([]);
  const leaves = surface.getObjectByName('pond-drift') as T.Mesh;
  const resources = [
    material.uniforms.velocityMap.value,
    leaves.geometry,
    leaves.material,
    surface.getRenderTarget(),
    material.uniforms.noiseMap.value,
    material.uniforms.gravelMap.value,
    surface.geometry,
    material,
    particles.geometry,
    particles.material,
  ];
  const released = resources.map((resource) => vi.spyOn(resource, 'dispose'));
  pond.dispose();
  expect(root.children).toHaveLength(0);
  for (const dispose of released) expect(dispose).toHaveBeenCalledOnce();
});
