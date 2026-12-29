// Builds Hidework's icon set from two MIT-licensed libraries:
//   Phosphor Icons (phosphoricons.com) and Tabler Icons (tabler.io/icons).
// Run `npm run assets` after changing the list below. It writes:
//   ui/src/iconset.ts  the interface icons
//   ui/public/licenses/     both libraries' licences
// Tools no library draws (a pricking iron, a round knife) are drawn in ui/src/icons.ts.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PH = path.join(ROOT, "node_modules/@phosphor-icons/core");
const TB = path.join(ROOT, "node_modules/@tabler/icons");

// name: "library icon material". Library: p Phosphor (two tones), b Phosphor bold (one tone), t Tabler (outline).
// Material fills the second tone: h leather, s steel, a brass, t a faint tint.
const ICONS = {
  // pieces
  rect: "p rectangle h", roundrect: "t square-rounded h", circle: "p circle h", ellipse: "t oval-vertical h", slot: "t capsule-horizontal h",
  polygon: "p pentagon h", strap: "p belt h", bag: "p tote h", template: "p blueprint t",
  // drawing
  pen: "p pen-nib s", freehand: "p pencil-line a", mirrorhalf: "p square-half h", curveedge: "p bezier-curve t", edgelength: "t ruler-measure",
  edgeangle: "p angle t", snapobjects: "p magnet t", guides: "p crosshair t", snap: "p dots-nine t", grid: "p grid-nine t", measure: "p ruler a", units: "t ruler-2",
  // files
  new: "p file-plus t", open: "p folder-open t", resume: "p clock-counter-clockwise t", save: "p floppy-disk t", saveas: "p floppy-disk-back t",
  import: "p download-simple t", export: "p export t", print: "p printer t", paper: "p file t", pdf: "p file-pdf t", svg: "p file-svg t", dxf: "t file-vector",
  stl: "p cube-transparent t", image: "p image t", image3d: "p cube-focus t", bom: "p receipt t",
  // editing
  undo: "p arrow-u-up-left t", redo: "p arrow-u-up-right t", select: "p cursor t", selectall: "p selection-all t", cut: "p scissors s", copy: "p copy t",
  paste: "p clipboard-text t", cancel: "p x-circle t", mirror: "p flip-horizontal h", flip: "p flip-vertical h", rotate: "p arrow-clockwise t",
  duplicate: "p copy-simple h", merge: "p unite h", delete: "p trash t", nudge: "p arrows-out-cardinal t", move: "p arrows-out-cardinal t",
  align: "p align-left t", alignleft: "p align-left t", aligncentre: "p align-center-horizontal t", alignright: "p align-right t",
  aligntop: "p align-top t", alignmiddle: "p align-center-vertical t", alignbottom: "p align-bottom t",
  distribute: "t layout-distribute-vertical", distributey: "t layout-distribute-horizontal", check: "p check-square t", resize: "p bounding-box h",
  // craft
  sew: "p needle s", metal: "p circles-three a", tooling: "p stamp a", mallet: "p gavel h", skiving: "p knife s", wingdivider: "p compass-tool a", laminate: "p stack h",
  "design-floral": "p flower a", "design-checkerboard": "p checkerboard h", "design-diamond": "p diamonds-four a", "design-monogram": "p letter-circle-h a",
  "design-heart": "p heart a", "design-fawn": "t deer",
  // ready-sewn parts
  add: "p selection-plus h", "part-phone": "p device-mobile s", "hw-keyring": "p key a",
  // 3D
  simulate: "p play a", pause: "p pause a", see3d: "p cube t", reset: "p arrow-counter-clockwise t", rebuild: "p arrows-clockwise t", pull: "p hand-grabbing h",
  lift: "p hand-arrow-up h", settle: "p hand-arrow-down h", pin: "p push-pin a", weight: "p barbell s", object: "p package h", drop: "p arrow-fat-line-down a",
  props: "p picnic-table h", mannequin: "p person-arms-spread h", stress: "p thermometer a", fit: "p frame-corners t", home: "p house t", orbit: "t rotate-3d", pan: "p hand t",
  zoomin: "p magnifying-glass-plus t", zoomout: "p magnifying-glass-minus t",
  // panels and settings
  layout3d: "p cube-focus t", layoutboth: "p square-split-horizontal t", layoutpattern: "p blueprint t", panelleft: "t layout-sidebar", panelright: "t layout-sidebar-right",
  paneltop: "t layout-navbar", panelfloat: "p picture-in-picture t", help: "p question t", steps: "p list-checks t", welcome: "p book-open-text t", catalog: "p books t",
  search: "p magnifying-glass t", keyboard: "p keyboard t", command: "p terminal-window t", agent: "p robot t", settings: "p sliders-horizontal t",
  textbigger: "t text-increase", textsmaller: "t text-decrease", textsize: "p text-aa t", fitwindow: "p arrows-out t", theme: "p circle-half t", tools: "p squares-four t",
  // small marks inside buttons, lists and menus
  "c-down": "b caret-down", "c-up": "b caret-up", "c-left": "b caret-left", "c-right": "b caret-right", close: "b x", tick: "b check", minus: "b minus", plus: "b plus",
  dots: "b dots-three", warn: "p warning a", ok: "p check-circle a", bad: "p x-circle a", tip: "p lightbulb a", start: "b skip-back", rename: "p pencil-simple t", maximize: "p arrows-out-simple t",
  // kinds of product
  wallet: "p wallet h", cardholder: "p cardholder h", book: "p notebook h", case: "p briefcase h", smallgoods: "p key a", homegoods: "p armchair h", assorted: "p shapes h",
};

