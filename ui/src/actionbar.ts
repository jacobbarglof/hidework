// The action bar: a few labelled buttons beside whatever is selected in the pattern window, so the
// next step is where the eye already is. A piece offers parts, leather and folds; an edge, sewing
// and shaping; a corner, rounding. Everything here is also in the menus and the properties panel.

import { h } from "./dom";
import { bringIntoView } from "./canvas";
import { offerUndo } from "./commandline";
import { runId } from "./commands";
import { duplicateSelected, deletePieces } from "./editing";
import { icon } from "./icons";
import { closeMenu, openMenu, type MenuItem } from "./menus";
import { toggleCurve } from "./ops";
import { makeGusset } from "./panels";
import { choosePart, flipSide, isInside, PARTS, placementOfPart, addWhole, arming } from "./parts";
import { prefs } from "./prefs";
import { addDartAt, roundCornerAt } from "./shapeops";
import { computedPiece, edit, isMulti, piece, selectedPieceIds, setStatus, state, version, whenComputed, withBatch } from "./store";
import { colorFor, finishFor, leatherCss } from "./textures";
import type { EdgeFinish, V } from "./types";

interface Host {
  el: HTMLCanvasElement;
  toScreen(p: V): V;
}

let host: Host;
let bar: HTMLElement;
let busy: () => boolean = () => false;
let sig = "";

export function init(hst: Host, dragging: () => boolean): void {
  host = hst;
  busy = dragging;
  bar = h("div", { class: "actionbar hidden", role: "toolbar", "aria-label": "Actions for the selection" });
  bar.addEventListener("mousedown", (e) => { e.stopPropagation(); e.preventDefault(); });
  hst.el.parentElement!.append(bar);
}

/** The parts menu, shared with the toolbar's Add button. */
export function partsMenu(): MenuItem[] {
  return [
    ...PARTS.filter((p) => p.onFace).map((p) => ({ label: p.name, icon: p.icon, help: p.help, run: () => choosePart(p.id) })),
    "-" as const,
    ...PARTS.filter((p) => !p.onFace).map((p) => ({ label: p.name, icon: p.icon, help: p.help, run: () => choosePart(p.id) })),
    "-" as const,
    { label: "Strap or belt", icon: "strap", help: "A separate strap with a tip, holes and buckle end.", run: () => runId("strap") },
  ];
}

function act(name: string, label: string, title: string, run: (b: HTMLElement) => void, cls = ""): HTMLButtonElement {
  const b = h("button", { type: "button", class: `ab-btn ${cls}`, title, "aria-label": label || title }, icon(name, 20), label ? h("span", {}, label) : null);
  b.addEventListener("click", () => run(b));
  return b;
}
const menu = (name: string, label: string, title: string, items: () => MenuItem[], cls = ""): HTMLButtonElement => {
  const b = act(name, label, title, (el) => openMenu(el, items()), cls);
  b.setAttribute("aria-haspopup", "menu");
  b.append(h("span", { class: "caret" }, icon("c-down", 12)));
  return b;
};
const gap = () => h("span", { class: "ab-gap", "aria-hidden": "true" });
const remove = () => act("delete", "Delete", "Delete (Del)", () => runId("delete"), "ab-del");

function leatherItems(id: string): MenuItem[] {
  return state.project.materials.map((m) => ({
    label: m.name,
    help: `${m.thicknessMm.toFixed(1)} mm thick.`,
    swatch: leatherCss(m.color ?? colorFor(m.kind, m.name), finishFor(m.kind, m.name)),
    checked: () => piece(id)?.materialId === m.id,
    run: () => {
      edit(() => (piece(id)!.materialId = m.id));
      offerUndo(`${piece(id)!.name}: ${m.name}.`);
    },
  }));
}

function foldItems(): MenuItem[] {
  const go = (o: "horizontal" | "vertical") => () => {
    state.foldOrientation = o;
    runId("fold");
    state.foldOrientation = o;
    setStatus("Click where it folds. Esc stops.");
  };
  return [
    { label: "Fold across", icon: "fold", help: "A fold line from side to side.", run: go("horizontal") },
    { label: "Fold down", icon: "folddir", help: "A fold line from top to bottom.", run: go("vertical") },
  ];
}

function finishItems(id: string, i: number): MenuItem[] {
  const names: [EdgeFinish, string][] = [["raw", "Raw"], ["burnished", "Burnished"], ["painted", "Painted"], ["turned", "Turned over"], ["bound", "Bound"]];
  return names.map(([f, label]) => ({
    label,
    checked: () => (piece(id)?.edges[i]?.finish ?? "raw") === f,
    run: () => edit(() => { const e = piece(id)!.edges[i]; e.finish = f; if (f === "turned" && !e.turnMm) e.turnMm = 10; }),
  }));
}

