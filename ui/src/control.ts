// Handles calls from AI agents (via hidework-mcp and the Rust control channel). Each method maps
// to the same edits a person makes in the interface, so everything stays undoable and visible.

import { bodySizes, makeFitted, removeBody, setBody, setStrap, strapLengths, wear } from "./mannequin";
import { listen } from "@tauri-apps/api/event";
import { api } from "./api";
import { captureCanvas, fitView, zoomBy } from "./canvas";
import { applyFix } from "./checker";
import { captureDrape, defaultsFor, drape, loadPresets, setDrapeVisible } from "./drape";
import { deleteVertex, duplicatePiece, insertVertex, mirrorPiece, rectPiece, rotatePiece, roundedRectPiece, toggleCurve } from "./ops";
import { addStrap, closeFabricTest, deletePiece, makeGusset, openFabricTest, panel } from "./panels";
import { bounds, capture3d, dropObject, frameView, letGo, lookFrom, needsRebuild, putInside, rebuild, refreshStatus, removeSceneItem, resetSim, runFrames, setHeat, setMetal, setProps, sim3d, viewPreset } from "./view3d";
import * as THREE from "three";
import { invoke } from "@tauri-apps/api/core";
import { COMMANDS, exactCommand, runCommand } from "./commands";
import { mirroredPiece, ovalPiece, slotPiece } from "./shapeops";
import { alignSelected, copySelection, cutSelection, distributeSelected, mergeSelected, pasteClipboard, selectPieces, selectedPieces, setSnapGrid, toggleSnap, type AlignTo } from "./editing";
import { ensureVisible, layout, setLayout, visible, type Layout } from "./layout";
import type { FixAction } from "./checktypes";
import type { Prop } from "./simtypes";
import { edit, fixSelection, historyCounts, notify, piece, redo, setProject, state, uid, undo, whenComputed, withBatch, type Sel } from "./store";
import { OZ_MM, typing } from "./units";
import type { Edge, Material, Physics, Piece, Project, Scene, StrapParams, V } from "./types";
import type { BodyPart, Carry } from "./types";

type Params = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Handler = (p: Params) => Promise<unknown> | unknown;

// WebView2/Chromium pauses requestAnimationFrame when minimized or occluded; never deadlock.
const nextFrame = (): Promise<void> => {
  if (document.hidden) return new Promise((r) => setTimeout(r, 16));
  return Promise.race([
    new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    new Promise<void>((r) => setTimeout(r, 150)),
  ]);
};

function need<T>(v: T | undefined | null, what: string): T {
  if (v === undefined || v === null) throw new Error(`${what} not found.`);
  return v;
}

function pc(p: Params): Piece {
  return need(piece(String(p.pieceId ?? "")), `Piece ${p.pieceId}`);
}

function pieceDetail(p: Piece) {
  const c = state.computed;
  const cp = c?.pieces.find((x) => x.id === p.id);
  return {
    id: p.id,
    name: p.name,
    materialId: p.materialId,
    position: p.position,
    cutCount: p.cutCount,
    grainDeg: p.grainDeg,
    notes: p.notes ?? "",
    stitch: p.stitch,
    seamAllowanceMm: p.seamAllowanceMm,
    size: cp ? { width: +(cp.bounds.max.x - cp.bounds.min.x).toFixed(2), height: +(cp.bounds.max.y - cp.bounds.min.y).toFixed(2) } : null,
    vertices: p.vertices,
    edges: p.edges.map((e, i) => {
      const ce = cp?.edges[i];
      return {
        index: i,
        type: e.type,
        ...(e.type === "cubic" ? { c1: e.c1, c2: e.c2 } : {}),
        stitched: e.stitched,
        skiveMm: e.skiveMm ?? 0,
        finish: e.finish ?? "raw",
        turnMm: e.turnMm ?? 0,
        crease: !!e.crease,
        lengthMm: ce ? +ce.lengthMm.toFixed(2) : null,
        stitchLengthMm: ce ? +ce.stitchLengthMm.toFixed(2) : null,
        holes: ce ? ce.holeCount : null,
      };
    }),
    folds: p.folds.map((f) => ({ ...f, allowanceMm: cp?.folds.find((g) => g.id === f.id)?.shiftMm ?? null })),
    holes: p.holes,
    hardware: p.hardware ?? [],
    marks: p.marks ?? [],
    tooling: p.tooling ?? [],
    place: p.place ?? { face: "flat" },
  };
}

async function summary(includeProject: boolean): Promise<unknown> {
  const c = state.computed;
  const proj = state.project;
  const stats = await api.materialStats(proj).catch(() => []);
  return {
    name: proj.name,
    units: proj.units,
    file: state.filePath,
    unsaved: state.dirty,
    view: lastView,
    tool: state.tool,
    selection: state.sel,
    printPages: state.pages,
    materials: proj.materials.map((m, idx) => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      thicknessMm: +m.thicknessMm.toFixed(3),
      oz: +(m.thicknessMm / OZ_MM).toFixed(2),
      costPerSqft: m.costPerSqft ?? null,
      bendingLengthMm: stats[idx] ? +stats[idx].bendingLengthMm.toFixed(1) : null,
      physics: m.physics ?? "kind defaults",
    })),
    pieces: proj.pieces.map(pieceDetail),
    seams: proj.joins.map((j) => ({ ...j, construction: j.construction ?? "edgeToEdge", glue: j.glue ?? "none", check: c?.joins.find((r) => r.id === j.id) ?? null })),
    thread: proj.thread ?? "poly-0.6",
    form: proj.form ?? null,
    laminates: proj.laminates ?? [],
    warnings: c?.warnings ?? [],
    project: includeProject ? proj : undefined,
  };
}

/** Which window the last action concerned, for its automatic screenshot. */
let lastView: "pattern" | "3d" | "fabric" = "pattern";

function normalizeView(v?: string): "pattern" | "3d" | "fabric" {
  if (v === "drape" || v === "fabric") return "fabric";
  if (v === "3d") return "3d";
  if (v === "pattern") return "pattern";
  return lastView;
}

async function shot(view?: string, maxSize = 1200, format?: string): Promise<{ image: string; mime: "image/png" | "image/jpeg" }> {
  await whenComputed();
  const v = normalizeView(view);
  const mime: "image/png" | "image/jpeg" = format === "jpeg" ? "image/jpeg" : "image/png";
  const cap = Math.min(2048, Math.max(64, Math.round(Number(maxSize) || 1200)));
  if (v === "3d") await current3d();
  await nextFrame();
  if (v === "fabric") return { image: captureDrape(cap, mime), mime };
  // A window that is closed has no size, so its picture would be blank: open it for the picture only.
  const win = v === "3d" ? "3d" : "2d";
  const before = visible(win) ? null : layout();
  if (before) {
    ensureVisible(win);
    await new Promise((done) => setTimeout(done, 120));
    if (v === "pattern") fitView();
    else frameView();
    await nextFrame();
  }
  try {
    return { image: v === "3d" ? capture3d(cap, mime) : captureCanvas(cap, mime), mime };
  } finally {
    if (before) setLayout(before, true);
  }
}

/** Bring the 3D model up to date with the pattern. The window itself waits a moment after an edit
 * (and does not build while hidden), so a picture taken at once would show the model before it. */
