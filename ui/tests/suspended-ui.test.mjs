// Exercise the actual inspector and rebuild paths without creating a GPU context.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem: () => {} } });
globalThis.document = {
  createElement: () => ({
    textContent: "",
    append(child) { this.textContent += (child.textContent ?? child) + " "; },
  }),
};
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { simReadout } = await vite.ssrLoadModule("/ui/src/panels.ts");
const { sim3d, rebuild, setHeat } = await vite.ssrLoadModule("/ui/src/view3d.ts");
const { setQualityPref } = await vite.ssrLoadModule("/ui/src/quality.ts");
const { state } = await vite.ssrLoadModule("/ui/src/store.ts");

test("suspended inspector omits strength estimates and dropped object loads", () => {
  sim3d.info = { suspended: true, warnings: ["Check the pattern"] };
  sim3d.status = { metrics: {
    suspended: true, clothG: 108, pins: 2, timeS: 3.1, loadG: 400, settled: true,
    maxPinN: 0, maxStitchN: 0, stitchCapacityN: 0, maxStressMpa: 0,
    panelStrengthMpa: 0, sagMm: 4, capacityKg: null,
  } };
  const text = simReadout().map(node => node.textContent).join(" ");
  assert.match(text, /108 g/);
  assert.match(text, /Pins\s+2/);
  assert.match(text, /3\.1 s/);
  assert.match(text, /settled/i);
  assert.match(text, /Detailed/);
  assert.match(text, /Check the pattern/);
  assert.doesNotMatch(text, /Load carried|no pins|Peak|MPa|Estimated capacity/);
});

test("an active stress map cannot lock an eligible sling into Detailed physics", async () => {
  sim3d.info = sim3d.status = null;
  state.project = { pieces: [{ id: "sling" }], materials: [] };
  const requests = [];
  globalThis.window = { __TAURI_INTERNALS__: { invoke(command, args) {
    if (command === "sim_start") {
      requests.push(args.spec.interactive);
      return { suspended: args.spec.interactive, pieces: [], rest: [], hardware: [], indices: [], stitches: [], decor: [] };
    }
    if (command === "sim_status") return { objects: [], pins: [], weights: [] };
    return new ArrayBuffer(0);
  } } };
  setQualityPref("detailed");
  await rebuild();
  assert.equal(sim3d.error, "");
  setHeat(true);
  assert.equal(sim3d.heat, true);
  setQualityPref("auto");
  await rebuild(true, true);
  assert.equal(sim3d.error, "");
  assert.deepEqual(requests, [false, true]);
  assert.equal(sim3d.info.suspended, true);
  assert.equal(sim3d.heat, false);
  setHeat(true);
  assert.equal(sim3d.heat, false);
});

test("a blank project clears the 3D window without starting a simulation", async () => {
  sim3d.info = { suspended: false };
  state.project = { pieces: [], materials: [] };
  const calls = [];
  globalThis.window = { __TAURI_INTERNALS__: { invoke: async (command) => { calls.push(command); } } };
  await rebuild();
  assert.equal(sim3d.error, "");
  assert.deepEqual(calls, []);
  assert.equal(sim3d.info, null);
});
