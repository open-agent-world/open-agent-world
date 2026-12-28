import * as T from 'three';

// A depth pass needs positions and face winding only. Room builders emit static,
// opaque meshes with an identity transform relative to the same movable parent.
// Keep the source meshes for camera, reflections, photos and ray tests.
export function batchVillaShadows(root: T.Group, map: T.WebGLRenderer['shadowMap']) {
  const families = new Map<T.Object3D, Map<number, T.Mesh[]>>();
  const identity = new T.Matrix4();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || !o.castShadow || !o.userData.fixedCaster || !o.parent) return;
    const m = o.material;
    if (
      !(m instanceof T.MeshStandardMaterial) ||
      !m.visible ||
      m.alphaTest ||
      m.transparent ||
      m.alphaMap ||
      m.displacementMap ||
      m.shadowSide !== null ||
      o.customDepthMaterial ||
      o.layers.mask !== 1 ||
      o.geometry.drawRange.count !== Infinity ||
      o.geometry.drawRange.start
    )
      return;
    o.updateMatrix();
    if (!o.matrix.equals(identity)) return;
    let family = families.get(o.parent);
    if (!family) families.set(o.parent, (family = new Map()));
    const peers = family.get(m.side) ?? [];
    peers.push(o);
    family.set(m.side, peers);
  });
  const groups: { proxy: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; peers: T.Mesh[] }[] = [];
  for (const [parent, family] of families)
    for (const [side, peers] of family) {
      if (peers.length < 2) continue;
      const size = peers.reduce(
        (n, m) => n + (m.geometry.index ?? m.geometry.attributes.position).count,
        0,
      );
      const positions = new Float32Array(size * 3);
      let at = 0;
      for (const source of peers) {
        const {
          index,
          attributes: { position },
        } = source.geometry;
        const count = (index ?? position).count;
        for (let i = 0; i < count; i++) {
          const j = index ? index.getX(i) : i;
          positions[at++] = position.getX(j);
          positions[at++] = position.getY(j);
          positions[at++] = position.getZ(j);
        }
      }
      const geom = new T.BufferGeometry();
      geom.setAttribute('position', new T.BufferAttribute(positions, 3));
      geom.computeBoundingSphere();
      const proxy = new T.Mesh(geom, new T.MeshBasicMaterial({ side: side as T.Side }));
      proxy.name = 'depth-only';
      proxy.matrixAutoUpdate = proxy.visible = false;
      proxy.castShadow = true;
      proxy.raycast = () => {};
      parent.add(proxy);
      groups.push({ proxy, peers });
    }
  const render = map.render;
  const draw: typeof render = function (lights, scene, camera) {
    if (
      root.parent !== scene ||
      !lights.some((l) => l.shadow?.needsUpdate || l.shadow?.autoUpdate)
    ) {
      return render.call(map, lights, scene, camera);
    }
    try {
      for (const { proxy, peers } of groups) {
        if (!peers.every((m) => m.visible && m.castShadow && m.matrix.equals(identity))) continue;
        proxy.visible = true;
        for (const peer of peers) peer.castShadow = false;
      }
      return render.call(map, lights, scene, camera);
    } finally {
      for (const { proxy, peers } of groups) {
        if (!proxy.visible) continue;
        proxy.visible = false;
        for (const peer of peers) peer.castShadow = true;
      }
    }
  };
  if (groups.length) map.render = draw;
  return () => {
    if (map.render === draw) map.render = render;
    for (const { proxy } of groups) {
      proxy.removeFromParent();
      proxy.geometry.dispose();
      proxy.material.dispose();
    }
  };
}
