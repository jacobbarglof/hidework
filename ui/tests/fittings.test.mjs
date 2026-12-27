// node --test ui/tests/fittings.test.mjs. Exercise the same Three meshes as the
// viewport without a window, a GPU, or a listening development server.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Matrix4, Vector3 } from "three";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { HardwareLayer } = await vite.ssrLoadModule("/ui/src/hardware/instances.ts");
const { finishFor } = await vite.ssrLoadModule("/ui/src/textures.ts");

test("window zipper follows its panel through a bend without leaving a rigid slot", () => {
  // Two triangles, 208 mm between stops. Map local X to a half cylinder.
  const at = { tri: 0, bary: [0.5, 0, 0.5] };
  const info = {
    pieces: [{ id: "band", indexStart: 0, indexCount: 6, thicknessMm: 0.5 }],
    hardware: [
      { kind: "", pieceId: "band", at, diameterMm: 8, slotMm: 216 },
      { kind: "zipper", pieceId: "band", at, diameterMm: 208, angleDeg: 0, label: "coil" },
    ],
    rest: [0,0, 208,0, 208,46, 0,46], indices: [0,1,2, 2,3,0],
  };
  const layer = new HardwareLayer(info, "black");
  let bend = false;
  const radius = 208 / Math.PI;
  const sample = (tri, bary) => {
    const x = bary.reduce((sum, w, j) => sum + w * info.rest[info.indices[3 * tri + j] * 2], 0);
    if (!bend) return { p: new Vector3(x, 0, 0), n: new Vector3(0, 0, -1) };
    const angle = x / radius;
    const n = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
    return { p: n.clone().multiplyScalar(-radius), n };
  };
  layer.update(sample);
  assert.equal(layer.group.children.length, 1, "no separate rigid slot or hardware slab");
  const [group] = layer.group.children;
  const teeth = group.children.find((c) => c.isInstancedMesh);
  const point = (i) => {
    const matrix = new Matrix4();
    teeth.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  };
  assert.ok(point(teeth.count - 1).x > 207);
  bend = true;
  layer.update(sample);
  for (let i = 0; i < teeth.count; ++i) {
    const p = point(i);
    assert.ok(Math.abs(Math.hypot(p.x, p.z) - radius - 0.5) < 0.01);
  }
  assert.ok(layer.group.userData.locations[0].p.z > 66);
  layer.dispose();
});

test("linked clasp points towards the ring while the two eyes stay across the webbing", () => {
  const info = {
    strapLinks: [[0, 1]], pieces: [],
    hardware: ["d-ring", "swivel-clasp"].map((kind, i) => ({
      kind, diameterMm: 20, pieceId: kind, at: { tri: i }, toward: { tri: i + 2 },
    })),
  };
  const layer = new HardwareLayer(info, "gunmetal");
  layer.update((i) => ({ p: new Vector3(i >= 2 ? 1 : 0, 0, i % 2 ? 53 : 0), n: new Vector3(0, 1, 0) }));
  const matrix = new Matrix4();
  for (const kind of ["d-ring", "swivel-clasp"]) {
    layer.group.children.find((m) => m.name.startsWith(kind)).getMatrixAt(0, matrix);
    assert.equal(matrix.elements[0], 1);
    assert.equal(matrix.elements[10], kind === "d-ring" ? 1 : -1);
  }
  assert.equal(finishFor("other", "Cordura 500D"), "woven");
  assert.equal(finishFor("other", "Soft webbing"), "woven");
  // The clasp can slide along the bow as the bag swings. The ring's
  // straight bar must stay inside the webbing fold even then.
  layer.update((i) => ({
    p: new Vector3((i >= 2 ? 1 : 0) + (i % 2 ? 14 : 0), 0, i % 2 ? 51 : 0),
    n: new Vector3(0, 1, 0),
  }));
  layer.group.children.find((m) => m.name.startsWith("d-ring")).getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[2]) < 1e-6, "bar should stay horizontal across the tab");
  layer.dispose();
});

test("box stitches show the illuminated outside of the thread", async () => {
  const { stitchMeshes } = await vite.ssrLoadModule("/ui/src/hardware/stitches.ts");
  const { thread } = stitchMeshes({ stitches: [] }, "#404040", "#303030");
  const p = thread.geometry.getAttribute("position");
  const n = thread.geometry.getAttribute("normal");
  let outward = 0;
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getZ(i)) < 0.01 && p.getY(i) > 0.25 && n.getY(i) > 0.25) outward++;
  }
  assert.ok(outward >= 2);
});

test("binding wraps both sides of the closed case without open edges", async () => {
  const { makeRim, writeRim } = await vite.ssrLoadModule("/ui/src/hardware/edges.ts");
  const rim = makeRim({indices: [0,1,2]}, [[0,1]], "rolled", undefined, [0,3]);
  writeRim(rim, new Float32Array([0,0,0, 10,0,0, 0,10,0]), new Float32Array([0,0,1, 0,0,1, 0,0,1]), 0.25);
  const pos = rim.geometry.getAttribute("position");
  const v = i => new Vector3().fromBufferAttribute(pos, i);
  assert.ok(v(0).distanceTo(v(pos.count / 2 - 1)) < 1e-6);
  const box = rim.geometry;
  box.computeBoundingBox();
  assert.ok(box.boundingBox.min.z < -1 && box.boundingBox.max.z > 1);
});
