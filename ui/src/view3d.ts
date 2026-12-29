// The 3D window: the finished piece, simulated live like CLO's 3D garment window.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { invoke } from "@tauri-apps/api/core";
import { computedPiece, generation, notify, selectedPieceId, setStatus, state, subscribe, uid, version } from "./store";
import { colorFor, finishFor, surfaces } from "./textures";
import type { Prop, SimInfo, SimObject, SimStatus, Shape } from "./simtypes";
import { createViewCube, groundGrid, studioBackground, type ViewCube } from "./scenery";
import { markTextures, stitchMeshes, updateDecor, updateStitches, type Metal, type StitchMeshes } from "./fittings";
import { HardwareLayer } from "./hardware/instances";
import { edgeMaterial as rimMaterial, makeRim, writeRim } from "./hardware/edges";
import { visible } from "./layout";
import { PlaybackClock, noteFrame, noteRest, noteSim, onQualityChange, quality, qualityPref, qualitySubject, type Quality } from "./quality";

/** "orbit" is the default: left-drag on the leather pulls it, on empty space orbits. "pan" makes
 * left-drag pan everywhere (the navigation bar's Pan). */
export type Tool3d = "orbit" | "pan" | "move" | "pin" | "weight" | "object";

export const sim3d = {
  info: null as SimInfo | null,
  status: null as SimStatus | null,
  running: false,
  building: false,
  builtVersion: -1,
  tool: "orbit" as Tool3d,
  heat: false,
  stitches: true,
  foldAngle: 180,
  weightGrams: 200,
  objectPreset: "phone",
  props: [] as Prop[],
  liftMm: 0,
  frames: 0,
  error: "",
  metal: "brass" as Metal,
};

export const OBJECT_PRESETS: Record<string, { name: string; shape: Shape; grams: number; color: string; cornerMm?: number }> = {
  card: { name: "Card", shape: { type: "box", size: [85.6, 54, 0.8] }, grams: 5, color: "#efe4c8", cornerMm: 3 },
  cards: { name: "5 cards", shape: { type: "box", size: [85.6, 54, 4] }, grams: 25, color: "#efe4c8", cornerMm: 3 },
  phone: { name: "Phone", shape: { type: "box", size: [72, 147, 8] }, grams: 190, color: "#1b1b1f", cornerMm: 10 },
  keys: { name: "Keys", shape: { type: "box", size: [60, 30, 12] }, grams: 60, color: "#9a9aa2" },
  notebook: { name: "A5 notebook", shape: { type: "box", size: [148, 210, 12] }, grams: 300, color: "#7a2e24" },
  tablet: { name: "Tablet", shape: { type: "box", size: [175, 250, 7] }, grams: 480, color: "#2a2a30", cornerMm: 10 },
  bottle: { name: "Water bottle", shape: { type: "cylinder", radius: 33, height: 210 }, grams: 520, color: "#6fa3c7" },
  apple: { name: "Apple", shape: { type: "sphere", radius: 38 }, grams: 180, color: "#a8322b" },
  kilo: { name: "1 kg weight", shape: { type: "cylinder", radius: 30, height: 45 }, grams: 1000, color: "#7d6a3a" },
};

let host: HTMLElement;
let renderer: THREE.WebGLRenderer;
let composer: EffectComposer;
let gtao: GTAOPass;
let smaa: SMAAPass;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let controls: OrbitControls;
let sun: THREE.DirectionalLight;
const cloth = new THREE.Group();
const extras = new THREE.Group();
const propGroup = new THREE.Group();
const bodyGroup = new THREE.Group();
let positions: Float32Array | null = null;
interface PieceMeshes {
  geo: THREE.BufferGeometry;
  grain: THREE.Mesh;
  flesh: THREE.Mesh;
  heat: THREE.Mesh;
  /** Cut edges, one mesh per edge finish. */
  rims: { mesh: THREE.Mesh; edges: [number, number][] }[];
  overlay: THREE.Mesh | null;
  halfT: number;
}
let pieces: PieceMeshes[] = [];
let shared: THREE.BufferAttribute | null = null;
let normals: Float32Array | null = null;
let stitchSet: StitchMeshes | null = null;
const decor = new THREE.Group();
let viewCube: ViewCube | null = null;
let hardware: THREE.Group = new THREE.Group();
let objectMeshes = new Map<string, THREE.Mesh>();
let markerGroup = new THREE.Group();
let utilisation: Float32Array | null = null;
let stepping = false;
const clock = new PlaybackClock();
let builtGeneration = -1;
let dragging: { vertex: number; plane: THREE.Plane; radius: number; from: [number, number]; moved: boolean } | null = null;

const raycaster = new THREE.Raycaster();

/** Whether the picture is out of date. The view draws only then (or while the camera moves), so an
 * idle window costs the graphics chip nothing. */
let stale = true;

/** Something in the scene changed: draw it again, with fresh shadows. Moving only the camera does
 * not need this; the loop notices that itself and keeps the shadows it has. */
export function invalidate(): void {
  stale = true;
  if (renderer) renderer.shadowMap.needsUpdate = true;
}

export function initView3d(el: HTMLElement): void {
  host = el;
  renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(quality().pixelRatio, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = studioBackground();
  scene.backgroundIntensity = 1;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;
  camera = new THREE.PerspectiveCamera(32, 1, 1, 20000);
  camera.up.set(0, 0, 1);
  camera.position.set(250, -350, 300);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.addEventListener("change", () => { invalidate(); });
  // Left drag on the leather grabs and pulls it; left drag on empty space, or right drag, orbits;
  // middle drag pans; the wheel zooms.
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  sun = new THREE.DirectionalLight("#fff4e2", 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight("#e4eeff", 0.7);
  fill.position.set(-400, 300, 200);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight("#f2f5fa", "#b9b2a8", 0.55));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), new THREE.ShadowMaterial({ opacity: 0.2 }));
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(groundGrid());
  scene.add(cloth, extras, propGroup, bodyGroup, markerGroup);
  extras.add(decor);
  extras.add(hardware);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.updateGtaoMaterial({ radius: 6, distanceExponent: 1, thickness: 3, scale: 1.2 });
  contactOnTheSurface(gtao);
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
  smaa = new SMAAPass(1, 1);
  composer.addPass(smaa);
  applyQuality(quality());
  // A change of quality (by the user, or Auto stepping down on a slow computer) redraws at once
  // and, when the mesh detail changed, rebuilds the model in place, keeping its shape.
  onQualityChange((q, remesh) => {
    applyQuality(q);
    resize();
    if (!remesh || !sim3d.info || sim3d.building) return;
    // Never under the hand: a change that comes while the leather is being bent waits for it.
    if (dragging) remeshAfterDrag = true;
    else void remeshNow();
  });
  new ResizeObserver(resize).observe(el);
  resize();
  bindPointer();
  subscribe(invalidate);
  viewCube = createViewCube(el, (dir) => lookFrom(dir), () => viewPreset("iso"));
  const loop = () => {
    requestAnimationFrame(loop);
    const now = performance.now();
    const shown = visible("3d") && !document.hidden;
    const running = shown && sim3d.running && !sim3d.building && !!positions;
    const frames = clock.advance(now, running, stepping);
    if (frames > 0) void step(frames);
    const note = noteFrame(now, running);
    if (note) setStatus(note);
    if (!shown) return;
    controls.mouseButtons.LEFT = sim3d.tool === "pan" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    const moved = controls.update();
    if (stitchSet && stitchSet.thread.visible !== sim3d.stitches) syncStitches();
    // Draw only when something changed: the shadow and finishing passes are the expensive part.
    if (!moved && !stale) return;
    stale = false;
    composer.render();
    viewCube?.sync(camera, controls.target);
  };
  loop();
}

