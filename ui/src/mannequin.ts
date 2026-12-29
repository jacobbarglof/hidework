// The Mannequin panel in the 3D window: whose measurements it has, how it wears a bag and how long
// the strap must be for that, which part of it a piece goes on, and pieces cut to fit it.

import { button, choose, h } from "./dom";
import { icon } from "./icons";
import { invoke } from "@tauri-apps/api/core";
import { ensureVisible, setLayout } from "./layout";
import { lenBox } from "./lenbox";
import { computedPiece, edit, notify, piece, selectedPieceId, setStatus, state, uid, whenComputed } from "./store";
import type { Body, BodyPart, Carry, Piece } from "./types";
import { fmtLen } from "./units";
import { frameView, rebuild, setRunning, sim3d } from "./view3d";

export const PARTS: [BodyPart, string][] = [
  ["head", "Head"], ["neck", "Neck"], ["chest", "Chest"], ["back", "Back"], ["waist", "Waist"], ["hips", "Hips"],
  ["leftShoulder", "Left shoulder"], ["rightShoulder", "Right shoulder"], ["leftUpperArm", "Left upper arm"], ["rightUpperArm", "Right upper arm"],
  ["leftForearm", "Left forearm"], ["rightForearm", "Right forearm"], ["leftThigh", "Left thigh"], ["rightThigh", "Right thigh"],
  ["leftShin", "Left shin"], ["rightShin", "Right shin"],
];

/** How long a new piece for each part starts out (mm). */
const LONG: Record<BodyPart, number> = {
  head: 40, neck: 40, chest: 420, back: 420, waist: 45, hips: 45, leftShoulder: 120, rightShoulder: 120, leftUpperArm: 90, rightUpperArm: 90,
  leftForearm: 180, rightForearm: 180, leftThigh: 220, rightThigh: 220, leftShin: 280, rightShin: 280,
};

const MEASURES: [keyof Body & string, string][] = [
  ["heightMm", "Height"], ["chestMm", "Chest"], ["waistMm", "Waist"], ["hipsMm", "Hips"], ["neckMm", "Neck"], ["shoulderMm", "Shoulder width"],
  ["upperArmMm", "Upper arm"], ["forearmMm", "Forearm"], ["wristMm", "Wrist"], ["thighMm", "Thigh"], ["calfMm", "Calf"],
];

const CARRY: [Carry, string][] = [["beside", "Beside it"], ["shoulder", "On the shoulder"], ["across", "Across the body"]];

interface Size { id: string; name: string; body: Body }
interface StrapLength { carry: Carry; level: string; lengthMm: number }

let sizes: Size[] = [];
let open = false;
let more = false;
const make = { part: "leftForearm" as BodyPart, heightMm: LONG.leftForearm, gapMm: 25 };
let straps: { key: string; list: StrapLength[] } = { key: "", list: [] };

export async function bodySizes(): Promise<Size[]> {
  if (!sizes.length) sizes = await invoke<Size[]>("body_sizes");
  return sizes;
}

const strapPiece = (): Piece | undefined => state.project.pieces.find((p) => p.place?.face === "strapSides");
const isBag = (): boolean => !!state.project.form && state.project.pieces.some((p) => p.place && p.place.face !== "flat" && p.place.face !== "body");

/** Show a change to the mannequin or what it wears: built fresh, not carried over from before. */
async function show(): Promise<void> {
  ensureVisible("3d");
  await whenComputed();
  while (sim3d.building) await new Promise((r) => setTimeout(r, 30));
  await rebuild();
  if (!sim3d.error) {
    frameView();
    if (sim3d.info?.body && (sim3d.status?.worn?.length ?? 0) > 0) setRunning(true);
  }
  notify();
}

export async function setBody(change: Partial<Body> & { size?: string }): Promise<void> {
  const all = await bodySizes();
  const from = change.size !== undefined && all.find((s) => s.id === change.size)?.body;
  if (change.size && !from && change.size !== "custom") throw new Error(`No size ${change.size}`);
  const now = state.project.body ?? all.find((s) => s.id === "men-m")!.body;
  const next = { ...now, ...(from ? { ...from, carry: now.carry } : {}), ...change };
  if (!from && MEASURES.some(([k]) => change[k] !== undefined && change[k] !== now[k])) next.size = "custom";
  edit((p) => { p.body = next; });
  await show();
}