async function current3d(): Promise<void> {
  await whenComputed();
  await settledBuild();
  if (state.computed && needsRebuild()) await rebuild(true, true);
}

async function ensureSim(): Promise<void> {
  await settledBuild();
  if (!sim3d.info || needsRebuild()) await rebuild();
  await settledBuild();
  if (!sim3d.info) throw new Error(sim3d.error || "Could not start the simulation.");
}

function physicsFromPreset(id: string): { name: string; kind: Material["kind"]; thicknessMm: number; physics: Physics } {
  const p = need(drape.presets.find((x) => x.id === id), `Preset ${id}`);
  return { name: p.name, kind: p.kind, thicknessMm: p.thicknessMm, physics: { ...p.physics } };
}

function addImportedPieces(imported: Piece[], materialId?: string): string[] {
  const mat = materialId || state.project.materials[0]?.id || "";
  const b = state.computed?.bounds;
  const startX = b ? b.max.x + 30 : 20;
  let minX = Infinity;
  for (const p of imported) {
    for (const q of p.vertices) minX = Math.min(minX, p.position.x + q.x);
  }
  const shiftX = Number.isFinite(minX) ? startX - minX : 0;
  const ids: string[] = [];
  edit((proj) => {
    for (const raw of imported) {
      const id = uid("p");
      const copy: Piece = { ...raw, id, materialId: raw.materialId || mat, position: { x: raw.position.x + shiftX, y: raw.position.y } };
      proj.pieces.push(copy);
      ids.push(id);
    }
  });
  if (ids.length) selectPieces(ids);
  return ids;
}