/** The 3D window's shape when it was last on screen. */
let seenAspect = 0;

function resize(): void {
  invalidate();
  const r = host.getBoundingClientRect();
  const w = Math.max(1, r.width);
  const h = Math.max(1, r.height);
  // Moving to another screen can change the pixel density.
  const ratio = Math.min(quality().pixelRatio, window.devicePixelRatio || 1);
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  // A narrower window would cut the sides off, so step back (or closer) to keep the same view.
  if (r.width > 1 && r.height > 1) {
    const need = (aspect: number) => { const v = (camera.fov / 2) * (Math.PI / 180); return 1 / Math.sin(Math.min(v, Math.atan(Math.tan(v) * aspect))); };
    if (seenAspect) camera.position.sub(controls.target).multiplyScalar(need(w / h) / need(seenAspect)).add(controls.target);
    seenAspect = w / h;
  }
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  invalidate();
}

// ---------- building the scene ----------

let remeshAfterDrag = false;

/** The same item at another leather detail: it keeps its pose and settles again. */
async function remeshNow(): Promise<void> {
  remeshAfterDrag = false;
  await rebuild(true, true);
  if (sim3d.info && !sim3d.error) sim3d.running = true;
}

/** The mannequin and all that decides where it stands and what goes where on it. */
function dressing(): string {
  const { body, form, pieces: all } = state.project;
  const on = all.filter((p) => p.place?.face === "body" || (body?.carry && body.carry !== "beside" && p.place?.face === "strapSides"));
  return body || on.length ? JSON.stringify([body, form, on.map((p) => [p.id, p.place, p.vertices])]) : "";
}
let dressed = "";

const SKIN = new THREE.MeshStandardMaterial({ color: "#b9ab97", roughness: 0.82 });
let skinKey = "";

/** Stand the mannequin where the simulation has it. */
async function buildBody(info: SimInfo): Promise<void> {
  bodyGroup.visible = !!info.body;
  if (!info.body) return;
  const key = JSON.stringify([state.project.body, state.project.pieces.map((p) => p.place?.face)]);
  if (key !== skinKey) {
    const m = await invoke<{ positions: number[]; normals: number[]; indices: number[] }>("body_mesh", { project: state.project });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(m.positions), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(m.normals), 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(m.indices), 1));
    for (const c of bodyGroup.children) (c as THREE.Mesh).geometry.dispose();
    bodyGroup.clear();
    const mesh = new THREE.Mesh(geo, SKIN);
    mesh.castShadow = mesh.receiveShadow = true;
    bodyGroup.add(mesh);
    skinKey = key;
  }
  bodyGroup.position.set(...info.body.at);
  bodyGroup.rotation.z = (-info.body.turnDeg * Math.PI) / 180;
}