/** Stitch an edge and sew a 40 mm strip along it, as one undo step. */
async function addSideStrip(id: string, i: number): Promise<void> {
  if (state.project.joins.some((j) => [j.a, j.b].some((r) => r.pieceId === id && r.edges.includes(i)))) return setStatus("This edge is already sewn.");
  let g = "";
  await withBatch(async () => {
    if (!piece(id)!.edges[i].stitched) edit(() => (piece(id)!.edges[i].stitched = true));
    await whenComputed();
    g = await makeGusset(id, [i], 40);
  });
  state.sel = { kind: "piece", piece: g };
  offerUndo("Side strip sewn on.");
  void bringIntoView(g);
}

function build(): Node[] {
  const s = state.sel;
  if (isMulti()) {
    const ids = selectedPieceIds();
    return [act("merge", "Merge", "Make them one piece", () => runId("merge")), act("duplicate", "Duplicate", "Copy them", () => duplicateSelected()), gap(), act("delete", "Delete", "Delete these pieces (Del)", () => deletePieces(ids), "ab-del")];
  }
  if (s.kind === "piece") {
    const id = s.piece;
    const on = placementOfPart(id);
    const inside = on && isInside(on);
    return [
      menu("add", "Add", "Add a pocket, flap, back or lining", partsMenu, "ab-main"),
      menu("leather", "Leather", "Change the leather", () => leatherItems(id)),
      on ? null : menu("fold", "Fold", "Add a fold line", foldItems),
      on ? act(inside ? "side-out" : "side-in", inside ? "Put outside" : "Put inside", `Sew it ${inside ? "outside" : "inside"} ${on.host.name}`, () => flipSide(id)) : null,
      gap(),
      act("duplicate", "", "Duplicate this piece (Ctrl+D)", () => duplicateSelected()),
      act("delete", "", "Delete this piece (Del)", () => runId("delete"), "ab-del"),
    ].filter((n): n is HTMLButtonElement => !!n);
  }
  if (s.kind === "edge") {
    const pc = piece(s.piece)!;
    const e = pc.edges[s.index];
    const { piece: id, index: i } = s;
    return [
      act("sew", "Sew", "Click the edge it sews to", () => {
        runId("sew");
        state.joinPending = { piece: id, edge: i };
        setStatus("Click the edge it sews to, or the middle of a piece to sew it on top.");
      }, "ab-main"),
      act("prickingiron", e.stitched ? "Unstitch" : "Stitch", e.stitched ? "Take the stitch line off this edge" : "Add a line of stitch holes", () => edit(() => (pc.edges[i].stitched = !e.stitched))),
      e.type === "line" ? act("part-flap", "Flap", "Sew a flap to this edge", () => void addWhole("flap", id, i)) : null,
      act("gusset", "Strip", "Sew a 40 mm strip (gusset) along this edge", () => void addSideStrip(id, i)),
      menu("curveedge", "Shape", "Curve this edge, take out a dart or change its finish", () => [
        { label: e.type === "line" ? "Curve this edge" : "Make it straight", icon: "curveedge", run: () => edit(() => toggleCurve(pc, i)) },
        ...(e.type === "line" ? [{ label: "Dart", icon: "dart", help: "Take out a wedge to give the leather shape.", run: () => void addDartAt(id, i) }] : []),
        "-",
        { heading: "Edge finish" },
        ...finishItems(id, i),
      ]),
    ].filter((n): n is HTMLButtonElement => !!n);
  }
  if (s.kind === "vertex") {
    const { piece: id, index: i } = s;
    const r = (mm: number, label: string) => act("roundcorner", label, `Round this corner to ${mm} mm`, () => void roundCornerAt(id, i, mm));
    return [r(5, "5 mm"), r(10, "10 mm"), r(20, "20 mm"), gap(), act("deletepoint", "Remove", "Remove this corner (Del)", () => runId("delete"), "ab-del")];
  }
  if (s.kind === "fold") {
    const pc = piece(s.piece)!;
    const f = pc.folds.find((x) => x.id === s.id);
    if (!f) return [];
    return [
      act("folddir", f.orientation === "horizontal" ? "Fold down instead" : "Fold across instead", "Turn the fold line a quarter turn", () => edit(() => {
        const across = f.orientation === "horizontal";
        const v = pc.vertices.map((p) => (across ? p.x : p.y));
        f.orientation = across ? "vertical" : "horizontal";
        f.position = (Math.min(...v) + Math.max(...v)) / 2;
      })),
      act("aligncentre", "Centre", "Put the fold in the middle", () => edit(() => {
        const v = pc.vertices.map((p) => (f.orientation === "horizontal" ? p.y : p.x));
        f.position = (Math.min(...v) + Math.max(...v)) / 2;
      })),
      gap(),
      remove(),
    ];
  }
  if (s.kind === "hardware") {
    const pc = piece(s.piece)!;
    const x = pc.hardware?.find((q) => q.id === s.id);
    if (!x) return [];
    return [act("rotate", "Turn", "Turn it a quarter turn", () => edit(() => (x.angleDeg = ((x.angleDeg ?? 0) + 90) % 360))), gap(), remove()];
  }
  if (s.kind === "hole" || s.kind === "mark" || s.kind === "tooling") return [remove()];
  return [];
}