const handlers: Record<string, Handler> = {
  get_state: (p) => summary(!!p.includeProject),
  get_piece: (p) => {
    const x = pc(p);
    const seams = state.project.joins
      .filter((j) => j.a.pieceId === x.id || j.b.pieceId === x.id)
      .map((j) => ({ ...j, check: state.computed?.joins.find((r) => r.id === j.id) ?? null }));
    return { ...pieceDetail(x), seams };
  },
  screenshot: async (p) => {
    const v = normalizeView(p.view);
    lastView = v;
    if (v === "3d") await current3d();
    if (p.fit) {
      if (v === "3d") frameView();
      else if (v === "pattern") fitView();
    }
    return { view: lastView };
  },
  list_templates: () => api.templates(),
  new_project: async (p) => {
    setProject(await api.fromTemplate(String(p.template)), null);
    await whenComputed();
    fitView();
    return summary(false);
  },
  open_project: async (p) => {
    setProject(await api.load(String(p.path)), String(p.path));
    await whenComputed();
    fitView();
    return summary(false);
  },
  save_project: async (p) => {
    const path = String(p.path ?? state.filePath ?? "");
    if (!path) throw new Error("This project has never been saved; give a path.");
    await api.save(state.project, path);
    state.filePath = path;
    state.dirty = false;
    notify();
    return { saved: path };
  },
  set_project: async (p) => {
    const proj = p.project as Project;
    if (!proj || !Array.isArray(proj.pieces) || !Array.isArray(proj.materials)) {
      throw new Error("project must be a Hidework project object with pieces and materials.");
    }
    edit((x) => {
      // Remove stale keys from the previous project before copying so optional fields do not leak.
      for (const k of Object.keys(x) as (keyof Project)[]) delete (x as unknown as Record<string, unknown>)[k];
      Object.assign(x, JSON.parse(JSON.stringify(proj)));
    });
    fixSelection();
    await whenComputed();
    return summary(false);
  },
  batch: async (p) => {
    const ops = p.ops as { tool: string; params?: Params }[];
    if (!Array.isArray(ops) || !ops.length) throw new Error("Give a non-empty ops array.");
    return withBatch(async () => {
      const results: { tool: string; result: unknown }[] = [];
      for (const step of ops) {
        const name = String(step?.tool ?? "");
        if (!name || name === "batch" || name === "launch_app") {
          throw new Error(`Invalid tool in batch: ${name}`);
        }
        const h = handlers[name];
        if (!h) throw new Error(`Unknown tool in batch: ${name}`);
        const res = await h(step.params ?? {});
        results.push({ tool: name, result: res });
      }
      return { count: results.length, results };
    });
  },
  add_piece: (p) => {
    const at: V = { x: Number(p.x ?? 20), y: Number(p.y ?? 20) };
    const w = Number(p.width ?? 80);
    const ht = Number(p.height ?? 50);
    let piece: Piece;
    if (p.shape === "polygon") {
      const verts = (p.vertices ?? []) as V[];
      if (verts.length < 3) throw new Error("A polygon needs at least three vertices.");
      piece = rectPiece(at, 1, 1, String(p.name ?? "Panel"));
      piece.vertices = verts.map((v) => ({ x: Number(v.x), y: Number(v.y) }));
      piece.edges = verts.map(() => ({ type: "line", stitched: false }) as Edge);
    } else if (p.shape === "rounded") {
      piece = roundedRectPiece(at, w, ht, Number(p.radius ?? 6), String(p.name ?? "Panel"));
    } else if (p.shape === "oval" || p.shape === "circle") {
      piece = ovalPiece(at, w, p.shape === "circle" ? w : ht, String(p.name ?? (p.shape === "circle" ? "Circle" : "Oval")));
    } else if (p.shape === "slot" || p.shape === "strap_end") {
      const ends = p.shape === "slot" ? "both" : p.end === "point" ? "point" : "round";
      piece = slotPiece(at, w, ht, ends, String(p.name ?? (p.shape === "slot" ? "Slot" : "Strap end")));
    } else if (p.shape === "mirror_half") {
      const verts = ((p.vertices ?? []) as V[]).map((v) => ({ x: Number(v.x) + at.x, y: Number(v.y) + at.y }));
      if (verts.length < 3) throw new Error("mirror_half needs at least three vertices: start on the centre line, one or more beside it, end on the centre line.");
      piece = mirroredPiece(verts.map((v) => ({ p: v })), verts[0].x, String(p.name ?? "Panel"));
    } else piece = rectPiece(at, w, ht, String(p.name ?? "Panel"));
    if (p.materialId) piece.materialId = String(p.materialId);
    if (p.stitchAll) piece.edges.forEach((e) => (e.stitched = true));
    edit((x) => x.pieces.push(piece));
    state.sel = { kind: "piece", piece: piece.id };
    return { pieceId: piece.id };
  },
  update_piece: (p) => {
    const x = pc(p);
    edit(() => {
      if (p.name !== undefined) x.name = String(p.name);
      if (p.materialId !== undefined) x.materialId = String(p.materialId);
      if (p.cutCount !== undefined) x.cutCount = Math.max(1, Math.round(p.cutCount));
      if (p.seamAllowanceMm !== undefined) x.seamAllowanceMm = Math.max(0, p.seamAllowanceMm);
      if (p.grainDeg !== undefined) x.grainDeg = Number(p.grainDeg);
      if (p.notes !== undefined) x.notes = String(p.notes);
      if (p.x !== undefined) x.position.x = Number(p.x);
      if (p.y !== undefined) x.position.y = Number(p.y);
      if (p.stitchMarginMm !== undefined) x.stitch.marginMm = Number(p.stitchMarginMm);
      if (p.pitchMm !== undefined) x.stitch.pitchMm = Number(p.pitchMm);
      if (p.holeMm !== undefined) x.stitch.holeMm = Number(p.holeMm);
      if (p.stitchKind !== undefined) x.stitch.kind = p.stitchKind;
      if (p.rows !== undefined) x.stitch.rows = Math.max(1, Math.min(4, Math.round(p.rows)));
      if (p.rowGapMm !== undefined) x.stitch.rowGapMm = Number(p.rowGapMm);
    });
    return { pieceId: x.id };
  },
  delete_piece: (p) => {
    deletePiece(pc(p).id);
    return { deleted: p.pieceId };
  },
  transform_piece: (p) => {
    const x = pc(p);
    if (p.op === "duplicate") {
      const copy = duplicatePiece(x);
      edit((proj) => proj.pieces.push(copy));
      return { pieceId: copy.id };
    }
    if (!["mirror_x", "mirror_y", "rotate_cw", "rotate_ccw"].includes(String(p.op))) {
      throw new Error(`Unknown op ${p.op}`);
    }
    edit(() => {
      if (p.op === "mirror_x") mirrorPiece(x, "x");
      else if (p.op === "mirror_y") mirrorPiece(x, "y");
      else if (p.op === "rotate_cw") rotatePiece(x, true);
      else if (p.op === "rotate_ccw") rotatePiece(x, false);
    });
    return { pieceId: x.id };
  },
  edit_vertex: (p) => {
    const x = pc(p);
    const i = Number(p.index);
    if (p.op === "move") {
      need(x.vertices[i], `Vertex ${i}`);
      edit(() => (x.vertices[i] = { x: Number(p.x), y: Number(p.y) }));
      return { vertex: i };
    }
    if (p.op === "insert") {
      need(x.edges[i], `Edge ${i}`);
      let k = 0;
      edit((proj) => (k = insertVertex(proj, x, i, { x: Number(p.x), y: Number(p.y) })));
      return { vertex: k };
    }
    if (p.op === "delete") {
      need(x.vertices[i], `Vertex ${i}`);
      if (x.vertices.length <= 3) throw new Error("A piece needs at least three corners.");
      edit((proj) => deleteVertex(proj, x, i));
      return { deleted: i };
    }
    throw new Error(`Unknown edit_vertex op ${p.op}; expected move, insert or delete.`);
  },
  set_edge: (p) => {
    const x = pc(p);
    const idx: number[] = p.indices ?? (p.index !== undefined ? [p.index] : []);
    if (!idx.length) throw new Error("Give index or indices.");
    for (const i of idx) need(x.edges[i], `Edge ${i}`);
    edit(() => {
      for (const i of idx) {
        const e = x.edges[i];
        if (p.stitched !== undefined) e.stitched = !!p.stitched;
        if (p.skiveMm !== undefined) e.skiveMm = Math.max(0, Number(p.skiveMm));
        if (p.finish !== undefined) e.finish = p.finish;
        if (p.turnMm !== undefined) e.turnMm = Math.max(0, Number(p.turnMm));
        if (p.crease !== undefined) e.crease = !!p.crease;
        if (p.curved !== undefined && p.curved !== (e.type === "cubic")) toggleCurve(x, i);
        const e2 = x.edges[i];
        if (e2.type === "cubic") {
          if (p.c1) e2.c1 = { x: Number(p.c1.x), y: Number(p.c1.y) };
          if (p.c2) e2.c2 = { x: Number(p.c2.x), y: Number(p.c2.y) };
        }
      }
    });
    return { edges: idx };
  },
  add_fold: (p) => {
    const x = pc(p);
    const id = uid("f");
    edit(() => x.folds.push({ id, orientation: p.orientation === "vertical" ? "vertical" : "horizontal", position: Number(p.position), contentsMm: Number(p.contentsMm ?? 0) }));
    return { foldId: id };
  },
  update_fold: (p) => {
    const x = pc(p);
    const f = need(x.folds.find((y) => y.id === p.foldId), `Fold ${p.foldId}`);
    edit(() => {
      if (p.orientation) f.orientation = p.orientation;
      if (p.position !== undefined) f.position = Number(p.position);
      if (p.contentsMm !== undefined) f.contentsMm = Math.max(0, Number(p.contentsMm));
    });
    return { foldId: f.id };
  },
  add_hole: (p) => {
    const x = pc(p);
    const id = uid("h");
    edit(() =>
      x.holes.push({ id, center: { x: Number(p.x), y: Number(p.y) }, diameterMm: Number(p.diameterMm ?? 3), label: String(p.label ?? ""), lengthMm: Number(p.lengthMm ?? 0), angleDeg: Number(p.angleDeg ?? 0) }),
    );
    return { holeId: id };
  },
  update_hole: (p) => {
    const x = pc(p);
    const hd = need(x.holes.find((y) => y.id === p.holeId), `Hole ${p.holeId}`);
    edit(() => {
      if (p.x !== undefined) hd.center.x = Number(p.x);
      if (p.y !== undefined) hd.center.y = Number(p.y);
      if (p.diameterMm !== undefined) hd.diameterMm = Number(p.diameterMm);
      if (p.label !== undefined) hd.label = String(p.label);
      if (p.lengthMm !== undefined) hd.lengthMm = Number(p.lengthMm);
      if (p.angleDeg !== undefined) hd.angleDeg = Number(p.angleDeg);
    });
    return { holeId: hd.id };
  },
  add_join: (p) => {
    for (const side of [p.a, p.b]) {
      const x = need(piece(String(side?.pieceId)), `Piece ${side?.pieceId}`);
      for (const e of side.edges ?? []) need(x.edges[e], `Edge ${e} of ${x.name}`);
    }
    const id = uid("j");
    edit((proj) => proj.joins.push({ id, a: { pieceId: p.a.pieceId, edges: p.a.edges }, b: { pieceId: p.b.pieceId, edges: p.b.edges ?? [] }, construction: p.construction, glue: p.glue, glueWidthMm: p.glueWidthMm, insertMaterialId: p.insertMaterialId ?? null, insertMm: p.insertMm }));
    return { joinId: id };
  },
  delete_item: (p) => {
    const id = String(p.id);
    const kind = String(p.kind);
    const targets = p.pieceId ? [pc(p)] : state.project.pieces;
    // Validate existence before creating an undo snapshot.
    if (kind === "join") {
      if (!state.project.joins.some((j) => j.id === id)) throw new Error(`Seam ${id} not found.`);
    } else if (kind === "laminate") {
      if (!(state.project.laminates ?? []).some((l) => l.id === id)) throw new Error(`Laminate ${id} not found.`);
    } else if (kind === "material") {
      if (!state.project.materials.some((m) => m.id === id)) throw new Error(`Material ${id} not found.`);
      if (state.project.pieces.some((x) => x.materialId === id)) throw new Error("That material is still used by a piece.");
    } else if (["fold", "hole", "hardware", "mark", "tooling"].includes(kind)) {
      const found = targets.some((x) =>
        kind === "fold" ? x.folds.some((f) => f.id === id)
          : kind === "hole" ? x.holes.some((h) => h.id === id)
          : kind === "hardware" ? (x.hardware ?? []).some((h) => h.id === id)
          : kind === "mark" ? (x.marks ?? []).some((m) => m.id === id)
          : (x.tooling ?? []).some((t) => t.id === id),
      );
      if (!found) throw new Error(`${kind} ${id} not found.`);
    } else {
      throw new Error(`Unknown kind ${kind}`);
    }
    edit((proj) => {
      const scoped = p.pieceId ? proj.pieces.filter((x) => x.id === String(p.pieceId)) : proj.pieces;
      if (kind === "join") proj.joins = proj.joins.filter((j) => j.id !== id);
      else if (kind === "laminate") proj.laminates = (proj.laminates ?? []).filter((l) => l.id !== id);
      else if (kind === "material") proj.materials = proj.materials.filter((m) => m.id !== id);
      else
        for (const x of scoped) {
          if (kind === "fold") x.folds = x.folds.filter((f) => f.id !== id);
          if (kind === "hole") x.holes = x.holes.filter((f) => f.id !== id);
          if (kind === "hardware") x.hardware = (x.hardware ?? []).filter((f) => f.id !== id);
          if (kind === "mark") x.marks = (x.marks ?? []).filter((f) => f.id !== id);
          if (kind === "tooling") x.tooling = (x.tooling ?? []).filter((f) => f.id !== id);
        }
    });
    fixSelection();
    return { deleted: id, kind };
  },
  add_strap: async (p) => {
    const params: StrapParams = { ...p };
    const id = await addStrap(params, p.materialId, p.x !== undefined ? { x: Number(p.x), y: Number(p.y ?? 20) } : undefined);
    state.sel = { kind: "piece", piece: id };
    return { pieceId: id };
  },
  add_gusset: async (p) => {
    pc(p);
    await whenComputed();
    const id = await makeGusset(String(p.pieceId), (p.edges ?? []).map(Number), Number(p.widthMm ?? 40));
    return { pieceId: id };
  },
  add_lining: async (p) => {
    pc(p);
    const id = uid("p");
    const lining = await api.lining(state.project, String(p.pieceId), Number(p.insetMm ?? 2), id);
    edit((proj) => proj.pieces.push(lining));
    return { pieceId: id };
  },
  list_material_presets: async () => {
    await loadPresets();
    return drape.presets.map((x) => ({ ...x, oz: +(x.thicknessMm / OZ_MM).toFixed(1) }));
  },
  add_material: async (p) => {
    await loadPresets();
    const base = p.preset ? physicsFromPreset(String(p.preset)) : { name: "New material", kind: "leather" as const, thicknessMm: 4 * OZ_MM, physics: null as Physics | null };
    const id = uid("m");
    const thickness = p.thicknessMm !== undefined ? Number(p.thicknessMm) : p.oz !== undefined ? Number(p.oz) * OZ_MM : base.thicknessMm;
    edit((proj) =>
      proj.materials.push({ id, name: String(p.name ?? base.name), kind: p.kind ?? base.kind, thicknessMm: thickness, physics: base.physics, costPerSqft: p.costPerSqft ?? null }),
    );
    return { materialId: id };
  },
  update_material: (p) => {
    const m = need(state.project.materials.find((x) => x.id === p.materialId), `Material ${p.materialId}`);
    edit(() => {
      if (p.name !== undefined) m.name = String(p.name);
      if (p.kind !== undefined) m.kind = p.kind;
      if (p.thicknessMm !== undefined) m.thicknessMm = Number(p.thicknessMm);
      if (p.oz !== undefined) m.thicknessMm = Number(p.oz) * OZ_MM;
      if (p.costPerSqft !== undefined) m.costPerSqft = p.costPerSqft;
      const keys: (keyof Physics)[] = ["densityKgM3", "bendingModulusMpa", "tensileModulusMpa", "anisotropy", "biasStiffness", "friction"];
      if (keys.some((k) => p[k] !== undefined)) {
        const cur: Physics = m.physics ?? { densityKgM3: 900, bendingModulusMpa: 20, tensileModulusMpa: 80, anisotropy: 0.85, biasStiffness: 0.9, friction: 0.6 };
        for (const k of keys) if (p[k] !== undefined) cur[k] = Number(p[k]);
        m.physics = { ...cur };
      }
    });
    return { materialId: m.id };
  },
  calibrate_material: async (p) => {
    const m = need(state.project.materials.find((x) => x.id === p.materialId), `Material ${p.materialId}`);
    const cur: Physics = m.physics ?? { densityKgM3: 900, bendingModulusMpa: 20, tensileModulusMpa: 80, anisotropy: 0.85, biasStiffness: 0.9, friction: 0.6 };
    const e = await api.calibrate(m.thicknessMm, cur.densityKgM3, Number(p.overhangMm));
    edit(() => (m.physics = { ...cur, bendingModulusMpa: e }));
    return { materialId: m.id, bendingModulusMpa: +e.toFixed(3) };
  },
  bill_of_materials: (p) => api.bom(state.project, Number(p.wastePct ?? state.wastePct)),
  import_pattern: async (p) => {
    const units = p.units && p.units !== "auto" ? String(p.units) : "";
    const materialId = String(p.materialId ?? state.project.materials[0]?.id ?? "");
    const res = await invoke<{ pieces: Piece[]; warnings: string[]; unitsDetected: string; summary: string }>("import_pattern", {
      path: String(p.path),
      options: { units, materialId },
    });
    const pieceIds = addImportedPieces(res.pieces, materialId);
    return { pieceIds, count: pieceIds.length, unitsDetected: res.unitsDetected, summary: res.summary, warnings: res.warnings };
  },
  trace_pattern: async (p) => {
    const materialId = String(p.materialId ?? state.project.materials[0]?.id ?? "");
    const options: Record<string, unknown> = { materialId, preview: false };
    if (p.threshold !== undefined) options.threshold = Number(p.threshold);
    if (Array.isArray(p.corners) && p.corners.length === 4) {
      options.corners = p.corners;
      options.sheet = p.paper === "a4" ? "a4" : "letter";
    } else if (p.p1 && p.p2 && Number(p.distanceMm) > 0) {
      options.scalePoints = [p.p1, p.p2];
      options.scaleLengthMm = Number(p.distanceMm);
    }
    const res = await invoke<{ pieces: Piece[]; warnings: string[]; unitsDetected: string; summary: string }>("trace_pattern", {
      path: String(p.path),
      options,
    });
    const pieceIds = addImportedPieces(res.pieces, materialId);
    return { pieceIds, count: pieceIds.length, summary: res.summary, warnings: res.warnings };
  },
  hide_presets: () => invoke("hide_presets"),
  nest_on_hide: async (p) => {
    let hide = p.hide;
    if (!hide) {
      const presets = await invoke<{ id: string; hide: unknown }[]>("hide_presets");
      const pid = String(p.presetId ?? "side");
      const match = need(presets.find((x) => x.id === pid), `Hide preset ${pid}`);
      hide = match.hide;
    }
    const options: Record<string, unknown> = {
      includeSvg: !!p.includeSvg,
      ...(p.spacingMm !== undefined ? { spacingMm: Number(p.spacingMm) } : {}),
      ...(p.edgeMarginMm !== undefined ? { edgeMarginMm: Number(p.edgeMarginMm) } : {}),
      ...(p.grain !== undefined ? { grain: String(p.grain) } : {}),
      ...(p.sets !== undefined ? { sets: Math.max(0, Math.round(Number(p.sets))) } : {}),
      ...(p.timeMs !== undefined ? { timeMs: Math.max(100, Math.round(Number(p.timeMs))) } : {}),
    };
    return invoke("nest_on_hide", { project: state.project, hide, options });
  },
  cost_project: (p) => invoke("cost_project", { project: state.project, prices: p.prices ?? null }),
  run_drape: async (p) => {
    await loadPresets();
    const x = pc(p);
    await whenComputed();
    defaultsFor(x.id);
    if (p.scene) drape.scene = { ...drape.scene, ...p.scene } as Scene;
    if (p.seconds) drape.seconds = Number(p.seconds);
    if (Array.isArray(p.variants) && p.variants.length) {
      drape.variants = p.variants.map((v: Params) => {
        const source = v.materialId ? `m:${v.materialId}` : `p:${v.preset ?? "vegtan-soft"}`;
        const mat = v.materialId ? state.project.materials.find((m) => m.id === v.materialId) : undefined;
        const presetT = v.preset ? drape.presets.find((q) => q.id === v.preset)?.thicknessMm : undefined;
        const mm = v.thicknessMm ?? (v.oz !== undefined ? Number(v.oz) * OZ_MM : mat?.thicknessMm ?? presetT ?? 3 * OZ_MM);
        return { source, oz: Math.round((Number(mm) / OZ_MM) * 100) / 100, ...(v.label ? { label: String(v.label) } : {}) };
      });
    }
    openFabricTest();
    setDrapeVisible(true);
    lastView = "fabric";
    notify();
    const { runDrape, applyFrame, maxFrame } = await import("./drape");
    const r = await runDrape();
    drape.playing = false;
    applyFrame(maxFrame());
    return { scene: drape.scene, results: r.variants.map((v) => ({ label: v.label, ...v.metrics })) };
  },
  export: async (p) => {
    const path = String(p.path);
    const opts = { kerfMm: p.kerfMm, stitchHoleMm: p.stitchHoleMm, plateMm: p.plateMm, pieces: p.pieces ?? [] };
    const clean = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined));
    switch (p.format) {
      case "pdf":
        return { path, pages: await api.exportPdf(state.project, path, p.page ?? state.page, p.layout) };
      case "svg":
        await api.exportSvg(state.project, path);
        return { path };
      case "laser_svg":
        await api.exportLaserSvg(state.project, path, clean);
        return { path };
      case "dxf":
        await api.exportDxf(state.project, path, clean);
        return { path };
      case "stl":
        return { path, triangles: await api.exportStl(state.project, path, clean) };
      default:
        throw new Error(`Unknown format ${p.format}`);
    }
  },
  select: (p) => {
    const kind = String(p.kind);
    const s: Sel =
      kind === "none"
        ? { kind: "none" }
        : kind === "join" || kind === "material"
          ? { kind, id: String(p.id) }
          : kind === "piece"
            ? { kind: "piece", piece: pc(p).id }
            : kind === "edge" || kind === "vertex"
              ? { kind, piece: pc(p).id, index: Number(p.index) }
              : ["hole", "fold", "hardware", "mark", "tooling"].includes(kind)
                ? { kind: kind as "hole" | "fold" | "hardware" | "mark" | "tooling", piece: pc(p).id, id: String(p.id) }
                : (() => { throw new Error(`Unknown selection kind ${kind}`); })();
    state.sel = s;
    fixSelection();
    panel.special = null;
    notify();
    return { selection: state.sel };
  },
  view: (p) => {
    if (p.op === "fit") {
      fitView();
      frameView();
    }
    if (p.op === "zoom_in") zoomBy(1.4);
    if (p.op === "zoom_out") zoomBy(1 / 1.4);
    if (["front", "back", "top", "side", "iso"].includes(p.op)) {
      viewPreset(p.op);
      lastView = "3d";
    }
    if (p.op === "pattern") lastView = "pattern";
    if (p.op === "3d") lastView = "3d";
    if (p.op === "close_fabric_test") {
      closeFabricTest();
      setDrapeVisible(false);
    }
    return { view: lastView };
  },
  simulate: async (p) => {
    if (p.rebuild || p.foldAngleDeg !== undefined) {
      if (p.foldAngleDeg !== undefined) sim3d.foldAngle = Number(p.foldAngleDeg);
      await rebuild();
    }
    await ensureSim();
    if (p.stressMap && sim3d.info?.suspended) {
      throw new Error("The suspended preview has no stress data. Choose View > Simulation quality > Detailed in Hidework, then retry.");
    }
    if (p.reset) await resetSim();
    const seconds = Math.min(30, Math.max(0, Number(p.seconds ?? 3)));
    await runFrames(Math.round(seconds * 90));
    if (p.stressMap !== undefined) setHeat(!!p.stressMap);
    lastView = "3d";
    frameView(true);
    return sim3d.status;
  },
  sim_pin: async (p) => {
    await ensureSim();
    const id = String(p.id ?? uid("pin"));
    const target = p.world ? { world: p.world } : { pieceId: p.pieceId, at: { x: Number(p.x), y: Number(p.y) } };
    const vertex = await invoke<number>("sim_pin", { id, target });
    await refreshStatus();
    lastView = "3d";
    return { pinId: id, vertex };
  },
  sim_weight: async (p) => {
    await ensureSim();
    const id = String(p.id ?? uid("w"));
    const target = p.world ? { world: p.world } : { pieceId: p.pieceId, at: { x: Number(p.x), y: Number(p.y) } };
    const vertex = await invoke<number>("sim_add_weight", { id, target, grams: Number(p.grams ?? 200) });
    await refreshStatus();
    lastView = "3d";
    return { weightId: id, vertex };
  },
  sim_object: async (p) => {
    await ensureSim();
    let id: string;
    if (p.preset) {
      const at = p.world ? new THREE.Vector3(p.world[0], p.world[1], p.world[2]) : null;
      id = await dropObject(String(p.preset), at);
    } else {
      id = String(p.id ?? uid("o"));
      const b = bounds();
      const pos = p.world ?? (b ? [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z + 60] : [0, 0, 60]);
      await invoke("sim_add_object", { object: { id, name: String(p.name ?? "Object"), shape: p.shape, grams: Number(p.grams ?? 100), pos } });
      await refreshStatus();
    }
    sim3d.running = false;
    lastView = "3d";
    return { objectId: id };
  },
  sim_fit: async (p) => {
    await ensureSim();
    const target = p.pieceId !== undefined ? { pieceId: String(p.pieceId), at: { x: Number(p.x ?? 0), y: Number(p.y ?? 0) } } : undefined;
    const what = p.preset ? String(p.preset) : { name: String(p.name ?? "It"), size: (p.size as number[]).map(Number) as [number, number, number], cornerMm: p.cornerMm === undefined ? undefined : Number(p.cornerMm) };
    const id = await putInside(what, target);
    await runFrames(270);
    sim3d.running = false;
    lastView = "3d";
    return { objectId: id, fit: sim3d.status?.fits.find((f) => f.id === id), sit: sim3d.status?.sit };
  },
  sim_let_go: async (p) => {
    await ensureSim();
    await letGo();
    await runFrames(Math.round(Math.min(30, Number(p.seconds ?? 4)) * 90));
    sim3d.running = false;
    lastView = "3d";
    return { sit: sim3d.status?.sit, fits: sim3d.status?.fits, settled: sim3d.status?.metrics.settled };
  },
  sim_remove: async (p) => {
    await removeSceneItem(String(p.id));
    sim3d.running = false;
    lastView = "3d";
    return { removed: p.id };
  },
  sim_props: async (p) => {
    const preset = String(p.preset ?? "floor");
    await ensureSim();
    const b = bounds();
    if (!b) throw new Error("Nothing in 3D yet.");
    let props: Prop[] = [];
    let lift = 0;
    if (preset === "table_edge") {
      const mid = (b.min.x + b.max.x) / 2;
      props = [{ type: "box", min: [b.min.x - 300, b.min.y - 200, 0], max: [mid, b.max.y + 200, 300] }];
      lift = 301;
    } else if (preset === "pedestal") {
      const r = Math.max(15, Math.min(b.max.x - b.min.x, b.max.y - b.min.y) * 0.3);
      props = [{ type: "pedestal", center: [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2], radius: Number(p.radiusMm ?? r), top: 250 }];
      lift = 251;
    } else if (preset === "hook_bar") {
      const cx = (b.min.x + b.max.x) / 2;
      const cy = (b.min.y + b.max.y) / 2;
      const along = b.max.x - b.min.x >= b.max.y - b.min.y;
      props = [along ? { type: "bar", a: [cx, b.min.y - 100, 400], b: [cx, b.max.y + 100, 400], radius: 8 } : { type: "bar", a: [b.min.x - 100, cy, 400], b: [b.max.x + 100, cy, 400], radius: 8 }];
      lift = 415;
    } else if (preset === "custom") {
      props = (p.props ?? []) as Prop[];
      lift = Number(p.liftMm ?? 0);
    }
    await setProps(props, lift);
    lastView = "3d";
    return { props, liftMm: lift };
  },
  sim_status: async () => {
    await ensureSim();
    await refreshStatus();
    return sim3d.status;
  },
  history: (p) => {
    const n = Math.max(1, Math.round(Number(p.steps ?? 1)));
    const isRedo = p.op === "redo";
    let applied = 0;
    for (let i = 0; i < n; i++) {
      const before = historyCounts();
      if (isRedo ? before.redo === 0 : before.undo === 0) break;
      (isRedo ? redo : undo)();
      applied++;
    }
    const counts = historyCounts();
    return { op: isRedo ? "redo" : "undo", requested: n, applied, undoAvailable: counts.undo, redoAvailable: counts.redo };
  },
  list_catalogue: async () => api.catalogue(),
  update_join: (p) => {
    const j = need(state.project.joins.find((x) => x.id === p.joinId), `Seam ${p.joinId}`);
    edit(() => {
      if (p.construction !== undefined) j.construction = p.construction;
      if (p.glue !== undefined) j.glue = p.glue;
      if (p.glueWidthMm !== undefined) j.glueWidthMm = Number(p.glueWidthMm);
      if (p.insertMaterialId !== undefined) j.insertMaterialId = p.insertMaterialId || null;
      if (p.insertMm !== undefined) j.insertMm = Number(p.insertMm);
    });
    return { joinId: j.id };
  },
  add_hardware: async (p) => {
    const x = pc(p);
    const cat = await api.catalogue();
    if (!cat.hardware.some((h) => h.id === p.kind)) throw new Error(`Unknown hardware ${p.kind}. Use list_catalogue.`);
    const id = uid("hw");
    const at = { x: Number(p.x), y: Number(p.y) };
    let through: string | null = null;
    await withBatch(async () => {
      edit(() => (x.hardware = [...(x.hardware ?? []), { id, kind: String(p.kind), at, angleDeg: Number(p.angleDeg ?? 0), sizeMm: Number(p.sizeMm ?? 0), label: String(p.label ?? "") }]));
      if (p.throughPieceId) {
        await whenComputed();
        const world = await api.arrangePoint(state.project, x.id, at);
        const other = need(piece(String(p.throughPieceId)), `Piece ${p.throughPieceId}`);
        const oat = await api.arrangeInverse(state.project, other.id, world);
        edit(() => (other.hardware = [...(other.hardware ?? []), { id: `${id}b`, kind: String(p.kind), at: oat, angleDeg: Number(p.angleDeg ?? 0), sizeMm: Number(p.sizeMm ?? 0) }]));
        through = `${id}b`;
      }
    });
    state.sel = { kind: "hardware", piece: x.id, id };
    return { hardwareId: id, matchingId: through };
  },
  update_hardware: async (p) => {
    const x = pc(p);
    const hw = need((x.hardware ?? []).find((y) => y.id === p.hardwareId), `Hardware ${p.hardwareId}`);
    if (p.kind !== undefined) {
      const cat = await api.catalogue();
      if (!cat.hardware.some((h) => h.id === p.kind)) throw new Error(`Unknown hardware ${p.kind}. Use list_catalogue.`);
    }
    edit(() => {
      if (p.kind !== undefined) hw.kind = String(p.kind);
      if (p.x !== undefined) hw.at.x = Number(p.x);
      if (p.y !== undefined) hw.at.y = Number(p.y);
      if (p.angleDeg !== undefined) hw.angleDeg = Number(p.angleDeg);
      if (p.sizeMm !== undefined) hw.sizeMm = Number(p.sizeMm);
      if (p.label !== undefined) hw.label = String(p.label);
    });
    return { hardwareId: hw.id };
  },
  add_mark: (p) => {
    const x = pc(p);
    const id = uid("mk");
    edit(() => (x.marks = [...(x.marks ?? []), { id, kind: p.kind ?? "stamp", center: { x: Number(p.x), y: Number(p.y) }, size: { x: Number(p.width ?? 30), y: Number(p.height ?? 15) }, angleDeg: Number(p.angleDeg ?? 0), text: String(p.text ?? ""), pattern: String(p.pattern ?? "") }]));
    state.sel = { kind: "mark", piece: x.id, id };
    return { markId: id };
  },
  update_mark: (p) => {
    const x = pc(p);
    const mk = need((x.marks ?? []).find((y) => y.id === p.markId), `Mark ${p.markId}`);
    edit(() => {
      if (p.kind !== undefined) mk.kind = p.kind;
      if (p.x !== undefined) mk.center.x = Number(p.x);
      if (p.y !== undefined) mk.center.y = Number(p.y);
      if (p.width !== undefined) mk.size.x = Number(p.width);
      if (p.height !== undefined) mk.size.y = Number(p.height);
      if (p.angleDeg !== undefined) mk.angleDeg = Number(p.angleDeg);
      if (p.text !== undefined) mk.text = String(p.text);
      if (p.pattern !== undefined) mk.pattern = String(p.pattern);
    });
    return { markId: mk.id };
  },
  make_bag: async (p) => {
    await settledBuild();
    const style = p.style ?? "tote";
    const base = await api.bagDefaults(style);
    const params = { ...base, ...p, style };
    delete (params as Params).screenshot;
    setProject(await api.makeBag(params), null);
    await whenComputed();
    lastView = "3d";
    await settledBuild();
    await rebuild();
    await runFrames(60);
    frameView();
    return { pieces: state.project.pieces.map((x) => ({ id: x.id, name: x.name, face: x.place?.face ?? "flat" })), seams: state.project.joins.length };
  },
  arrange_piece: async (p) => {
    const x = pc(p);
    edit(() => {
      const pl = { face: "flat" as const, ...(x.place ?? {}) } as NonNullable<Piece["place"]>;
      if (p.face !== undefined) pl.face = p.face;
      if (p.offsetX !== undefined || p.offsetY !== undefined) pl.offset = { x: Number(p.offsetX ?? pl.offset?.x ?? 0), y: Number(p.offsetY ?? pl.offset?.y ?? 0) };
      if (p.layerMm !== undefined) pl.layerMm = Number(p.layerMm);
      if (p.spanMm !== undefined) pl.spanMm = Number(p.spanMm);
      if (p.tabMm !== undefined) pl.tabMm = Number(p.tabMm);
      x.place = pl;
    });
    await whenComputed();
    lastView = "3d";
    await rebuild();
    return { pieceId: x.id, place: x.place };
  },
  mannequin: async (p) => {
    const measures: Record<string, unknown> = {};
    for (const k of ["heightMm", "neckMm", "shoulderMm", "chestMm", "waistMm", "hipsMm", "upperArmMm", "forearmMm", "wristMm", "thighMm", "calfMm"]) if (p[k] !== undefined) measures[k] = Number(p[k]);
    if (p.carry !== undefined) measures.carry = String(p.carry);
    if (p.remove) await removeBody();
    else await setBody({ ...(p.size !== undefined ? { size: String(p.size) } : {}), ...measures });
    await runFrames(state.project.body ? 180 : 0);
    sim3d.running = false;
    lastView = "3d";
    return { body: state.project.body ?? null, sizes: (await bodySizes()).map((s) => s.id), strapLengths: await strapLengths(), worn: sim3d.status?.worn };
  },
  wear_piece: async (p) => {
    await wear(pc(p).id, p.part && p.part !== "none" ? (String(p.part) as BodyPart) : null);
    await runFrames(180);
    sim3d.running = false;
    lastView = "3d";
    return { worn: sim3d.status?.worn };
  },
  make_fitted_piece: async (p) => {
    const pieceId = await makeFitted(String(p.part) as BodyPart, Number(p.lengthMm ?? 180), Number(p.openingMm ?? 25), p.material === undefined ? undefined : String(p.material));
    await runFrames(180);
    sim3d.running = false;
    lastView = "3d";
    return { pieceId, worn: sim3d.status?.worn };
  },
  set_strap_length: async (p) => {
    await setStrap(Number(p.lengthMm), (p.carry ?? state.project.body?.carry ?? "across") as Carry);
    await runFrames(270);
    sim3d.running = false;
    lastView = "3d";
    return { worn: sim3d.status?.worn };
  },
  set_form: async (p) => {
    edit((proj) => {
      const f = { widthMm: 300, depthMm: 100, heightMm: 320, ...(proj.form ?? {}) };
      for (const k of ["widthMm", "depthMm", "heightMm", "cornerMm"] as const) if (p[k] !== undefined) f[k] = Number(p[k]);
      if (p.round !== undefined) f.round = !!p.round;
      proj.form = f;
    });
    await whenComputed();
    lastView = "3d";
    await rebuild();
    return { form: state.project.form };
  },
  set_thread: (p) => {
    edit((proj) => {
      if (p.thread !== undefined) proj.thread = String(p.thread);
      if (p.color !== undefined) proj.threadColor = String(p.color);
    });
    if (p.hardwareFinish) {
      setMetal(p.hardwareFinish);
      lastView = "3d";
    }
    return { thread: state.project.thread, color: state.project.threadColor };
  },
  add_laminate: (p) => {
    need(piece(String(p.a)), `Piece ${p.a}`);
    need(piece(String(p.b)), `Piece ${p.b}`);
    const id = uid("lam");
    edit((proj) => (proj.laminates = [...(proj.laminates ?? []), { id, a: String(p.a), b: String(p.b), glue: p.glue ?? "contactCement" }]));
    return { laminateId: id };
  },
  round_corner: async (p) => {
    const x = pc(p);
    const i = Number(p.vertex);
    const next = await api.roundCorner(x, i, Number(p.radiusMm ?? 8));
    edit((proj) => {
      const k = proj.pieces.findIndex((y) => y.id === x.id);
      proj.pieces[k] = { ...next, id: x.id };
      for (const j of proj.joins) for (const side of [j.a, j.b]) if (side.pieceId === x.id) side.edges = side.edges.map((e) => (e >= i ? e + 1 : e));
    });
    return { pieceId: x.id, edges: next.edges.length };
  },
  add_dart: async (p) => {
    const x = pc(p);
    const e = Number(p.edge);
    const [next, pair] = await api.addDart(x, e, Number(p.at ?? 0.5), Number(p.widthMm ?? 20), Number(p.depthMm ?? 40));
    const jid = uid("j");
    edit((proj) => {
      const k = proj.pieces.findIndex((y) => y.id === x.id);
      proj.pieces[k] = { ...next, id: x.id };
      for (const j of proj.joins) for (const side of [j.a, j.b]) if (side.pieceId === x.id) side.edges = side.edges.map((q) => (q > e ? q + 3 : q));
      proj.joins.push({ id: jid, a: { pieceId: x.id, edges: [pair[0]] }, b: { pieceId: x.id, edges: [pair[1]] } });
    });
    return { pieceId: x.id, dartEdges: pair, joinId: jid };
  },
  run_command: async (p) => {
    const words = String(p.text ?? "").trim().replace(/(\d)\s+(\d+\/\d+)/g, "$1-$2").split(/\s+/).filter(Boolean);
    if (!words.length) return { commands: COMMANDS.map((c) => c.id) };
    const cmd = exactCommand(words[0]);
    if (!cmd) throw new Error(`No command called ${words[0]}. Call run_command with no text to list them.`);
    typing.force = "mm";
    try {
      runCommand(cmd, words.slice(1));
    } finally {
      typing.force = null;
    }
    await new Promise((r) => setTimeout(r, 150));
    return { ran: cmd.id, status: state.status };
  },
  check_pattern: async () => {
    const issues = await api.check(state.project);
    return { count: issues.length, issues };
  },
  apply_fix: async (p) => {
    const action = p.fixAction as FixAction | undefined;
    if (!action || typeof action.kind !== "string") throw new Error("Give a fixAction object from check_pattern.");
    edit((proj) => applyFix(proj, action));
    await whenComputed();
    const remaining = await api.check(state.project);
    return { applied: action.kind, remainingIssues: remaining.length };
  },
  test_in_3d: async (p) => {
    const issues = await invoke<unknown[]>("sim_diagnose", { project: state.project, seconds: Number(p.seconds ?? 4) });
    return { count: issues.length, issues };
  },
  sim_pull: async (p) => {
    await ensureSim();
    let vertex: number;
    if (typeof p.vertex === "number") {
      vertex = Math.round(p.vertex);
    } else if (Array.isArray(p.world) && p.world.length === 3) {
      vertex = await invoke<number>("sim_nearest", { world: p.world.map(Number) });
    } else if (p.pieceId !== undefined && p.x !== undefined && p.y !== undefined) {
      // Resolve against the live mesh. After assembly, the flat pattern's
      // initial world position can be on a different layer or far off the strap.
      vertex = await invoke<number>("sim_nearest", { pieceId: String(p.pieceId), at: { x: Number(p.x), y: Number(p.y) } });
    } else {
      throw new Error("Give vertex, world [x,y,z], or pieceId + x + y.");
    }
    const radiusMm = p.wholePiece ? 1e9 : Number(p.radiusMm ?? 12);
    await invoke("sim_drag", { vertex, target: p.target, radiusMm });
    await runFrames(Number(p.frames ?? 60));
    if (p.hold && !p.wholePiece) await invoke("sim_hold", { id: uid("hold"), target: { vertex }, radiusMm });
    if (p.release !== false) await invoke("sim_drag", { vertex: null, target: [0, 0, 0], radiusMm: 0 });
    await refreshStatus();
    lastView = "3d";
    return { ok: true, vertex, metrics: sim3d.status?.metrics };
  },
  select_pieces: (p) => {
    selectPieces((p.pieceIds as string[]) ?? []);
    notify();
    return { selected: selectedPieces() };
  },
  clipboard: async (p) => {
    const op = String(p.op);
    if (p.pieceIds) { selectPieces(p.pieceIds as string[]); notify(); }
    if ((op === "copy" || op === "cut") && !selectedPieces().length) {
      throw new Error(`Select at least one piece before ${op}.`);
    }
    if (op === "copy") copySelection();
    else if (op === "cut") cutSelection();
    else if (op === "paste") pasteClipboard();
    else throw new Error("op must be copy, cut or paste");
    await new Promise((r) => setTimeout(r, 250));
    return { selected: selectedPieces(), status: state.status };
  },
  merge_pieces: (p) => {
    if (p.pieceIds) selectPieces(p.pieceIds as string[]);
    const before = state.project.pieces.length;
    if (selectedPieces().length < 2) throw new Error("Select at least two pieces to merge.");
    mergeSelected();
    if (state.project.pieces.length === before) throw new Error(state.status || "Pieces could not be merged.");
    return { selected: selectedPieces(), status: state.status };
  },
  arrange_selection: (p) => {
    if (p.pieceIds) selectPieces(p.pieceIds as string[]);
    const count = selectedPieces().length;
    if (p.align && count < 2) throw new Error("Select at least two pieces to align.");
    if (p.distribute && count < 3) throw new Error("Select at least three pieces to distribute.");
    if (p.align) alignSelected(String(p.align) as AlignTo);
    if (p.distribute) distributeSelected(String(p.distribute) as "x" | "y");
    return { status: state.status };
  },
  set_layout: (p) => {
    const layout = String(p.layout ?? "both") as Layout;
    setLayout(layout);
    if (layout === "3d") lastView = "3d";
    else if (layout === "pattern") lastView = "pattern";
    return { layout };
  },
  set_snap: (p) => {
    if (p.gridMm !== undefined) setSnapGrid(Number(p.gridMm));
    toggleSnap(Boolean(p.on ?? true));
    return { status: state.status };
  },
  add_tooling_design: async (p) => {
    const x = pc(p);
    const request = { design: String(p.design ?? "border"), tool: p.tool ?? null, at: p.at ?? { x: 0, y: 0 }, sizeMm: Number(p.sizeMm ?? 0), text: String(p.text ?? ""), insetMm: Number(p.insetMm ?? 0) };
    const strokes = await invoke<NonNullable<Piece["tooling"]>>("tooling_design", { piece: x, request, id: uid("tl") });
    edit(() => (x.tooling = [...(x.tooling ?? []), ...strokes]));
    return { added: strokes.length, ids: strokes.map((s) => s.id) };
  },
  page_count: async (p) => {
    const page = String(p.page ?? state.page) as "letter" | "a4";
    const fewest = await api.pageCount(state.project, page, "fewestPages");
    const drawn = await api.pageCount(state.project, page, "asDrawn");
    return { fewestPages: fewest, asDrawn: drawn };
  },
  look_from: async (p) => {
    lastView = "3d";
    await current3d();
    lookFrom(new THREE.Vector3(Number(p.x ?? 0.55), Number(p.y ?? -0.75), Number(p.z ?? 0.6)));
    return { ok: true };
  },
};