/** (Re)start the simulation from the current pattern. */
export async function rebuild(keepRunning = false, carry = false): Promise<void> {
  if (sim3d.building) return;
  // Carry the current 3D shape over only for an edit of the same project, never a new one.
  carry = carry && !!sim3d.info && builtGeneration === generation;
  sim3d.building = true;
  // The pattern this build is made from; edits made while it runs leave it out of date.
  const startVersion = version;
  const dress = dressing();
  // On the mannequin, a change of body, place or strap starts it afresh where it now belongs.
  if (dress !== dressed) carry = false;
  dressed = dress;
  sim3d.error = "";
  const was = sim3d.running;
  sim3d.running = false;
  // Let a frame already on its way finish, so its positions are not drawn on the new mesh.
  while (stepping) await new Promise((r) => setTimeout(r, 5));
  // Keep the scene (objects, weights, pins) across a rebuild, like CLO keeps the avatar.
  const keep = builtGeneration === generation ? sim3d.status : null;
  if (!keep) {
    sim3d.status = null;
    for (const m of objectMeshes.values()) {
      extras.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    objectMeshes.clear();
    if (builtGeneration !== generation) {
      sim3d.props = [];
      sim3d.liftMm = 0;
    }
  }
  builtGeneration = generation;
  try {
    // Nothing to simulate yet: clear what was there, and stand the mannequin on its own.
    if (!state.project.pieces.length) {
      build(EMPTY);
      await buildBody({ ...EMPTY, body: state.project.body ? { at: [0, 0, 0], turnDeg: 0 } : null });
      sim3d.info = null;
      sim3d.status = null;
      sim3d.builtVersion = startVersion;
      sim3d.frames = 0;
      if (bodyGroup.visible) frameView();
      return;
    }
    const wasSuspended = sim3d.info?.suspended;
    const info = await invoke<SimInfo>("sim_start", {
      project: state.project,
      spec: {
        foldAngleDeg: sim3d.foldAngle, props: sim3d.props, liftMm: sim3d.liftMm, resolution: quality().resolution,
        interactive: qualityPref() !== "detailed" && !sim3d.props.length,
      },
      carry,
    });
    sim3d.info = info;
    qualitySubject(state.project.pieces.map((p) => p.id).join() + state.project.name);
    sim3d.builtVersion = startVersion;
    sim3d.frames = 0;
    build(info);
    await buildBody(info);
    if (keep) {
      for (const o of keep.objects) await invoke("sim_add_object", { object: o });
      for (const [id, grams, at] of keep.weights) await invoke("sim_add_weight", { id, target: { world: at }, grams });
      for (const [id, at] of keep.pins) await invoke("sim_pin", { id, target: { world: at } });
    }
    const buf = await invoke<ArrayBuffer>("sim_step", { frames: 0 });
    applyPositions(new Float32Array(buf));
    // An edit keeps the camera where the user put it, unless the work has changed size so much
    // (a back or a flap added) that it no longer suits.
    const grown = span() / Math.max(1, framedSpan);
    if (!carry || wasSuspended !== info.suspended || grown > 1.25 || grown < 0.6) frameView(true);
    sim3d.running = keepRunning && was;
    await refreshStatus();
  } catch (e) {
    sim3d.error = String(e);
    // An empty sheet has nothing to show yet; that is not worth a message.
    if (state.project.pieces.length) setStatus(`3D: ${e}`);
  } finally {
    sim3d.building = false;
    notify();
  }
}

const EMPTY: SimInfo = { suspended: false, pieces: [], rest: [], indices: [], boundary: [], boundaryFinish: [], stitches: [], rings: [], hardware: [], decor: [], seams: 0, fasteners: 0, laminated: 0, warnings: [], body: null };

function build(info: SimInfo): void {
  // A stress overlay from Detailed must not keep Auto on the full solver.
  // Only clear it if the new model actually lacks stress data.
  if (info.suspended) sim3d.heat = false;
  decorTick = 0; // Refresh seam decorations even when the new scene starts paused.
  for (const p of pieces) {
    p.geo.dispose();
    (p.grain.material as THREE.Material).dispose();
    (p.flesh.material as THREE.Material).dispose();
    (p.heat.material as THREE.Material).dispose();
    for (const r of p.rims) r.mesh.geometry.dispose();
    if (p.overlay) {
      p.overlay.geometry.dispose();
      const om = p.overlay.material as THREE.MeshStandardMaterial;
      om.map?.dispose();
      om.bumpMap?.dispose();
      om.dispose();
    }
  }
  cloth.clear();
  pieces = [];
  const n = info.rest.length / 2;
  positions = new Float32Array(n * 3);
  normals = new Float32Array(n * 3);
  shared = new THREE.BufferAttribute(positions, 3);
  shared.setUsage(THREE.DynamicDrawUsage);
  const normalAttr = new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array(n * 2);
  const uvAttr = new THREE.BufferAttribute(uv, 2);
  const colors = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  for (const pi of info.pieces) {
    const mat = state.project.materials.find((m) => m.id === pi.materialId);
    const color = mat?.color ?? colorFor(mat?.kind ?? "leather", mat?.name ?? "");
    const surf = surfaces(color, finishFor(mat?.kind ?? "leather", mat?.name ?? ""));
    for (let i = pi.vertexStart; i < pi.vertexStart + pi.vertexCount; i++) {
      uv[i * 2] = info.rest[i * 2] / surf.tileMm;
      uv[i * 2 + 1] = info.rest[i * 2 + 1] / surf.tileMm;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", shared);
    geo.setAttribute("normal", normalAttr);
    geo.setAttribute("uv", uvAttr);
    geo.setAttribute("color", colors);
    geo.setIndex(info.indices.slice(pi.indexStart, pi.indexStart + pi.indexCount));
    const halfT = pi.thicknessMm / 2;
    const grain = new THREE.Mesh(geo, offsetMaterial(surf.grain, -halfT));
    const flesh = new THREE.Mesh(geo, offsetMaterial(surf.flesh, halfT));
    const heat = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    // Shadows start from the leather's faces too, not from the middle of its thickness.
    grain.userData.offset = -halfT;
    flesh.userData.offset = halfT;
    grain.customDepthMaterial = offsetMaterial(DEPTH, -halfT);
    flesh.customDepthMaterial = offsetMaterial(DEPTH, halfT);
    heat.visible = sim3d.heat;
    grain.visible = flesh.visible = !sim3d.heat;
    for (const m of [grain, flesh, heat]) {
      m.castShadow = true;
      m.receiveShadow = true;
      cloth.add(m);
    }
    // Cut edges, grouped by finish: raw, burnished, painted, turned or bound.
    const groups = new Map<string, [number, number][]>();
    info.boundary.forEach(([a, b], k) => {
      if (a < pi.vertexStart || a >= pi.vertexStart + pi.vertexCount) return;
      const finish = info.boundaryFinish?.[k] ?? "raw";
      const f = info.suspended && finish === "bound" ? "rolled" : finish;
      if (!groups.has(f)) groups.set(f, []);
      groups.get(f)!.push([a, b]);
    });
    const rims: PieceMeshes["rims"] = [];
    for (const [finish, edges] of groups) {
      // Shaped by finish (rounded, beaded, folded, fibrous): hardware/edges.ts.
      const rim = makeRim(info, edges, finish, edgeMaterial(finish, color, surf), [pi.indexStart, pi.indexStart + pi.indexCount], surf.tileMm);
      rim.castShadow = true;
      cloth.add(rim);
      rims.push({ mesh: rim, edges });
    }
    // Stamps, tooling, paint and lettering drawn onto the grain.
    let overlay: THREE.Mesh | null = null;
    const cp = state.computed?.pieces.find((c) => c.id === pi.id);
    // Construction guides for folded tabs and sliders belong on the cutting
    // template. Their actual stitching and hardware appear on the sewn bag.
    const tex = cp ? markTextures(info.suspended ? {
      ...cp, marks: cp.marks?.filter((m) => m.kind !== "text" || !/^x$|tri[- ]?glide/i.test(m.text?.trim() ?? "")),
    } : cp) : null;
    if (tex) {
      const ouv = new Float32Array(n * 2);
      for (let i = pi.vertexStart; i < pi.vertexStart + pi.vertexCount; i++) {
        ouv[i * 2] = (info.rest[i * 2] - tex.min.x) / tex.size.x;
        ouv[i * 2 + 1] = 1 - (info.rest[i * 2 + 1] - tex.min.y) / tex.size.y;
      }
      const og = new THREE.BufferGeometry();
      og.setAttribute("position", shared);
      og.setAttribute("normal", normalAttr);
      og.setAttribute("uv", new THREE.BufferAttribute(ouv, 2));
      og.setIndex(info.indices.slice(pi.indexStart, pi.indexStart + pi.indexCount));
      const om = new THREE.MeshStandardMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 1.2, side: THREE.BackSide, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      overlay = new THREE.Mesh(og, offsetMaterial(om, -halfT - 0.06));
      overlay.renderOrder = 2;
      cloth.add(overlay);
    }
    grain.userData.piece = flesh.userData.piece = heat.userData.piece = pi.id;
    pieces.push({ geo, grain, flesh, heat, rims, overlay, halfT });
  }
  buildStitches(info);
  buildHardware(info);
  buildProps();
}

/** Push a surface material out along its normal by `offset` mm (gives the leather thickness). */
const DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });

/** The contact shading draws everything once with one plain material, which leaves the leather without
 *  its thickness: fittings and wire buried in it then showed as dents. Give each leather face its own. */
function contactOnTheSurface(pass: GTAOPass): void {
  const p = pass as unknown as { normalMaterial: THREE.Material; renderOverride: (r: THREE.WebGLRenderer, m: THREE.Material, t: THREE.WebGLRenderTarget, c: number, a: number) => void };
  const plain = new Map<string, THREE.Material>();
  p.renderOverride = (r, mat, target, color, alpha) => {
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      swapped.push([mesh, mesh.material]);
      const off = mesh.userData.offset as number | undefined;
      if (off === undefined) {
        mesh.material = mat;
        return;
      }
      const side = (mesh.material as THREE.Material).side;
      const key = `${off.toFixed(4)}|${side}`;
      let own = plain.get(key);
      if (!own) {
        const base = mat.clone();
        base.side = side;
        plain.set(key, (own = offsetMaterial(base, off)));
      }
      mesh.material = own;
    });
    const before = r.getClearColor(new THREE.Color());
    const beforeAlpha = r.getClearAlpha();
    const auto = r.autoClear;
    r.setRenderTarget(target);
    r.autoClear = false;
    r.setClearColor(color, alpha);
    r.clear();
    r.render(scene, camera);
    r.autoClear = auto;
    r.setClearColor(before, beforeAlpha);
    for (const [mesh, m] of swapped) mesh.material = m;
  };
}

