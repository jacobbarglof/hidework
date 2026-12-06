// Application state, undo history, and the recompute loop that asks the Rust core for geometry.

import { api } from "./api";
import type { Computed, ComputedPiece, Orientation, PageSize, Piece, Project } from "./types";

export type Sel =
  | { kind: "none" }
  | { kind: "piece"; piece: string }
  | { kind: "edge"; piece: string; index: number }
  | { kind: "vertex"; piece: string; index: number }
  | { kind: "hole"; piece: string; id: string }
  | { kind: "fold"; piece: string; id: string }
  | { kind: "hardware"; piece: string; id: string }
  | { kind: "mark"; piece: string; id: string }
  /** A tooling stroke (and, when it has a group, the whole ready-made design it belongs to). */
  | { kind: "tooling"; piece: string; id: string }
  | { kind: "join"; id: string }
  | { kind: "material"; id: string };

export type Tool = "select" | "hole" | "fold" | "join" | "measure" | "rect" | "polygon" | "hardware" | "mark" | "tooling";
export type Mode = "pattern";

export const state = {
  project: null as unknown as Project,
  computed: null as Computed | null,
  sel: { kind: "none" } as Sel,
  tool: "select" as Tool,
  foldOrientation: "horizontal" as Orientation,
  page: "letter" as PageSize,
  pages: 1,
  filePath: null as string | null,
  dirty: false,
  joinPending: null as { piece: string; edge: number } | null,
  status: "",
  mode: "pattern" as Mode,
  wastePct: 25,
};

const undoStack: string[] = [];
const redoStack: string[] = [];

/** A short name for each undo and redo step, kept in step with the stacks, for the history
 * timeline. `label` names a new step; the timeline sets it. */
export const history = { undo: [] as string[], redo: [] as string[], label: (): string => "Change" };
const listeners = new Set<() => void>();

/** Hardware picked in the library, placed by the next Punch click. */
export const placing = {
  /** A plain hole or slot for the Punch tool. */
  hardware: null as null | { label: string; diameterMm: number; lengthMm: number },
  /** Catalogue hardware for the Hardware tool. */
  kind: "rivet-m",
  /** Surface work for the Mark tool. */
  mark: { kind: "stamp" as import("./types").MarkKind, size: { x: 30, y: 15 }, text: "", pattern: "" },
};

export function subscribe(fn: () => void): void {
  listeners.add(fn);
}

export function notify(): void {
  for (const fn of listeners) fn();
}

export function setStatus(text: string): void {
  state.status = text;
  notify();
}

let batchDepth = 0;

/** Record the current project for undo. Call once before a change (or a drag). */
export function snapshot(): void {
  if (batchDepth > 0) return;
  undoStack.push(JSON.stringify(state.project));
  history.undo.push(history.label());
  if (undoStack.length > 300) {
    undoStack.shift();
    history.undo.shift();
  }
  redoStack.length = 0;
  history.redo.length = 0;
  state.dirty = true;
}

/** Run multiple edits as a single undoable transaction, rolling back cleanly on error. */
export async function withBatch<T>(fn: () => Promise<T> | T): Promise<T> {
  const outer = batchDepth === 0;
  const before = outer ? JSON.stringify(state.project) : "";
  if (outer) snapshot();
  batchDepth++;
  try {
    const out = await fn();
    batchDepth--;
    if (outer) {
      fixSelection();
      changed();
    }
    return out;
  } catch (e) {
    batchDepth--;
    if (outer) {
      undoStack.pop();
      history.undo.pop();
      state.project = JSON.parse(before);
      fixSelection();
      changed();
    }
    throw e;
  }
}

/** Make an undoable change and recompute. Rolls back the snapshot if `fn` throws. */
export function edit(fn: (p: Project) => void): void {
  const outer = batchDepth === 0;
  const before = outer ? JSON.stringify(state.project) : "";
  snapshot();
  try {
    fn(state.project);
  } catch (e) {
    if (outer) {
      undoStack.pop();
      history.undo.pop();
      state.project = JSON.parse(before);
    }
    throw e;
  }
  changed();
}

export function historyCounts(): { undo: number; redo: number } {
  return { undo: undoStack.length, redo: redoStack.length };
}

/** Bumped on every change, so panels can tell when cached reports are stale. */
export let version = 0;

export function changed(): void {
  version++;
  recompute();
  notify();
}

export function undo(): void {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(JSON.stringify(state.project));
  history.redo.push(history.undo.pop() ?? "Change");
  state.project = JSON.parse(prev);
  fixSelection();
  changed();
}

export function redo(): void {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(JSON.stringify(state.project));
  history.undo.push(history.redo.pop() ?? "Change");
  state.project = JSON.parse(next);
  fixSelection();
  changed();
}

/** Bumped when a different project is opened (not on edits or undo). */
export let generation = 0;