/** Wait for a 3D build already under way (for example the one started on launch). */
async function settledBuild(): Promise<void> {
  for (let k = 0; k < 600 && sim3d.building; k++) await new Promise((r) => setTimeout(r, 50));
}

/** Methods that do not return a screenshot by default. */
const READ_ONLY = new Set([
  "check_pattern", "test_in_3d", "page_count", "get_state", "get_piece",
  "list_templates", "list_material_presets", "list_catalogue", "bill_of_materials",
  "hide_presets", "nest_on_hide", "cost_project", "save_project", "export", "sim_status",
]);
/** Methods whose screenshot should keep the active/3D/fabric view instead of forcing 2D pattern. */
const NON_PATTERN = new Set([
  "sim_pull", "screenshot", "view", "set_layout", "set_thread", "simulate", "sim_pin",
  "sim_weight", "sim_object", "sim_fit", "sim_let_go", "sim_remove", "sim_props", "sim_status", "run_drape",
  "look_from", "make_bag", "arrange_piece", "set_form",
  "mannequin", "wear_piece", "make_fitted_piece", "set_strap_length",
]);

/** Serialize incoming control calls so concurrent MCP requests never race on shared UI state. */
let queue: Promise<void> = Promise.resolve();

export async function initControl(): Promise<void> {
  await listen<{ id: number; method: string; params: Params | null }>("hw-control", (ev) => {
    queue = queue.then(async () => {
      const { id, method } = ev.payload;
      const params = ev.payload.params ?? {};
      const h = handlers[method];
      if (!h) {
        await api.controlReply(id, { ok: false, error: `Unknown method ${method}` });
        return;
      }
      try {
        const result = await h(params);
        await whenComputed();
        const wantShot = method === "screenshot" || (params.screenshot ?? !READ_ONLY.has(method));
        let image: string | undefined;
        let imageMime: string | undefined;
        if (wantShot) {
          if (!NON_PATTERN.has(method)) lastView = "pattern";
          const captured = await shot(method === "screenshot" ? params.view : undefined, params.maxSize, params.format);
          image = captured.image;
          imageMime = captured.mime;
        }
        const joins = state.computed?.joins ?? [];
        const bad = joins.filter((j) => !j.ok).map((j) => ({ id: j.id, message: j.message }));
        const extra = NON_PATTERN.has(method) || READ_ONLY.has(method) ? {} : { seamsMatching: `${joins.length - bad.length}/${joins.length}`, ...(bad.length ? { seamProblems: bad } : {}) };
        await api.controlReply(id, {
          ok: true,
          result: result && typeof result === "object" && !Array.isArray(result) ? { ...(result as object), ...extra } : result,
          image,
          imageMime,
        });
      } catch (e) {
        await api.controlReply(id, { ok: false, error: e instanceof Error ? e.message : String(e) }).catch(() => {});
      }
    }).catch(() => {});
  });
  await invoke("control_ready");
}