function offsetMaterial(base: THREE.Material, offset: number): THREE.Material {
  const m = base.clone();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n transformed += normalize(normal) * ${offset.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => `offset${offset.toFixed(4)}${base.uuid}`;
  return m;
}

/** Material for a cut edge by its finish (hardware/edges.ts). */
function edgeMaterial(finish: string, color: string, surf: ReturnType<typeof surfaces>): THREE.Material {
  return rimMaterial(finish, color, surf);
}

function buildStitches(info: SimInfo): void {
  if (stitchSet) {
    extras.remove(stitchSet.thread, stitchSet.lace);
    stitchSet.thread.geometry.dispose();
    stitchSet.lace.geometry.dispose();
  }
  const color = state.project.threadColor ?? "#efe4c8";
  // Lace in a darker tone of the first leather.
  const m0 = state.project.materials[0];
  const lace = new THREE.Color(m0?.color ?? colorFor(m0?.kind ?? "leather", m0?.name ?? "")).multiplyScalar(0.55);
  stitchSet = stitchMeshes(info, color, `#${lace.getHexString()}`);
  extras.add(stitchSet.thread, stitchSet.lace);
}

const BRASS = new THREE.MeshStandardMaterial({ color: "#c9a24a", metalness: 1, roughness: 0.28 });

/** Set hardware, labelled fasteners and punched holes, instanced by kind (hardware/instances.ts). */
let hwLayer: HardwareLayer | null = null;
/** Where the rings hang: seven numbers each, after the leather's positions. */
let swing: Float32Array = new Float32Array(0);
let metalPicked = false;

function buildHardware(info: SimInfo): void {
  extras.remove(hardware);
  hwLayer?.dispose();
  if (!metalPicked) sim3d.metal = info.suspended ? "gunmetal" : "brass";
  hwLayer = new HardwareLayer(info, sim3d.metal, state.project.pieces, state.project.materials);
  hardware = hwLayer.group;
  extras.add(hardware);
}

const WOOD = new THREE.MeshStandardMaterial({ color: "#6b4528", roughness: 0.7 });
const STEEL = new THREE.MeshStandardMaterial({ color: "#a7a9ad", metalness: 1, roughness: 0.3 });

function buildProps(): void {
  for (const ch of propGroup.children) {
    if (ch instanceof THREE.Mesh) ch.geometry.dispose();
  }
  propGroup.clear();
  for (const p of sim3d.props) {
    let m: THREE.Mesh;
    if (p.type === "box") {
      const s = [p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2]];
      m = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), WOOD);
      m.position.set((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2);
    } else if (p.type === "pedestal") {
      m = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius, p.top, 64), BRASS);
      m.rotation.x = Math.PI / 2;
      m.position.set(p.center[0], p.center[1], p.top / 2);
    } else {
      const a = new THREE.Vector3(...p.a);
      const b = new THREE.Vector3(...p.b);
      m = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius, a.distanceTo(b), 24), STEEL);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    }
    m.castShadow = m.receiveShadow = true;
    propGroup.add(m);
  }
}

// ---------- per-frame updates ----------

function surfacePoint(tri: number, bary: [number, number, number]): { p: THREE.Vector3; n: THREE.Vector3 } {
  const info = sim3d.info!;
  const ids = [info.indices[tri * 3], info.indices[tri * 3 + 1], info.indices[tri * 3 + 2]];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  ids.forEach((id, k) => {
    p.x += positions![id * 3] * bary[k];
    p.y += positions![id * 3 + 1] * bary[k];
    p.z += positions![id * 3 + 2] * bary[k];
    n.x += normals![id * 3] * bary[k];
    n.y += normals![id * 3 + 1] * bary[k];
    n.z += normals![id * 3 + 2] * bary[k];
  });
  return { p, n: n.normalize() };
}

function computeNormals(): void {
  const info = sim3d.info!;
  const pos = positions!;
  const nor = normals!;
  nor.fill(0);
  const ix = info.indices;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      nor[k] += nx;
      nor[k + 1] += ny;
      nor[k + 2] += nz;
    }
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
    nor[i] /= l;
    nor[i + 1] /= l;
    nor[i + 2] /= l;
  }
}

function applyPositions(buf: Float32Array): void {
  if (!positions || !sim3d.info) return;
  const n = positions.length;
  // A frame from the simulation before a rebuild has a different number of points: skip it.
  if (buf.length < n) return;
  positions.set(buf.subarray(0, n));
  const rings = sim3d.info.rings?.length ?? 0;
  swing = buf.slice(n, n + rings * 7);
  computeNormals();
  invalidate();
  shared!.needsUpdate = true;
  if (pieces.length) pieces[0].geo.getAttribute("normal").needsUpdate = true;
  for (const [k, p] of pieces.entries()) {
    // Every geometry indexes the same global position array. Three's default
    // computeBoundingSphere scans ALL vertices twice for every single piece.
    const { vertexStart, vertexCount } = sim3d.info.pieces[k];
    const box = p.geo.boundingBox ??= new THREE.Box3();
    box.setFromArray(positions.subarray(vertexStart * 3, (vertexStart + vertexCount) * 3));
    box.getBoundingSphere(p.geo.boundingSphere ??= new THREE.Sphere());
    p.geo.boundingSphere.radius += p.halfT + 0.1;
    if (p.overlay) p.overlay.geometry.boundingSphere = p.geo.boundingSphere;
    updateRim(p);
  }
  syncStitches();
  updateHardware();
  if (decorTick++ % 3 === 0) refreshDecor();
  // Objects follow the cloth positions in the same buffer.
  const objs = sim3d.status?.objects ?? [];
  objs.forEach((o, k) => {
    const m = objectMeshes.get(o.id);
    // Seven numbers each: its place, then how it is turned (w, x, y, z).
    const i = n + (rings + k) * 7;
    if (!m || buf.length < i + 7) return;
    m.position.set(buf[i], buf[i + 1], buf[i + 2]);
    m.quaternion.set(buf[i + 4], buf[i + 5], buf[i + 6], buf[i + 3]);
  });
}

function syncStitches(): void {
  if (!stitchSet) return;
  stitchSet.thread.visible = stitchSet.lace.visible = sim3d.stitches;
  if (sim3d.stitches) updateStitches(surfaceAccess, stitchSet);
  invalidate();
}

function updateRim(p: PieceMeshes): void {
  for (const r of p.rims) writeRim(r.mesh, positions!, normals!, p.halfT);
}