export async function removeBody(): Promise<void> {
  edit((p) => {
    delete p.body;
    for (const pc of p.pieces) if (pc.place?.face === "body") pc.place = null;
  });
  await show();
}

/** Put a piece on a part, or take it off (null). */
export async function wear(id: string, part: BodyPart | null): Promise<void> {
  const all = await bodySizes();
  const pc = piece(id);
  if (!pc) throw new Error("Select a piece first.");
  edit((p) => {
    p.body ??= { ...all.find((s) => s.id === "men-m")!.body };
    pc.place = part ? { face: "body", part } : null;
  });
  await show();
}

export async function makeFitted(part: BodyPart, heightMm: number, gapMm: number, material = state.project.materials[0]?.id): Promise<string> {
  if (!material) throw new Error("Add a leather first.");
  const all = await bodySizes();
  const id = uid("p");
  const pc = await invoke<Piece>("make_fitted", { project: state.project, part, height: heightMm, gap: gapMm, material, id });
  let x = 0;
  for (const p of state.project.pieces) {
    const b = computedPiece(p.id)?.bounds;
    if (b) x = Math.max(x, (p.position?.x ?? 0) + b.max.x + 20);
  }
  pc.position = { x, y: 0 };
  edit((p) => {
    p.body ??= { ...all.find((s) => s.id === "men-m")!.body };
    p.pieces.push(pc);
    state.sel = { kind: "piece", piece: id };
  });
  await show();
  return id;
}

export async function strapLengths(): Promise<StrapLength[]> {
  return invoke<StrapLength[]>("strap_lengths", { project: state.project });
}

export async function setStrap(lengthMm: number, carry: Carry): Promise<void> {
  const s = strapPiece();
  if (!s) throw new Error("This has no shoulder strap.");
  const all = await bodySizes();
  const next = await invoke<Piece>("set_strap_length", { piece: s, length: lengthMm });
  edit((p) => {
    p.pieces[p.pieces.findIndex((q) => q.id === s.id)] = next;
    p.body = { ...(p.body ?? all.find((z) => z.id === "men-m")!.body), carry };
  });
  await show();
}

/** Strap lengths need no fractions of a millimetre. */
const short = (mm: number): string => (state.project.units === "mm" ? `${Math.round(mm)}` : fmtLen(mm, state.project.units));

const run = (f: () => Promise<unknown>) => () => void f().catch((e) => setStatus(e instanceof Error ? e.message : String(e)));

function strapTable(): Node | null {
  if (!isBag()) return null;
  const key = JSON.stringify([state.project.body, state.project.form, strapPiece(), state.project.materials]);
  if (straps.key !== key) {
    straps = { key, list: straps.list };
    void strapLengths().then((list) => { if (straps.key === key) { straps.list = list; notify(); } }).catch(() => {});
  }
  if (!straps.list.length) return null;
  const has = !!strapPiece();
  const row = (carry: Carry, name: string) =>
    h("tr", {}, h("th", {}, name), ...straps.list.filter((l) => l.carry === carry).map((l) =>
      h("td", {}, has ? button(short(l.lengthMm), run(() => setStrap(l.lengthMm, carry)), "tiny") : short(l.lengthMm))));
  return h("div", { class: "mq-block" },
    h("div", { class: "mq-title" }, `${has ? "Strap length" : "Strap length needed"}${state.project.units === "mm" ? ", mm" : ""}`),
    h("table", { class: "mq-straps" }, h("tr", {}, h("th", {}), h("th", {}, "Waist"), h("th", {}, "Hip"), h("th", {}, "Thigh")), row("shoulder", "Shoulder"), row("across", "Across")));
}

const line = (label: string, control: Node): Node => h("label", { class: "mq-row" }, h("span", {}, label), control);