export function setProject(p: Project, path: string | null): void {
  generation++;
  state.project = p;
  state.filePath = path;
  state.dirty = false;
  state.sel = { kind: "none" };
  multi.sel = null;
  multi.ids = [];
  state.joinPending = null;
  undoStack.length = 0;
  redoStack.length = 0;
  history.undo.length = 0;
  history.redo.length = 0;
  changed();
}

/** Drop a selection that no longer points at anything (after undo or delete). */
export function fixSelection(): void {
  const s = state.sel;
  if (multi.sel === s && multi.ids.length) {
    // Keep the pieces of a multi-selection that still exist.
    selectPieces(multi.ids.filter((id) => !!piece(id)));
    return;
  }
  if (s.kind === "none") return;
  if (s.kind === "join") {
    if (!state.project.joins.some((j) => j.id === s.id)) state.sel = { kind: "none" };
    return;
  }
  if (s.kind === "material") {
    if (!state.project.materials.some((m) => m.id === s.id)) state.sel = { kind: "none" };
    return;
  }
  const p = piece(s.piece);
  if (!p) state.sel = { kind: "none" };
  else if ((s.kind === "edge" || s.kind === "vertex") && s.index >= p.vertices.length) state.sel = { kind: "piece", piece: p.id };
  else if (s.kind === "hole" && !p.holes.some((h) => h.id === s.id)) state.sel = { kind: "piece", piece: p.id };
  else if (s.kind === "fold" && !p.folds.some((f) => f.id === s.id)) state.sel = { kind: "piece", piece: p.id };
  else if (s.kind === "hardware" && !(p.hardware ?? []).some((x) => x.id === s.id)) state.sel = { kind: "piece", piece: p.id };
  else if (s.kind === "mark" && !(p.marks ?? []).some((x) => x.id === s.id)) state.sel = { kind: "piece", piece: p.id };
  else if (s.kind === "tooling" && !(p.tooling ?? []).some((x) => x.id === s.id)) state.sel = { kind: "piece", piece: p.id };
}

let inflight = false;
let again = false;
let pageTimer: number | undefined;
let idleWaiters: (() => void)[] = [];

/** Resolves once the latest edit has been computed. */
export function whenComputed(): Promise<void> {
  if (!inflight && !again) return Promise.resolve();
  return new Promise((r) => idleWaiters.push(r));
}

async function recompute(): Promise<void> {
  if (inflight) {
    again = true;
    return;
  }
  inflight = true;
  try {
    state.computed = await api.compute(state.project);
  } catch (e) {
    state.status = `Could not compute the pattern: ${e}`;
  } finally {
    inflight = false;
  }
  try {
    notify();
  } catch (e) {
    console.error("listener error:", e);
  }
  if (again) {
    again = false;
    void recompute();
  } else {
    const w = idleWaiters;
    idleWaiters = [];
    w.forEach((r) => r());
  }
  window.clearTimeout(pageTimer);
  pageTimer = window.setTimeout(async () => {
    try {
      state.pages = await api.pageCount(state.project, state.page);
      notify();
    } catch {
      /* page count is advisory */
    }
  }, 250);
}

export function piece(id: string): Piece | undefined {
  return state.project.pieces.find((p) => p.id === id);
}

export function computedPiece(id: string): ComputedPiece | undefined {
  return state.computed?.pieces.find((p) => p.id === id);
}

export function selectedPieceId(): string | null {
  const s = state.sel;
  return s.kind === "none" || s.kind === "join" || s.kind === "material" ? null : s.piece;
}

/**
 * Multi-selection: the pieces picked with Shift/Ctrl+click, a drag box or Select all. `state.sel`
 * stays a plain piece selection of the first id, so single-selection code keeps working; the
 * extra ids count only while `state.sel` is still the very object `selectPieces` made. Any code
 * that selects something else (a new `state.sel` object) therefore drops the multi-selection.
 */
export const multi = { sel: null as Sel | null, ids: [] as string[] };

/** Select these pieces (in order; the first is the primary one). An empty list selects nothing. */
export function selectPieces(ids: string[]): void {
  const uniq = [...new Set(ids)].filter((id) => !!piece(id));
  state.sel = uniq.length ? { kind: "piece", piece: uniq[0] } : { kind: "none" };
  multi.sel = uniq.length > 1 ? state.sel : null;
  multi.ids = uniq.length > 1 ? uniq : [];
}

/** True when more than one piece is selected. */
export function isMulti(): boolean {
  return multi.sel === state.sel && state.sel.kind === "piece" && multi.ids.length > 1;
}

/** Ids of all selected pieces: the multi-selection, or the one piece whose part is selected. */
export function selectedPieceIds(): string[] {
  if (isMulti()) return multi.ids.slice();
  const id = selectedPieceId();
  return id ? [id] : [];
}

export function uid(prefix: string): string {
  return `${prefix}${crypto.randomUUID().slice(0, 8)}`;
}