let decorTick = 0;
const DECOR_MATS = {
  welt: new THREE.MeshStandardMaterial({ color: "#3a2416", roughness: 0.6 }),
  zip: new THREE.MeshStandardMaterial({ color: "#1e1d1c", roughness: 0.8 }),
  teeth: new THREE.MeshStandardMaterial({ color: "#b9bcc2", metalness: 1, roughness: 0.3 }),
};

function refreshDecor(): void {
  const info = sim3d.info;
  if (!info || !positions || !normals) return;
  updateDecor(decor, info, positions, normals, DECOR_MATS, (mid) => {
    const m = state.project.materials.find((x) => x.id === mid);
    const c = new THREE.Color(m?.color ?? colorFor(m?.kind ?? "leather", m?.name ?? "")).multiplyScalar(0.75);
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
  });
}

/** What the stitch builder needs to know about the cloth right now. */
const surfaceAccess = {
  get info(): SimInfo {
    return sim3d.info!;
  },
  at: (sp: { tri: number; bary: [number, number, number] }) => surfacePoint(sp.tri, sp.bary),
  thickness: (pid: string) => sim3d.info?.pieces.find((p) => p.id === pid)?.thicknessMm ?? 1.5,
  laceWidth: (pid: string) => state.project.pieces.find((p) => p.id === pid)?.stitch.holeMm ?? 3,
};

function updateHardware(): void {
  if (sim3d.info && hwLayer) hwLayer.update(surfacePoint, swing);
}

const PIN_MAT = new THREE.MeshStandardMaterial({ color: "#b3261e", roughness: 0.3 });
const PIN_HEAD_GEO = new THREE.SphereGeometry(3, 16, 12);
const PIN_SHAFT_GEO = new THREE.CylinderGeometry(0.5, 0.5, 8, 6);
/** Where a hand is still holding the leather: drawn over it, so it can be found from any side. */
const HOLD_MAT = new THREE.MeshBasicMaterial({ color: "#e0a63c", depthTest: false, transparent: true, opacity: 0.95 });
const HOLD_GEO = new THREE.SphereGeometry(1, 16, 12);
const WEIGHT_BODY_GEO = new THREE.CylinderGeometry(1, 1, 1.2, 32);
const WEIGHT_CORD_GEO = new THREE.CylinderGeometry(0.4, 0.4, 30, 4);

function updateMarkers(): void {
  markerGroup.clear();
  const st = sim3d.status;
  if (!st) return;
  for (const [, at] of st.pins) {
    const head = new THREE.Mesh(PIN_HEAD_GEO, PIN_MAT);
    head.position.set(at[0], at[1], at[2] + 4);
    const shaft = new THREE.Mesh(PIN_SHAFT_GEO, STEEL);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(at[0], at[1], at[2]);
    markerGroup.add(head, shaft);
  }
  for (const [, , vertex] of st.holds ?? []) {
    if (!positions) break;
    const dot = new THREE.Mesh(HOLD_GEO, HOLD_MAT);
    dot.position.fromArray(positions, vertex * 3);
    dot.scale.setScalar(Math.max(2.5, span() / 110));
    dot.renderOrder = 10;
    markerGroup.add(dot);
  }
  for (const [, grams, at] of st.weights) {
    const r = Math.cbrt(grams / 8.5 / Math.PI) * 4;
    const w = new THREE.Mesh(WEIGHT_BODY_GEO, BRASS);
    w.scale.set(r, r, r);
    w.rotation.x = Math.PI / 2;
    w.position.set(at[0], at[1], at[2] - 30 - r * 0.6);
    w.castShadow = true;
    const cord = new THREE.Mesh(WEIGHT_CORD_GEO, STEEL);
    cord.rotation.x = Math.PI / 2;
    cord.position.set(at[0], at[1], at[2] - 15);
    markerGroup.add(w, cord);
  }
}

/** A box with its edges and corners rounded the way the engine rounds them. */
function roundedBox(size: [number, number, number], cornerMm: number): THREE.BufferGeometry {
  const t = size.indexOf(Math.min(...size));
  const [a, b] = [(t + 1) % 3, (t + 2) % 3];
  const e = Math.min(4, size[t] * 0.49);
  const [w, d] = [size[a] / 2 - e, size[b] / 2 - e];
  const r = Math.max(0.01, Math.min(cornerMm - e, w, d));
  const s = new THREE.Shape();
  s.absarc(w - r, d - r, r, 0, Math.PI / 2, false);
  s.absarc(r - w, d - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(r - w, r - d, r, Math.PI, Math.PI * 1.5, false);
  s.absarc(w - r, r - d, r, Math.PI * 1.5, Math.PI * 2, false);
  const depth = size[t] - 2 * e;
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelSize: e, bevelThickness: e, bevelSegments: 4, curveSegments: 8 });
  geo.translate(0, 0, -depth / 2);
  const axis = (k: number) => new THREE.Vector3().setComponent(k, 1);
  return geo.applyMatrix4(new THREE.Matrix4().makeBasis(axis(a), axis(b), axis(t)));
}

let cardFace: { geo: THREE.PlaneGeometry; mat: THREE.MeshPhysicalMaterial } | undefined;

/** The printed face of the test cards: Dr. Jekyll and Mr. Hide's business card, on both sides. */
function printCard(mesh: THREE.Mesh, size: [number, number, number]): void {
  if (!cardFace) {
    const [w, h, k] = [size[0] - 4, size[1] - 4, 16];
    const c = document.createElement("canvas");
    [c.width, c.height] = [w * k, h * k];
    const g = c.getContext("2d")!;
    g.scale(k, k);
    g.fillStyle = "#efe4c8";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#a8822f";
    g.lineWidth = 0.35;
    g.strokeRect(2.2, 2.2, w - 4.4, h - 4.4);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const line = (text: string, y: number, font: string, color: string, gap = 0) => {
      g.font = font;
      g.letterSpacing = `${gap}px`;
      g.fillStyle = color;
      g.fillText(text, w / 2 + gap / 2, h / 2 + y);
    };
    line("HIDEWORK", -8.4, "700 3.4px Georgia, serif", "#8c2320", 1.3);
    line("Dr. Jekyll", -1.6, "700 7.2px Georgia, serif", "#2b1a10");
    line("& Mr. Hide", 6.6, "italic 700 7.2px Georgia, serif", "#2b1a10");
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    cardFace = { geo: new THREE.PlaneGeometry(w, h), mat: new THREE.MeshPhysicalMaterial({ map, roughness: 0.5 }) };
  }
  // The right way up from the front, however it went in.
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion);
  const turn = up.y + 2 * up.z < -0.01 ? Math.PI : 0;
  for (const side of [1, -1]) {
    const face = new THREE.Mesh(cardFace.geo, cardFace.mat.clone());
    face.position.z = side * (size[2] / 2 + 0.03);
    face.rotation.set(0, side < 0 ? Math.PI : 0, turn);
    face.receiveShadow = true;
    mesh.add(face);
  }
}

