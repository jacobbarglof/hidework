// Ready-sewn parts: a pocket, handle, flap, back or lining added to a piece in one step, already
// cut to fit, stitched, joined and placed in 3D. Each is one undo step.
//
// A part sewn onto a face remembers where it goes as its piece's `place.offset`: its bottom centre
// measured from the bottom centre of the piece under it (or of the side of the bag both stand on),
// the same convention the simulation uses (crates/hidework-core sim.rs and arrange.rs).

import { api } from "./api";
import { bringIntoView } from "./canvas";
import { offerUndo } from "./commandline";
import { PARTS, type PartId, type PartInfo } from "./partlist";
import { duplicatePiece, mirrorPiece, rectPiece, roundedRectPiece } from "./ops";
import { computedPiece, edit, notify, piece, selectedPieceId, setStatus, state, uid } from "./store";
import type { ComputedPiece, EdgeRef, Face, Join, Piece, Project, V } from "./types";

export { PARTS };
export type { PartId };

export const partInfo = (id: PartId): PartInfo => PARTS.find((p) => p.id === id)!;

/** The part being placed: it follows the pointer over the pattern until it is clicked down. */
export const arming = { part: null as PartId | null };

// ---------- where things are ----------

interface Box { x0: number; y0: number; x1: number; y1: number }

function box(cp: ComputedPiece): Box {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of cp.outline) {
    b.x0 = Math.min(b.x0, p.x);
    b.y0 = Math.min(b.y0, p.y);
    b.x1 = Math.max(b.x1, p.x);
    b.y1 = Math.max(b.y1, p.y);
  }
  return b;
}

const faceOf = (pc: Piece): Face => pc.place?.face ?? "flat";
const standsOnFloor = (f: Face): boolean => f === "front" || f === "back" || f === "left" || f === "right" || f === "wrapAround";
const marginOf = (pc: Piece): number => (pc.edges.some((e) => e.stitched) ? pc.stitch.marginMm : 0);

/** The point of a piece that its place is measured from, in its own pattern coordinates. */
function anchor(pc: Piece, b: Box, face: Face, withOffset: boolean): V {
  const o = withOffset ? pc.place?.offset ?? { x: 0, y: 0 } : { x: 0, y: 0 };
  const x = (b.x0 + b.x1) / 2 - o.x;
  if (face === "flat") return { x, y: b.y1 - o.y };
  if (standsOnFloor(face) || face === "backFlap") return { x, y: b.y1 - (face === "backFlap" ? 0 : o.y) - marginOf(pc) };
  return { x, y: (b.y0 + b.y1) / 2 - o.y };
}

/** The face a part takes when it is sewn onto `host`, or null where a part cannot follow it. */
function partFace(host: Piece): Face | null {
  const f = faceOf(host);
  if (f === "handleFront" || f === "handleBack" || f === "strapSides") return null;
  // The upright part of a back with a flap stands where a plain back does.
  return f === "backFlap" ? "back" : f;
}

export interface Placement {
  join: Join;
  part: Piece;
  host: Piece;
  /** Added to a point of the part's outline to find it on the host's outline. */
  shift: V;
}

/** Where a part sewn onto another piece's face sits on that piece, or null when it is not known. */
export function placementOf(join: Join): Placement | null {
  if (join.b.edges.length) return null;
  const part = piece(join.a.pieceId);
  const host = piece(join.b.pieceId);
  const cp = part && computedPiece(part.id);
  const ch = host && computedPiece(host.id);
  if (!part || !host || part.id === host.id || !cp || !ch) return null;
  const face = partFace(host);
  if (face === null || faceOf(part) !== face) return null;
  const a = anchor(part, box(cp), face, true);
  const b = anchor(host, box(ch), faceOf(host), face !== "flat");
  return { join, part, host, shift: { x: b.x - a.x, y: b.y - a.y } };
}

export function placements(): Placement[] {
  return state.project.joins.map(placementOf).filter((p): p is Placement => !!p);
}

export const placementOfPart = (id: string): Placement | null => {
  const j = state.project.joins.find((x) => x.a.pieceId === id && !x.b.edges.length);
  return j ? placementOf(j) : null;
};