/** Where the selection is on screen: its box, in canvas pixels. */
function target(): { x0: number; y0: number; x1: number; y1: number } | null {
  const s = state.sel;
  const pts: V[] = [];
  if (s.kind === "none" || s.kind === "join" || s.kind === "material") return null;
  for (const id of selectedPieceIds()) {
    const pc = piece(id);
    const cp = computedPiece(id);
    if (!pc || !cp) continue;
    for (const p of [cp.bounds.min, cp.bounds.max]) pts.push(host.toScreen({ x: p.x + pc.position.x, y: p.y + pc.position.y }));
  }
  if (!pts.length) return null;
  const { width: w, height: hgt } = host.el.getBoundingClientRect();
  if (pts.every((p) => p.x < 0) || pts.every((p) => p.x > w) || pts.every((p) => p.y < 0) || pts.every((p) => p.y > hgt)) return null;
  return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
}

/** What the bar should not cover: the pieces not selected, and the Length box of a selected edge. */
function obstacles(): { x0: number; y0: number; x1: number; y1: number }[] {
  const picked = new Set(selectedPieceIds());
  const out = state.project.pieces.filter((pc) => !picked.has(pc.id)).flatMap((pc) => {
    const cp = computedPiece(pc.id);
    if (!cp) return [];
    const a = host.toScreen({ x: cp.bounds.min.x + pc.position.x, y: cp.bounds.min.y + pc.position.y });
    const b = host.toScreen({ x: cp.bounds.max.x + pc.position.x, y: cp.bounds.max.y + pc.position.y });
    return [{ x0: a.x, y0: a.y, x1: b.x, y1: b.y }];
  });
  const eb = bar.parentElement!.querySelector<HTMLElement>(".edge-box:not(.hidden)");
  if (eb) {
    const r = host.el.getBoundingClientRect();
    const q = eb.getBoundingClientRect();
    // Weighs more than a piece: it holds what is being typed.
    for (let k = 0; k < 4; k++) out.push({ x0: q.left - r.left, y0: q.top - r.top, x1: q.right - r.left, y1: q.bottom - r.top });
  }
  return out;
}

/** Keep the bar with the selection (called every time the canvas is drawn). */
export function place(): void {
  if (!bar) return;
  const at = state.tool === "select" && !busy() && !arming.part ? target() : null;
  if (!at) {
    if (!bar.classList.contains("hidden")) closeMenu();
    bar.classList.add("hidden");
    sig = "";
    return;
  }
  const next = `${JSON.stringify(state.sel)}|${isMulti()}|${version}|${prefs.scale}`;
  if (next !== sig) {
    sig = next;
    bar.replaceChildren(...build());
  }
  if (!bar.childElementCount) return bar.classList.add("hidden");
  bar.classList.remove("hidden");
  const z = prefs.scale;
  bar.style.setProperty("zoom", String(z));
  const r = host.el.getBoundingClientRect();
  const ruler = 20 * z + 6;
  bar.style.maxWidth = `${(r.width - ruler - 8) / z}px`;
  const w = bar.offsetWidth * z;
  const hh = bar.offsetHeight * z;
  const x = Math.max(ruler, Math.min(r.width - w - 8, (at.x0 + at.x1) / 2 - w / 2));
  // Above the piece and its length labels, or below them: wherever it hides less of the other
  // pieces and of the edge's Length box.
  const top = at.y0 - hh - 34 * z;
  const under = at.y1 + 34 * z;
  const floor = r.height - 62 * z - hh;
  const others = obstacles();
  const hides = (y: number) => others.reduce((a, o) => a + Math.max(0, Math.min(x + w, o.x1) - Math.max(x, o.x0)) * Math.max(0, Math.min(y + hh, o.y1) - Math.max(y, o.y0)), 0);
  const spots = [top, under].filter((v) => v >= ruler && v <= floor);
  const y = spots.length ? spots.reduce((a, b) => (hides(b) < hides(a) - 1 ? b : a)) : ruler;
  bar.style.left = `${x / z}px`;
  bar.style.top = `${y / z}px`;
}