function syncObjects(): void {
  const objs = sim3d.status?.objects ?? [];
  for (const [id, m] of objectMeshes) {
    if (!objs.some((o) => o.id === id)) {
      extras.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      objectMeshes.delete(id);
    }
  }
  objs.forEach((o, k) => {
    if (objectMeshes.has(o.id)) return;
    const preset = Object.values(OBJECT_PRESETS).find((p) => p.name === o.name);
    const mat = new THREE.MeshPhysicalMaterial({ color: preset?.color ?? "#777", roughness: 0.35, clearcoat: 0.4, transparent: /bottle/i.test(o.name), opacity: /bottle/i.test(o.name) ? 0.75 : 1 });
    const s = o.shape;
    const geo = s.type === "box" ? roundedBox(s.size, o.cornerMm ?? 0) : s.type === "sphere" ? new THREE.SphereGeometry(s.radius, 32, 24) : new THREE.CylinderGeometry(s.radius, s.radius, s.height, 40);
    if (s.type === "cylinder") geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    const at = sim3d.status!.objectPositions[k]?.[1] ?? o.pos;
    mesh.position.set(at[0], at[1], at[2]);
    if (o.rot) mesh.quaternion.set(o.rot[1], o.rot[2], o.rot[3], o.rot[0]);
    if ((preset === OBJECT_PRESETS.card || preset === OBJECT_PRESETS.cards) && s.type === "box") printCard(mesh, s.size);
    extras.add(mesh);
    objectMeshes.set(o.id, mesh);
  });
  // Red where it does not fit.
  for (const o of objs) {
    const f = sim3d.status?.fits?.find((x) => x.id === o.id);
    objectMeshes.get(o.id)?.traverse((m) => ((m as THREE.Mesh).material as THREE.MeshPhysicalMaterial).emissive.set(f && f.overMm > 0.5 ? "#a01810" : "#000000"));
  }
}

export async function refreshStatus(): Promise<void> {
  try {
    sim3d.status = await invoke<SimStatus>("sim_status");
    syncObjects();
    updateMarkers();
    invalidate();
    if (sim3d.heat) await refreshHeat();
  } catch {
    sim3d.status = null;
  }
}

async function refreshHeat(): Promise<void> {
  const buf = await invoke<ArrayBuffer>("sim_utilisation");
  utilisation = new Float32Array(buf);
  const colors = pieces[0]?.geo.getAttribute("color") as THREE.BufferAttribute | undefined;
  if (!colors) return;
  const arr = colors.array as Float32Array;
  const c = new THREE.Color();
  for (let i = 0; i < utilisation.length; i++) {
    // Blue (relaxed) -> green -> yellow -> red (at the limit), on a log-ish scale.
    const u = Math.min(1, Math.sqrt(Math.max(0, utilisation[i])) * 1.6);
    c.setHSL((1 - u) * 0.66, 0.85, 0.5);
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  colors.needsUpdate = true;
  invalidate();
}

const detailedHint = "Suspended preview uses simplified physics. Choose View > Simulation quality > Detailed first.";

export function setHeat(on: boolean): void {
  if (on && sim3d.info?.suspended) {
    setStatus(detailedHint);
    return;
  }
  invalidate();
  sim3d.heat = on;
  for (const p of pieces) {
    p.heat.visible = on;
    p.grain.visible = p.flesh.visible = !on;
  }
  if (on) void refreshHeat();
  notify();
}

async function step(frames = 1): Promise<void> {
  stepping = true;
  try {
    const started = performance.now();
    const buf = await invoke<ArrayBuffer>("sim_step", { frames });
    const took = performance.now() - started;
    clock.recordBatch(frames, took);
    applyPositions(new Float32Array(buf));
    noteSim(frames, took);
    const before = sim3d.frames;
    sim3d.frames += frames;
    if (Math.floor(sim3d.frames / 20) !== Math.floor(before / 20)) {
      await refreshStatus();
      notify();
      if (sim3d.status?.metrics.settled && !dragging) {
        sim3d.running = false;
        const st = sim3d.status;
        const free = !sim3d.info?.suspended && !st.holds?.length && !st.objects.length && !st.pins.length && !st.weights.length;
        setStatus(noteRest(free) ?? (poseNote() || "Settled."));
        notify();
      }
    }
  } catch (e) {
    sim3d.running = false;
    setStatus(String(e));
  } finally {
    stepping = false;
  }
}

const suspendedAngle = new THREE.Vector3(-0.47, 1, 0.3).normalize();

/** On opening a sling the carrying strap would dwarf the pouch. Frame the
 * panels and leave room for both clips. An explicit Fit includes the strap. */
/** The model's size corner to corner, and what it was when the camera was last fitted to it. */
const span = (): number => (positions?.length ? new THREE.Box3().setFromArray(positions).getSize(new THREE.Vector3()).length() : 0);
let framedSpan = 0;

export function frameView(preview = false): void {
  const alone = !positions?.length && bodyGroup.visible;
  if (!positions?.length && !alone) return;
  framedSpan = span();
  const box = new THREE.Box3();
  if (preview && sim3d.info?.suspended) {
    for (const mesh of pieces) {
      const id = mesh.grain.userData.piece;
      const face = state.project.pieces.find(p => p.id === id)?.place?.face;
      if ((face === "front" || face === "back") && mesh.geo.boundingBox) box.union(mesh.geo.boundingBox);
    }
    if (!box.isEmpty()) {
      const height = box.max.z - box.min.z;
      box.max.z += Math.min(96, height * 0.46);
      box.min.z -= height * 0.08;
    }
  }
  const closeUp = !box.isEmpty();
  if (!closeUp) {
    if (alone) box.setFromObject(bodyGroup);
    else box.setFromArray(positions!);
    for (const m of propGroup.children) box.expandByObject(m);
    if (sim3d.info?.body) {
      // Worn pieces close up with some body round them; a bag with the whole figure.
      if (state.project.pieces.some((p) => p.place?.face === "body")) box.expandByVector(new THREE.Vector3(1, 1, 1).multiplyScalar(Math.max(60, 260 - span() / 4)));
      else box.expandByObject(bodyGroup);
    }
  }
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const r = Math.max(40, size.length() / 2);
  // Fit the narrower of the vertical and horizontal fields of view.
  const vHalf = (camera.fov / 2) * (Math.PI / 180);
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  // For a tall, narrow pouch use the actual projected width in split view.
  const dist = closeUp
    ? Math.max(size.z, Math.hypot(size.x, size.y) / camera.aspect) * 0.58 / Math.tan(vHalf)
    : (r / Math.sin(Math.min(vHalf, hHalf))) * 1.1;
  controls.target.copy(c);
  const dir = closeUp ? suspendedAngle : bodyGroup.visible ? new THREE.Vector3(sim3d.info?.body?.turnDeg ? -0.6 : 0.5, -0.8, 0.16).normalize() : new THREE.Vector3(0.55, -0.75, 0.6).normalize();
  camera.position.copy(c).addScaledVector(dir, dist);
  camera.near = Math.max(0.5, dist / 200);
  camera.far = dist * 30;
  camera.updateProjectionMatrix();
  sun.position.copy(c).add(new THREE.Vector3(r * 0.8, closeUp ? r * 1.5 : -r * 0.6, r * 2.5));
  sun.target.position.copy(c);
  const s = r * 1.8;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: r * 8 });
  // A small gap in mm, whatever the size of the item, so a shadow starts right at a fitting's edge.
  sun.shadow.bias = -0.08 / (r * 8);
  sun.shadow.camera.updateProjectionMatrix();
  gtao.updateGtaoMaterial({ radius: r * 0.05 });
  invalidate();
}