/** Set where a part sits so that its outline lands `shift` away on its host. */
function setShift(part: Piece, pb: Box, host: Piece, hb: Box, shift: V): void {
  const face = partFace(host) ?? "flat";
  const bare = anchor(part, pb, face, false);
  const h = anchor(host, hb, faceOf(host), face !== "flat");
  const round = (v: number) => Math.round(v * 100) / 100;
  part.place = { ...(part.place ?? {}), face, offset: { x: round(bare.x + shift.x - h.x), y: round(bare.y + shift.y - h.y) } };
}

/** Move a sewn-on part to a new spot on its host (while dragging; the caller takes the undo step). */
export function movePart(p: Placement, shift: V): void {
  const cp = computedPiece(p.part.id);
  const ch = computedPiece(p.host.id);
  if (cp && ch) setShift(p.part, box(cp), p.host, box(ch), shift);
}

// ---------- fitting ----------

/** The flat area of a host around a point: the whole piece, or the panel between two folds. */
function panelAt(host: Piece, ch: ComputedPiece, at: V): Box {
  const b = box(ch);
  for (const f of ch.folds) {
    const lo = f.at;
    const hi = f.at + f.shiftMm;
    const across = f.orientation === "horizontal";
    const c = across ? at.y : at.x;
    const mid = (lo + hi) / 2;
    if (across) c < mid ? (b.y1 = Math.min(b.y1, lo - 2)) : (b.y0 = Math.max(b.y0, hi + 2));
    else c < mid ? (b.x1 = Math.min(b.x1, lo - 2)) : (b.x0 = Math.max(b.x0, hi + 2));
  }
  // Only the upright part of a back with a flap can carry a part in 3D.
  if (faceOf(host) === "backFlap") b.y0 = Math.max(b.y0, b.y1 - (state.project.form?.heightMm ?? b.y1 - b.y0));
  return b;
}

export interface Fit {
  w: number;
  h: number;
  x: number;
  y: number;
  /** What it is too narrow for between its stitch lines, on this piece ("a card"). */
  tight?: string;
}

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/** The size of a part on this host and where its top left corner goes, near `at` (a point of the
 * host's outline as drawn). It keeps clear of the edges and folds and settles on the centre line. */
export function fitPart(id: PartId, host: Piece, at: V, snapMm = 4): Fit | null {
  const ch = computedPiece(host.id);
  if (!ch || partFace(host) === null) return null;
  const p = panelAt(host, ch, at);
  const pw = p.x1 - p.x0;
  const ph = p.y1 - p.y0;
  const m = host.stitch.marginMm;
  // Clear of the host's own stitch line.
  const edge = host.edges.some((e) => e.stitched) ? 2 * m + 1 : m;
  const roomW = pw - 2 * edge;
  const roomH = ph - 2 * edge;
  if (roomW < 12 || roomH < 8) return null;
  let w: number;
  let h: number;
  // Contents plus 3 mm of ease each side, plus the stitch margins (none along the open top).
  if (id === "cardpocket") [w, h] = [85.6 + 6 + 2 * m, 54 - 10 + m];
  else if (id === "phonepocket") [w, h] = [78 + 6 + 2 * m, 130 + m];
  else if (id === "loop") [w, h] = [Math.min(roomW, 160), Math.min(25, roomH)];
  else [w, h] = [pw * 0.6, ph * 0.5];
  w = Math.round(Math.min(w, roomW) * 2) / 2;
  h = Math.round(Math.min(h, roomH) * 2) / 2;
  const needs = id === "cardpocket" ? 85.6 + 1 : id === "phonepocket" ? 78 + 2 : 0;
  const tight = w - 2 * m < needs ? (id === "cardpocket" ? "a card" : "a large phone") : undefined;
  let x = at.x - w / 2;
  const cx = (p.x0 + p.x1) / 2 - w / 2;
  if (Math.abs(x - cx) < snapMm) x = cx;
  return { tight, w, h, x: clamp(x, p.x0 + edge, p.x1 - edge - w), y: clamp(at.y - h / 2, p.y0 + edge, p.y1 - edge - h) };
}