function body(): Node[] {
  const b = state.project.body;
  const out: Node[] = [];
  const names = sizes.map((s) => [s.id, s.name] as [string, string]);
  if (!b) {
    out.push(line("Size", choose("mq-add", [["", "Choose…"], ...names], "", (v) => { if (v) run(() => setBody({ size: v }))(); })));
    return out;
  }
  if (!names.some(([id]) => id === b.size)) names.push([b.size, "Own measurements"]);
  out.push(line("Size", choose("mq-size", names, b.size, (v) => run(() => setBody({ size: v }))())));
  const list = h("details", { class: "mq-more", open: more, ontoggle: (e: Event) => { more = (e.target as HTMLDetailsElement).open; } }, h("summary", {}, `Measurements, ${state.project.units}`),
    ...MEASURES.map(([k, name]) => line(name, lenBox(`mq-${k}`, b[k] as number, (v) => run(() => setBody({ [k]: v }))(), 50))));
  out.push(list);
  if (strapPiece()) out.push(line("Wear the bag", choose("mq-carry", CARRY, b.carry ?? "beside", (v) => run(() => setBody({ carry: v }))())));
  const table = strapTable();
  if (table) out.push(table);
  const id = selectedPieceId();
  const pc = id ? piece(id) : undefined;
  if (pc) {
    const on = pc.place?.face === "body" ? pc.place.part ?? "chest" : "";
    out.push(line(`Put ${pc.name} on`, choose("mq-on", [["", "Nothing"], ...PARTS] as [string, string][], on, (v) => run(() => wear(pc.id, (v || null) as BodyPart | null))())));
  }
  out.push(
    h("div", { class: "mq-block" },
      h("div", { class: "mq-title" }, "New piece to fit"),
      line("For", choose("mq-part", PARTS, make.part, (v) => { make.part = v; make.heightMm = LONG[v]; notify(); })),
      line("Length", lenBox("mq-long", make.heightMm, (v) => { make.heightMm = v; }, 20)),
      line("Opening", lenBox("mq-gap", make.gapMm, (v) => { make.gapMm = v; })),
      h("div", { class: "btn-row" }, button("Make", run(() => makeFitted(make.part, make.heightMm, make.gapMm)), "primary"))),
  );
  for (const w of sim3d.status?.worn ?? []) out.push(h("p", { class: `mq-fit ${w.verdict}` }, w.message));
  out.push(h("div", { class: "btn-row" }, button("Remove mannequin", run(removeBody), "quiet")));
  return out;
}

export function toggleMannequin(on = !open): void {
  open = on;
  if (on) {
    ensureVisible("3d");
    // Beside the pattern there is no room for both the panel and the figure.
    if ((document.querySelector(".w3d")?.clientWidth ?? 900) < 640) setLayout("3d", true);
    void bodySizes().then(() => (state.project.body ? notify() : setBody({ size: "women-m" }))).catch((e) => setStatus(String(e)));
  }
  notify();
}

export const mannequinOpen = (): boolean => open;

let panel: HTMLElement | null = null;

/** Draw the panel (called on every change). */
export function renderMannequin(): void {
  if (!open) {
    panel?.remove();
    panel = null;
    return;
  }
  const typed = panel?.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement ? document.activeElement : null;
  // A box being typed in is left alone until it is committed.
  if (typed && typed.value !== typed.defaultValue && typed.dataset.key) return;
  if (!panel) {
    panel = h("div", { class: "tooldlg mannequin", role: "dialog", "aria-label": "Mannequin" });
    panel.addEventListener("mousedown", (e) => e.stopPropagation());
    panel.addEventListener("keydown", (e) => e.stopPropagation());
    document.querySelector(".w3d")?.append(panel);
  }
  const close = h("button", { type: "button", class: "td-x", title: "Close" }, icon("close", 14));
  close.addEventListener("click", () => toggleMannequin(false));
  const focus = (document.activeElement as HTMLElement | null)?.dataset?.key;
  const top = panel.querySelector(".mq-body")?.scrollTop ?? 0;
  const inner = h("div", { class: "mq-body" }, ...body());
  panel.replaceChildren(h("div", { class: "td-head" }, icon("mannequin", 16), h("strong", {}, "Mannequin"), h("span", { class: "spacer" }), close), inner);
  inner.scrollTop = top;
  if (focus) panel.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus();
}