/** Zoom the 3D camera toward (factor > 1) or away from its target. */
export function zoom3d(factor: number): void {
  const t = controls.target;
  const offset = camera.position.clone().sub(t).multiplyScalar(1 / Math.max(0.05, factor));
  const d = offset.length();
  if (d < camera.near * 2 || d > camera.far * 0.8) return;
  camera.position.copy(t).add(offset);
}

/** Look at the target from a direction (unit vector toward the camera), keeping the distance. */
export function lookFrom(dir: THREE.Vector3): void {
  const t = controls.target.clone();
  const d = camera.position.distanceTo(t);
  const v = dir.clone().normalize();
  // Straight down or up: nudge so z-up orbiting stays well defined.
  if (Math.abs(v.z) > 0.999) v.set(0.001, -0.001, Math.sign(v.z));
  camera.position.copy(t).add(v.multiplyScalar(d));
}

/** Hardware colour: brass, nickel, gunmetal, copper or black. */
export function setMetal(m: Metal): void {
  invalidate();
  metalPicked = true;
  sim3d.metal = m;
  if (sim3d.info) buildHardware(sim3d.info);
  if (positions) updateHardware();
  notify();
}

export function viewPreset(name: "front" | "back" | "top" | "side" | "iso"): void {
  if (name === "iso" && sim3d.info?.suspended) return frameView(true);
  const t = controls.target.clone();
  const d = camera.position.distanceTo(t);
  const dirs: Record<string, THREE.Vector3> = {
    front: new THREE.Vector3(0, -1, 0.05),
    back: new THREE.Vector3(0, 1, 0.05),
    top: new THREE.Vector3(0.001, -0.001, 1),
    side: new THREE.Vector3(1, 0, 0.05),
    iso: new THREE.Vector3(0.55, -0.75, 0.6),
  };
  camera.position.copy(t).add(dirs[name].normalize().multiplyScalar(d));
}

// ---------- interaction ----------

/** Right-click (marking menu): whether the leather is under a screen point. */
export function leatherAt(clientX: number, clientY: number): boolean {
  return !!sim3d.info && !!pick({ clientX, clientY } as PointerEvent);
}

function pick(ev: PointerEvent): THREE.Intersection | null {
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const meshes = pieces.flatMap((p) => (sim3d.heat ? [p.heat] : [p.grain, p.flesh]));
  return raycaster.intersectObjects(meshes, false)[0] ?? null;
}

function hitVertex(hit: THREE.Intersection): number {
  const f = hit.face!;
  let best = f.a;
  let bd = Infinity;
  for (const i of [f.a, f.b, f.c]) {
    const d = hit.point.distanceTo(new THREE.Vector3(positions![i * 3], positions![i * 3 + 1], positions![i * 3 + 2]));
    if (d < bd) [best, bd] = [i, d];
  }
  return best;
}

function bindPointer(): void {
  const el = renderer.domElement;
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  // Capture phase, so a grab on the leather can stop the orbit control before it starts.
  el.addEventListener("pointerdown", async (ev) => {
    if (ev.button !== 0 || !sim3d.info || sim3d.building || sim3d.tool === "pan") return;
    const hit = pick(ev);
    try {
      if (sim3d.tool === "orbit" || sim3d.tool === "move") {
        if (!hit) return;
        controls.enabled = false;
        const vertex = hitVertex(hit);
        const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
        // Shift moves the whole piece; otherwise a hand-sized patch is pulled.
        const radius = ev.shiftKey ? 1e9 : 12;
        dragging = { vertex, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point), radius, from: [ev.clientX, ev.clientY], moved: false };
        el.setPointerCapture(ev.pointerId);
        await invoke("sim_drag", { vertex, target: hit.point.toArray(), radiusMm: radius });
        if (!sim3d.running) {
          sim3d.running = true;
          setStatus(ev.shiftKey ? "Moving the piece." : "Bending the leather. It stays where you leave it.");
        }
        notify();
      } else if (sim3d.tool === "pin" && hit) {
        controls.enabled = false;
        const id = uid("pin");
        await invoke("sim_pin", { id, target: { vertex: hitVertex(hit) } });
        await refreshStatus();
        setStatus("Pinned. Simulate (Space) to let the rest hang.");
        controls.enabled = true;
        notify();
      } else if (sim3d.tool === "weight" && hit) {
        controls.enabled = false;
        const id = uid("w");
        await invoke("sim_add_weight", { id, target: { vertex: hitVertex(hit) }, grams: sim3d.weightGrams });
        await refreshStatus();
        sim3d.running = true;
        controls.enabled = true;
        notify();
      } else if (sim3d.tool === "object") {
        controls.enabled = false;
        await dropObject(sim3d.objectPreset, hit ? hit.point : null);
        controls.enabled = true;
      }
    } catch (e) {
      dragging = null;
      controls.enabled = true;
      setStatus(String(e));
    }
  }, { capture: true });
  // One pull at a time: a fast mouse sends far more moves than the solver has steps, so only the
  // newest place is sent once the last one has been taken.
  let pull: number[] | null = null;
  let pulling: Promise<void> | null = null;
  const sendPulls = async () => {
    while (pull && dragging) {
      const target = pull;
      pull = null;
      await invoke("sim_drag", { vertex: dragging.vertex, target, radiusMm: dragging.radius }).catch(() => {});
    }
    pulling = null;
  };
  el.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    if (Math.hypot(ev.clientX - dragging.from[0], ev.clientY - dragging.from[1]) > 4) dragging.moved = true;
    const r = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(dragging.plane, p)) {
      pull = p.toArray();
      pulling ??= sendPulls();
    }
  });
  const endDrag = async () => {
    controls.enabled = true;
    if (!dragging) return;
    const { vertex, radius, moved } = dragging;
    dragging = null;
    pull = null;
    await pulling; // a pull still on its way must not arrive after the release
    // A bend stays where it was left, until Let go. (A sling swings, and a whole piece is put down.)
    if (moved && radius < 1e6 && !sim3d.info?.suspended) await invoke("sim_hold", { id: uid("hold"), target: { vertex }, radiusMm: radius }).catch(() => {});
    await invoke("sim_drag", { vertex: null, target: [0, 0, 0] }).catch(() => {});
    if (remeshAfterDrag) await remeshNow();
    await refreshStatus();
    notify();
  };
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);
}

/** Let go of the leather everywhere: it settles under its own weight. */
export async function letGo(): Promise<void> {
  await invoke("sim_let_go");
  await refreshStatus();
  setRunning(true);
}