/** Keep a dragged part on its host and settle it on the centre line. */
export function settleShift(p: Placement, shift: V, snapMm: number): V {
  const cp = computedPiece(p.part.id);
  const ch = computedPiece(p.host.id);
  if (!cp || !ch) return shift;
  const b = box(cp);
  const mid = { x: (b.x0 + b.x1) / 2 + shift.x, y: (b.y0 + b.y1) / 2 + shift.y };
  const a = panelAt(p.host, ch, mid);
  let x = shift.x;
  const centre = (a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2;
  if (Math.abs(x - centre) < snapMm) x = centre;
  const m = p.host.stitch.marginMm;
  return { x: clamp(x, a.x0 + m - b.x0, a.x1 - m - b.x1), y: clamp(shift.y, a.y0 + m - b.y0, a.y1 - m - b.y1) };
}

/** A clear spot on the pattern sheet for a new piece (w × h, its top left corner at 0, 0): beside or
 * under another piece, wherever the whole pattern stays most compact. */
function clearSpot(p: Project, w: number, h: number): V {
  const GAP = 25;
  const all: Box[] = p.pieces.map((pc) => {
    const cp = computedPiece(pc.id);
    const xs = cp ? [cp.bounds.min.x, cp.bounds.max.x] : pc.vertices.map((v) => v.x);
    const ys = cp ? [cp.bounds.min.y, cp.bounds.max.y] : pc.vertices.map((v) => v.y);
    return { x0: pc.position.x + Math.min(...xs), y0: pc.position.y + Math.min(...ys), x1: pc.position.x + Math.max(...xs), y1: pc.position.y + Math.max(...ys) };
  });
  const left = Math.min(...all.map((b) => b.x0));
  const top = Math.min(...all.map((b) => b.y0));
  const spots = all.flatMap((b) => [{ x: b.x1 + GAP, y: b.y0 }, { x: b.x1 + GAP, y: top }, { x: b.x0, y: b.y1 + GAP }, { x: left, y: b.y1 + GAP }]);
  let best = { x: Math.max(...all.map((b) => b.x1)) + GAP, y: top };
  let least = Infinity;
  for (const q of spots) {
    if (all.some((b) => q.x < b.x1 + GAP - 1 && q.x + w > b.x0 - GAP + 1 && q.y < b.y1 + GAP - 1 && q.y + h > b.y0 - GAP + 1)) continue;
    const wide = Math.max(q.x + w, ...all.map((b) => b.x1)) - left;
    const tall = Math.max(q.y + h, ...all.map((b) => b.y1)) - top;
    const score = Math.max(wide, tall) + (wide + tall) * 0.05;
    if (score < least) [least, best] = [score, q];
  }
  return { x: Math.round(best.x), y: Math.round(best.y) };
}

/** `clearSpot` for a piece whose outline may not start at 0, 0. */
function spotFor(pc: Piece): V {
  const xs = pc.vertices.map((v) => v.x);
  const ys = pc.vertices.map((v) => v.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const at = clearSpot(state.project, Math.max(...xs) - x, Math.max(...ys) - y);
  return { x: at.x - x, y: at.y - y };
}

function freshName(base: string): string {
  const names = new Set(state.project.pieces.map((p) => p.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** The edges of a piece that lie along its top. */
export function topEdges(pc: Piece): number[] {
  const n = pc.vertices.length;
  const top = Math.min(...pc.vertices.map((v) => v.y));
  const tall = Math.max(...pc.vertices.map((v) => v.y)) - top;
  const near = (v: V) => v.y - top < Math.max(0.5, tall * 0.02);
  const out = pc.vertices.map((_, i) => i).filter((i) => near(pc.vertices[i]) && near(pc.vertices[(i + 1) % n]));
  if (out.length) return out;
  // A round top: the edge whose middle is highest.
  let best = 0;
  for (let i = 1; i < n; i++) if (pc.vertices[i].y + pc.vertices[(i + 1) % n].y < pc.vertices[best].y + pc.vertices[(best + 1) % n].y) best = i;
  return [best];
}

/** Edge numbers in walking order, starting after the ones left out, so a seam runs in one line. */
function edgesFrom(n: number, leave: number[]): number[] {
  const skip = new Set(leave);
  const start = [...Array(n).keys()].find((i) => skip.has((i + n - 1) % n) && !skip.has(i)) ?? 0;
  return [...Array(n).keys()].map((k) => (start + k) % n).filter((i) => !skip.has(i));
}

const used = (id: string, e: number): boolean => state.project.joins.some((j) => [j.a, j.b].some((r: EdgeRef) => r.pieceId === id && r.edges.includes(e)));

// ---------- adding ----------

function commit(select: string, change: (p: Project) => void, message: string): void {
  edit(change);
  state.sel = { kind: "piece", piece: select };
  notify();
  offerUndo(message);
  void bringIntoView(select);
}

/** Sew a part onto a host's face with its top left corner at `at` (as `fitPart` gives it). */
export function addOnFace(id: PartId, hostId: string, fit: Fit): string | null {
  const host = piece(hostId);
  const ch = computedPiece(hostId);
  const face = host && partFace(host);
  if (!host || !ch || !face) return null;
  const info = partInfo(id);
  const pc = rectPiece(clearSpot(state.project, fit.w, fit.h), fit.w, fit.h, freshName(id === "loop" ? "Loop" : info.name));
  pc.materialId = host.materialId;
  pc.stitch = { ...host.stitch, rows: 1 };
  const sewn = id === "loop" ? [1, 3] : [1, 2, 3];
  for (const e of sewn) pc.edges[e].stitched = true;
  if (id !== "loop") pc.edges[0].crease = true;
  const t = state.project.materials.find((m) => m.id === host.materialId)?.thicknessMm ?? 1.5;
  // On a folded piece a pocket goes inside; elsewhere outside, clear of any part it lies over.
  const inside = host.folds.length > 0 && id !== "loop";
  const under = placements().filter((q) => {
    if (q.host.id !== hostId || (q.part.place?.layerMm ?? 0) < 0 !== inside) return false;
    const b = box(computedPiece(q.part.id)!);
    return b.x0 + q.shift.x < fit.x + fit.w && b.x1 + q.shift.x > fit.x && b.y0 + q.shift.y < fit.y + fit.h && b.y1 + q.shift.y > fit.y;
  }).length;
  const base = face === "flat" ? 0 : host.place?.layerMm ?? 0;
  pc.place = { face, layerMm: base + (inside ? -1 : 1) * (t + 0.6) * (under + 1) };
  setShift(pc, { x0: 0, y0: 0, x1: fit.w, y1: fit.h }, host, box(ch), { x: fit.x, y: fit.y });
  commit(pc.id, (p) => {
    p.pieces.push(pc);
    const j: Join = { id: uid("j"), a: { pieceId: pc.id, edges: sewn }, b: { pieceId: hostId, edges: [] } };
    // Before anything that lies over the host (a flap), which has to close on top of it.
    const over = p.joins.findIndex((x) => x.a.pieceId === hostId && x.b.edges.length > 0);
    if (over >= 0) p.joins.splice(over, 0, j);
    else p.joins.push(j);
  }, `${pc.name} sewn onto ${host.name}. ${fit.tight ? `It is too narrow for ${fit.tight}: make ${host.name} wider.` : `Drag its outline on ${host.name} to move it.`}`);
  return pc.id;
}

function addFlap(host: Piece, edge?: number): string | null {
  const ch = computedPiece(host.id);
  const e = edge ?? topEdges(host).find((i) => !used(host.id, i)) ?? -1;
  if (!ch || e < 0) return setStatus(`The top edge of ${host.name} is already sewn.`), null;
  if (host.edges[e].type !== "line") return setStatus("A flap needs a straight edge."), null;
  const b = box(ch);
  const w = ch.edges[e].lengthMm;
  const upright = Math.abs(host.vertices[e].x - host.vertices[(e + 1) % host.vertices.length].x) < 0.1;
  const deep = Math.max(20, Math.round((upright ? b.x1 - b.x0 : b.y1 - b.y0) * 0.55));
  const r = Math.min(12, w / 4, deep / 4);
  // Rounded at the free corners, square where it is sewn.
  const at = clearSpot(state.project, w, deep);
  const round = roundedRectPiece(at, w, deep, r, freshName("Flap"));
  const flap = rectPiece(at, w, deep, round.name);
  flap.vertices = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: deep - r }, { x: w - r, y: deep }, { x: r, y: deep }, { x: 0, y: deep - r }];
  const K = 0.4477152;
  flap.edges = [
    { type: "line", stitched: true },
    { type: "line", stitched: false },
    { type: "cubic", c1: { x: w, y: deep - r * K }, c2: { x: w - r * K, y: deep }, stitched: false },
    { type: "line", stitched: false },
    { type: "cubic", c1: { x: r * K, y: deep }, c2: { x: 0, y: deep - r * K }, stitched: false },
    { type: "line", stitched: false },
  ];
  flap.materialId = host.materialId;
  flap.stitch = { ...host.stitch };
  commit(flap.id, (p) => {
    p.pieces.push(flap);
    p.pieces.find((x) => x.id === host.id)!.edges[e].stitched = true;
    p.joins.push({ id: uid("j"), a: { pieceId: host.id, edges: [e] }, b: { pieceId: flap.id, edges: [0] } });
  }, `Flap sewn to ${host.name}.`);
  return flap.id;
}

function addBack(host: Piece): string | null {
  if (host.folds.length) return setStatus(`${host.name} folds over, so it is its own back.`), null;
  if (faceOf(host) !== "flat") return setStatus(`${host.name} already stands in a bag. Use Duplicate to copy it.`), null;
  const sewn = edgesFrom(host.vertices.length, topEdges(host));
  if (!sewn.length || sewn.some((e) => used(host.id, e))) return setStatus(`The sides of ${host.name} are already sewn.`), null;
  const back = duplicatePiece(host);
  back.name = freshName("Back");
  back.position = spotFor(back);
  back.place = null;
  // The back starts plain: hardware and decoration belong to the front.
  back.hardware = [];
  back.holes = [];
  back.marks = [];
  back.tooling = [];
  mirrorPiece(back, "x");
  for (const e of sewn) back.edges[e].stitched = true;
  commit(back.id, (p) => {
    p.pieces.push(back);
    const h = p.pieces.find((x) => x.id === host.id)!;
    for (const e of sewn) h.edges[e].stitched = true;
    // First, so the front lies on the back before its own parts are laid on it.
    p.joins.unshift({ id: uid("j"), a: { pieceId: back.id, edges: sewn }, b: { pieceId: host.id, edges: sewn } });
  }, `Back sewn to ${host.name}, open at the top.`);
  return back.id;
}

async function addLining(host: Piece): Promise<string | null> {
  if (state.project.laminates?.some((l) => l.a === host.id || l.b === host.id)) return setStatus(`${host.name} is already lined.`), null;
  const lid = uid("p");
  const lining = await api.lining(state.project, host.id, 2, lid);
  lining.name = freshName(`${host.name} lining`);
  lining.position = spotFor(lining);
  if (faceOf(host) !== "flat") {
    const t = state.project.materials.find((m) => m.id === host.materialId)?.thicknessMm ?? 1.5;
    lining.place = { ...host.place!, layerMm: (host.place?.layerMm ?? 0) - t - 0.3 };
  }
  commit(lid, (p) => {
    p.pieces.push(lining);
    (p.laminates ??= []).push({ id: uid("l"), a: host.id, b: lid, glue: "contactCement" });
  }, `Lining glued inside ${host.name}.`);
  return lid;
}

/** Add a part that fits a whole piece (a flap, back or lining). */
export async function addWhole(id: PartId, hostId: string, edge?: number): Promise<string | null> {
  const host = piece(hostId);
  if (!host) return null;
  if (id === "flap") return addFlap(host, edge);
  if (id === "back") return addBack(host);
  return addLining(host);
}

/** Put a part inside or outside the piece it is sewn onto. */
export function flipSide(partId: string): void {
  const p = placementOfPart(partId);
  if (!p) return;
  const base = faceOf(p.host) === "flat" ? 0 : p.host.place?.layerMm ?? 0;
  const l = (p.part.place?.layerMm ?? 0) - base;
  const next = -(l || 1.5);
  edit(() => (p.part.place = { ...p.part.place!, layerMm: base + next }));
  offerUndo(`${p.part.name} is ${next < 0 ? "inside" : "outside"} ${p.host.name}.`);
}

export function isInside(p: Placement): boolean {
  const base = faceOf(p.host) === "flat" ? 0 : p.host.place?.layerMm ?? 0;
  return (p.part.place?.layerMm ?? 0) - base < 0;
}

/** Pick a part to add. Parts that fit a whole piece go straight onto the selected one; the rest
 * (or any part with nothing selected) wait for a click on a piece. */
export function choosePart(id: PartId): void {
  const info = partInfo(id);
  const sel = selectedPieceId();
  if (!state.project.pieces.length) return setStatus("Draw a piece first, then add parts to it.");
  const only = state.project.pieces.length === 1 ? state.project.pieces[0].id : null;
  if (!info.onFace && (sel ?? only)) {
    void addWhole(id, (sel ?? only)!, state.sel.kind === "edge" && id === "flap" ? state.sel.index : undefined).catch((e) => setStatus(String(e)));
    return;
  }
  arming.part = id;
  setStatus(info.onFace ? `Click where the ${info.name.toLowerCase()} goes. Esc stops.` : `Click the piece to add the ${info.name.toLowerCase()} to. Esc stops.`);
}

/** Edges that could be sewn to this one: same length (within 1.5 mm or 1.5%), not sewn yet. */
export function matchingEdges(pieceId: string, edge: number): { piece: string; edge: number; lengthMm: number }[] {
  const len = computedPiece(pieceId)?.edges[edge]?.lengthMm;
  if (!len) return [];
  const out: { piece: string; edge: number; lengthMm: number }[] = [];
  for (const pc of state.project.pieces) {
    computedPiece(pc.id)?.edges.forEach((r, i) => {
      if ((pc.id === pieceId && i === edge) || used(pc.id, i)) return;
      if (Math.abs(r.lengthMm - len) <= Math.max(1.5, len * 0.015)) out.push({ piece: pc.id, edge: i, lengthMm: r.lengthMm });
    });
  }
  return out;
}

/** Sew a piece onto another one's face at a point of the sheet: every side but its top. */
export function sewOnto(partId: string, hostId: string, at: V): boolean {
  const part = piece(partId);
  const host = piece(hostId);
  const cp = part && computedPiece(partId);
  const ch = host && computedPiece(hostId);
  const face = host && partFace(host);
  if (!part || !host || !cp || !ch) return false;
  if (!face || (part.folds.length && host.folds.length)) return setStatus(`${part.name} cannot be sewn onto ${host.name}.`), false;
  const sewn = edgesFrom(part.vertices.length, topEdges(part));
  if (sewn.some((e) => used(partId, e))) return setStatus(`${part.name} is already sewn.`), false;
  const b = box(cp);
  const h = box(ch);
  if (b.x1 - b.x0 > h.x1 - h.x0 || b.y1 - b.y0 > h.y1 - h.y0) return setStatus(`${part.name} is bigger than ${host.name}.`), false;
  const mid = { x: at.x - host.position.x, y: at.y - host.position.y };
  const t = state.project.materials.find((m) => m.id === host.materialId)?.thicknessMm ?? 1.5;
  const base = face === "flat" ? 0 : host.place?.layerMm ?? 0;
  edit((p) => {
    const pc = p.pieces.find((x) => x.id === partId)!;
    for (const e of sewn) pc.edges[e].stitched = true;
    pc.place = { face, layerMm: base + (host.folds.length ? -1 : 1) * (t + 0.6) };
    // Keep it on the piece: centred on the click, no closer to the edge than the stitch margin.
    const m = host.stitch.marginMm;
    const x = clamp(mid.x - (b.x1 - b.x0) / 2, h.x0 + m, h.x1 - m - (b.x1 - b.x0));
    const y = clamp(mid.y - (b.y1 - b.y0) / 2, h.y0 + m, h.y1 - m - (b.y1 - b.y0));
    setShift(pc, b, host, h, { x: x - b.x0, y: y - b.y0 });
    p.joins.push({ id: uid("j"), a: { pieceId: partId, edges: sewn }, b: { pieceId: hostId, edges: [] } });
  });
  state.sel = { kind: "piece", piece: partId };
  offerUndo(`${part.name} sewn onto ${host.name}, open at the top.`);
  return true;
}

/** Sew two edges together, stitching both. Returns the seam's id. */
export function sewEdges(a: { piece: string; edge: number }, b: { piece: string; edge: number }): string {
  const id = uid("j");
  edit((p) => {
    for (const s of [a, b]) p.pieces.find((x) => x.id === s.piece)!.edges[s.edge].stitched = true;
    p.joins.push({ id, a: { pieceId: a.piece, edges: [a.edge] }, b: { pieceId: b.piece, edges: [b.edge] } });
  });
  return id;
}