const paths = (file) => [...fs.readFileSync(file, "utf8").matchAll(/<path\b([^>]*)\/>/g)].map((m) => ({ d: /\bd="([^"]+)"/.exec(m[1])[1], faint: /opacity=/.test(m[1]), none: /stroke="none"/.test(m[1]) }));

function icon(name, spec) {
  const [lib, id, mat] = spec.split(" ");
  if (lib === "p") {
    const body = paths(path.join(PH, `assets/duotone/${id}-duotone.svg`)).map((p) => `<path${p.faint ? ` class="f-${mat ?? "t"}"` : ""} d="${p.d}"/>`);
    return `<g class="ph" transform="scale(.09375)">${body.join("")}</g>`;
  }
  if (lib === "b") return `<g class="ph" transform="scale(.09375)">${paths(path.join(PH, `assets/bold/${id}-bold.svg`)).map((p) => `<path d="${p.d}"/>`).join("")}</g>`;
  // Tabler's first path is an empty frame. A material fills the first real path.
  const body = paths(path.join(TB, `icons/outline/${id}.svg`)).filter((p) => !p.none);
  if (!body.length) throw new Error(`${name}: nothing in ${id}`);
  return body.map((p, i) => `<path${i === 0 && mat ? ` class="f-${mat}"` : ""} d="${p.d}"/>`).join("");
}

// ---------- write ----------

const HEAD = "// Written by tools/assets.mjs (npm run assets); do not edit by hand.\n// Phosphor Icons, MIT, © 2023 Phosphor Icons. Tabler Icons, MIT, © 2020-2026 Paweł Kuna.\n// Licences: ui/public/licenses/.\n\n";
const put = (file, text) => { const f = path.join(ROOT, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); console.log(file, (text.length / 1024).toFixed(0) + " KB"); };

const icons = Object.entries(ICONS).map(([n, s]) => `  ${JSON.stringify(n)}: ${JSON.stringify(icon(n, s))},`);
put("ui/src/iconset.ts", `${HEAD}/** Interface icons on a 24 × 24 grid (icons.ts draws them). */\nexport const ICON_SET: Record<string, string> = {\n${icons.join("\n")}\n};\n`);
put("ui/public/licenses/phosphor-icons.txt", fs.readFileSync(path.join(PH, "LICENSE"), "utf8"));
put("ui/public/licenses/tabler-icons.txt", fs.readFileSync(path.join(TB, "LICENSE"), "utf8"));
console.log(`${icons.length} icons`);