/** How the piece sits and how what is inside it fits, in words. */
export function poseNote(): string {
  const st = sim3d.status;
  if (!st || sim3d.info?.suspended) return "";
  const said = (st.fits ?? []).map((f) => f.message);
  if (st.metrics.settled || st.sit?.verdict === "held" || st.sit?.verdict === "worn") said.push(st.sit.message);
  return said.join(" ");
}

/** Put a library object, or one of a given size, inside the piece: in the pocket it suits best. */
export async function putInside(what: string | { name: string; size: [number, number, number]; cornerMm?: number }, target?: object): Promise<string> {
  const o = typeof what === "string" ? OBJECT_PRESETS[what] : { name: what.name, shape: { type: "box" as const, size: what.size }, grams: Math.max(10, what.size[0] * what.size[1] * what.size[2] * 0.001), cornerMm: what.cornerMm };
  if (!o) throw new Error(`No object ${what}`);
  if (!sim3d.info) await rebuild();
  // It has to be sewn up before anything can go in it.
  if ((sim3d.status?.metrics.timeS ?? 0) < 1.2) await runFrames(110);
  const id = typeof what === "string" ? `in-${what}` : "in-size";
  const old = objectMeshes.get(id);
  if (old) {
    extras.remove(old);
    old.geometry.dispose();
    (old.material as THREE.Material).dispose();
    objectMeshes.delete(id);
  }
  const object: SimObject = { id, name: o.name, shape: o.shape, grams: Math.round(o.grams), pos: [0, 0, 0], cornerMm: o.cornerMm ?? 2 };
  try {
    await invoke("sim_put_in", { object, target: target ?? null });
  } finally {
    await refreshStatus();
  }
  sim3d.running = true;
  notify();
  return id;
}

/** Put a preset inside. A card goes in the slot behind the selected piece, if that is the size of one slot. */
export async function putPreset(k: string): Promise<void> {
  const id = selectedPieceId();
  const b = id && computedPiece(id)?.bounds;
  if (k === "card" && b && state.project.pieces.length > 1 && Math.max(b.max.x - b.min.x, b.max.y - b.min.y) < 130) {
    try {
      await putInside(k, { pieceId: id, at: { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2 } });
      return;
    } catch {
      // No slot behind that piece: the best one there is.
    }
  }
  await putInside(k);
}

/** Drop a library object above a point (or above the middle of the piece). */
export async function dropObject(preset: string, at: THREE.Vector3 | null): Promise<string> {
  const o = OBJECT_PRESETS[preset];
  if (!o || !positions) throw new Error(`No object ${preset}`);
  let p = at;
  if (!p) {
    const box = new THREE.Box3();
    for (let i = 0; i < positions.length; i += 3) box.expandByPoint(new THREE.Vector3(positions[i], positions[i + 1], positions[i + 2]));
    p = box.getCenter(new THREE.Vector3());
    p.z = box.max.z;
  }
  const half = o.shape.type === "box" ? o.shape.size[2] / 2 : o.shape.type === "sphere" ? o.shape.radius : o.shape.height / 2;
  const id = uid("o");
  const spec: SimObject = { id, name: o.name, shape: o.shape, grams: o.grams, cornerMm: o.cornerMm ?? 2, pos: [p.x, p.y, p.z + half + 25] };
  await invoke("sim_add_object", { object: spec });
  await refreshStatus();
  sim3d.running = true;
  setStatus(`${o.name} (${o.grams} g) dropped in. It is simulating.`);
  notify();
  return id;
}

export async function removeSceneItem(id: string): Promise<void> {
  await invoke("sim_remove", { id });
  await refreshStatus();
  sim3d.running = true;
  notify();
}

export async function setProps(props: Prop[], lift: number): Promise<void> {
  if (sim3d.info?.suspended && props.length) {
    setStatus("Scenery uses full cloth physics. Clear props to return to the suspended preview.");
  }
  sim3d.props = props;
  sim3d.liftMm = lift;
  // New scenery: start the scene fresh (pins and loads were placed for the old one).
  sim3d.status = null;
  for (const m of objectMeshes.values()) {
    extras.remove(m);
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }
  objectMeshes.clear();
  await rebuild();
}

export function bounds(): THREE.Box3 | null {
  if (!positions) return null;
  const box = new THREE.Box3();
  for (let i = 0; i < positions.length; i += 3) box.expandByPoint(new THREE.Vector3(positions[i], positions[i + 1], positions[i + 2]));
  return box;
}

export function setRunning(on: boolean): void {
  sim3d.running = on && !!sim3d.info;
  notify();
}

export async function resetSim(): Promise<void> {
  await invoke("sim_reset");
  const buf = await invoke<ArrayBuffer>("sim_step", { frames: 0 });
  applyPositions(new Float32Array(buf));
  await refreshStatus();
  notify();
}

/** Run the simulation for a number of frames without drawing each one (for agents). */
export async function runFrames(frames: number): Promise<void> {
  let rem = Math.max(0, Math.round(frames));
  let buf: ArrayBuffer | null = null;
  if (rem === 0) {
    buf = await invoke<ArrayBuffer>("sim_step", { frames: 0 });
  } else {
    while (rem > 0) {
      const chunk = Math.min(600, rem);
      buf = await invoke<ArrayBuffer>("sim_step", { frames: chunk });
      rem -= chunk;
    }
  }
  if (buf) applyPositions(new Float32Array(buf));
  await refreshStatus();
}

/** Image (base64) of the 3D window, scaled to at most `maxSize` px on its longest side. */
export function capture3d(maxSize = 1200, mime: "image/png" | "image/jpeg" = "image/png", jpegQuality = 0.86): string {
  controls.update();
  composer.render();
  const src = renderer.domElement;
  const k = Math.min(1, Math.max(64, maxSize) / Math.max(src.width, src.height, 1));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(src.width * k));
  out.height = Math.max(1, Math.round(src.height * k));
  out.getContext("2d")!.drawImage(src, 0, 0, out.width, out.height);
  return (mime === "image/jpeg" ? out.toDataURL("image/jpeg", jpegQuality) : out.toDataURL("image/png")).split(",")[1] ?? "";
}

export function needsRebuild(): boolean {
  return sim3d.builtVersion !== version;
}

/** Draw at the chosen quality: pixel density, soft shadows, ambient occlusion, anti-aliasing. */
function applyQuality(q: Quality): void {
  renderer.setPixelRatio(Math.min(q.pixelRatio, window.devicePixelRatio || 1));
  // The composer's offscreen textures keep the ratio it was created with
  // unless updated explicitly (especially expensive on Retina displays).
  composer.setPixelRatio(renderer.getPixelRatio());
  renderer.shadowMap.enabled = q.shadows;
  sun.castShadow = q.shadows;
  if (sun.shadow.mapSize.x !== q.shadowMap) {
    sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  gtao.enabled = q.occlusion;
  smaa.enabled = q.antialias;
  invalidate();
}
