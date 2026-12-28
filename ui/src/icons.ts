// Interface icons. Most come from two MIT-licensed libraries, Phosphor and Tabler (iconset.ts, written
// by tools/assets.mjs). The ones here are leather tools neither library has: a pricking iron, a round
// knife, a rivet setter. They follow Phosphor's look: a 24 × 24 grid with 2 px of air and 1.5 px lines.
//
// Fill says what a thing is made of: leather and wood are tan, blades and tools are steel, the
// working part is brass, and paper and screens are a faint tint of the outline colour. The colours
// come from CSS (`.ico`, `.f-h`, `.f-s`, `.f-a`, `.f-t`, `.f-l`, `.s-a`), so every theme works.
// Long hand tools are drawn upright and turned 45° (handle top right, working end bottom left).

import { ICON_SET } from "./iconset";

const T = "f-t"; // paper, a screen, a body: a faint tint
const H = "f-h"; // leather (hide) and wood
const S = "f-s"; // steel
const A = "f-a"; // brass: the working part
const L = "f-l"; // solid in the outline colour (dots, bars)
const B = "s-a"; // a brass line

const cls = (c: string): string => (c ? ` class="${c}"` : "");
/** A path; with a class it is filled as well as outlined. */
const p = (d: string, c = ""): string => `<path${cls(c)} d="${d}"/>`;
/** A rectangle with rounded corners. */
const r = (x: number, y: number, w: number, h: number, rx = 1, c = ""): string => `<rect${cls(c)} x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const o = (cx: number, cy: number, radius: number, c = ""): string => `<circle${cls(c)} cx="${cx}" cy="${cy}" r="${radius}"/>`;
const dot = (x: number, y: number, radius = 1): string => o(x, y, radius, L);
/** Fine detail. */
const thin = (d: string): string => `<path d="${d}" stroke-width="1.1"/>`;
/** A stitch line, and a dashed guide. */
const st = (d: string): string => `<path class="st" d="${d}" stroke-width="1.2" stroke-dasharray="1.3 2.2"/>`;
const dash = (d: string, c = ""): string => `<path${cls(c)} d="${d}" stroke-dasharray="1.6 2.6"/>`;
/** An upright tool turned 45° clockwise: its top goes to the top right. */
const tilt = (body: string): string => `<g transform="rotate(45 12 12)">${body}</g>`;

const CUBE = "M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z";
const CUBE_LINES = "M4 7.4l8 4.6 8-4.6M12 12v9.2";
/** The outline of a whole hide. */
const HIDE = "M8 3c1.2 1.2 2.4 1.6 4 1.6s2.8-.4 4-1.6c1.2 1 3 1.8 5 2-.8 1.8-2 3-2 5s1.6 4 2.5 6.5c-2 .3-3.8.5-4.8 1.8-.8 1-1.6 2.7-2.7 2.7-.9 0-1.2-1.2-2-1.2s-1.1 1.2-2 1.2c-1.1 0-1.9-1.7-2.7-2.7-1-1.3-2.8-1.5-4.8-1.8C3.4 14 5 12 5 10S3.8 6.8 3 5c2-.2 3.8-1 5-2z";
/** A turned wooden handle with its brass collar (y 0.5 to 13). */
const HANDLE = p("M9.4 3a2.6 2.6 0 015.2 0v5.6L13.4 11h-2.8L9.4 8.6z", H) + r(10.5, 11, 3, 2, 0.4, A);
const WINDOW = r(2.5, 4.5, 19, 15, 2);
const PANEL = r(3, 3, 18, 18, 2, H);
/** A tooling stamp's steel shaft. */
const shaft = (x: number, y: number, h: number): string => r(x, y, 3.6, h, 0.8, S) + thin(`M${x} ${y + 3}h3.6M${x} ${y + 5.2}h3.6`);
const EDGE_NODES = p("M3.5 20C6 12 15 14 20.5 7") + dot(3.5, 20, 1.5) + dot(20.5, 7, 1.5) + r(9.4, 11, 4.2, 4.2, 1, A);

const ICONS: Record<string, string> = {
  ...ICON_SET,
  // ---------- pieces (leather shapes with their stitch line) ----------
  // Strap end: one square end and one rounded end.
  strapend: p("M2.5 7.5h14a4.5 4.5 0 010 9h-14z", H) + st("M2.8 12h13.5"),
  // ---------- drawing tools ----------
  addpoint: EDGE_NODES + p("M6.2 2.8v6.4M3 6h6.4"),
  deletepoint: EDGE_NODES + p("M3 6h6.4"),
  // ---------- files ----------
  laser: r(7.5, 2.5, 9, 5.5, 1.2, S) + p("M10 8h4l-1.2 3h-1.6z", S) + p("M12 11.5v7.5", B) + p("M2.5 20h7M14.5 20h7") + thin("M8.8 17l-1.3-1.2M15.2 17l1.3-1.2"),
  // ---------- edit ----------
  // ---------- modify ----------
  roundcorner: p("M3.5 20.5V13a9.5 9.5 0 019.5-9.5h7.5v17z", H) + dash("M3.5 9V3.5H9", B),
  dart: p("M3 4.5h6l3 9.5 3-9.5h6v15.5H3z", H) + dash("M12 14v6"),
  // ---------- pattern marks ----------
  fold: p("M8.2 4.5h12.3v10H8.2z", H) + p("M8.2 14.5h12.3l-4.7 5.5H3.5z", T) + dash("M8.2 14.5h12.3", B),
  folddir: dash("M2.5 12h19", B) + p("M12 8.5v-6M9.3 5.2L12 2.5l2.7 2.7M12 15.5v6M9.3 18.8l2.7 2.7 2.7-2.7"),
  // ---------- sewing ----------
  // Stitch type: a pricking iron, whose slanted teeth set the stitch.
  prickingiron: r(9.5, 1.8, 5, 5.7, 1.2, H) + r(4, 7.5, 16, 4, 1, S) + p("M5.2 11.5h2.2l-.5 4.2-1.2.8zM9 11.5h2.2l-.5 4.2-1.2.8zM12.8 11.5H15l-.5 4.2-1.2.8zM16.6 11.5h2.2l-.5 4.2-1.2.8z", S) + p("M5 21.8l1.3-1.7M9 21.8l1.3-1.7M13 21.8l1.3-1.7M17 21.8l1.3-1.7", B),
  // A stitching chisel: a striking cap and long flat prongs.
  stitchingchisel: r(9.8, 1.8, 4.4, 5.2, 1, S) + r(4, 7, 16, 4, 1, A) + p("M5 11h2.4v8.5l-1.2 2-1.2-2zM10.8 11h2.4v8.5l-1.2 2-1.2-2zM16.6 11H19v8.5l-1.2 2-1.2-2z", S),
  seams: r(2.5, 4, 7.5, 16, 1.2, H) + r(14, 4, 7.5, 16, 1.2, H) + p("M7.2 8h9.6M7.2 12h9.6M7.2 16h9.6", B),
  edgetoedge: p("M12 5.5H4A1.5 1.5 0 002.5 7v10A1.5 1.5 0 004 18.5h8z", H) + p("M12 5.5h8A1.5 1.5 0 0121.5 7v10a1.5 1.5 0 01-1.5 1.5h-8z", H) + p("M9 9l6 6M15 9l-6 6", B),
  turned: p("M3 5.5h11.5a6.5 6.5 0 010 13H3v-3.8h11.5a2.7 2.7 0 000-5.4H3z", H) + st("M5 16.6h9"),
  // Construction: two layers overlapped and sewn through.
  construction: r(2.5, 13, 13.5, 4, 1, H) + r(8, 9, 13.5, 4, 1, H) + dash("M12 4.5v17", B),
  // Glue: a bottle of cement.
  glue: p("M8.2 10h7.6l1.7 2.6V20a1.6 1.6 0 01-1.6 1.6H8.1A1.6 1.6 0 016.5 20v-7.4z", T) + p("M9.7 10l1.3-6.5h2l1.3 6.5z", A) + p("M6.5 14.5h11M6.5 18.2h11"),
  stitches: r(2.5, 6, 19, 12, 1.6, H) + `<path class="${B}" d="M5.6 13.6l2.8-3.2M10.6 13.6l2.8-3.2M15.6 13.6l2.8-3.2" stroke-width="1.8"/>`,
  // ---------- hardware ----------
  // Set hardware: a buckle on a strap.
  hardware: p("M10 8h9a2.5 2.5 0 012.5 2.5v3A2.5 2.5 0 0119 16h-9z", H) + `<rect class="${B}" x="3" y="4.5" width="10" height="15" rx="3.4" stroke-width="1.8"/>` + p("M3.2 12h11.6") + dot(18.2, 12, 1),
  // A rivet, side on: cap, post and back.
  rivet: p("M3.8 10.5C4.6 6.6 7.9 4.5 12 4.5s7.4 2.1 8.2 6z", A) + p("M10 10.5h4v6h-4z", S) + r(5.5, 16.5, 13, 3.2, 1.2, A),
  // ---------- leather tools ----------
  // Round drive punch over the leather, and the hole it cuts.
  punch: r(9.3, 1.8, 5.4, 8.2, 1.4, H) + p("M9.8 10h4.4l-.7 6.5h-3z", S) + p("M2.5 20h6.8M14.7 20h6.8") + r(10.2, 19, 3.6, 2.4, 0.6, A),
  // Swivel knife: yoke, knurled barrel and angled blade.
  swivelknife: p("M7.5 5.2c.4-2 2.2-3 4.5-3s4.1 1 4.5 3") + r(9.8, 4.6, 4.4, 10.4, 1, S) + thin("M9.8 7.6h4.4M9.8 9.8h4.4M9.8 12h4.4") + p("M10.2 15h3.6v3.2l-3.6 3.6z", A),
  // Surface work: a stamp struck onto the leather.
  stamp: shaft(10.2, 2, 10.5) + p("M10.2 12.5h3.6l2.7 3.5v2.3h-9V16z", A) + p("M3 21.5h18"),
  // Beveler: a stamp with a sloped face, walked beside a cut.
  beveler: shaft(10.2, 2, 11) + p("M8.8 13h6.4v3.4l-6.4 4z", A) + p("M3 21.5h4M12.5 21.5H21"),
  // Letter stamps: a stamp and the letter it struck.
  letterstamp: r(15, 2, 4, 8, 0.8, S) + r(12.8, 10, 8.4, 4.2, 1, A) + p("M2.5 21L7 9.5 11.5 21M4.1 17h5.8M14 21h6"),
  // Hand tools with wooden handles, turned like a pencil.
  awl: tilt(HANDLE + p("M11 13h2l-1 10z", S)),
  creaser: tilt(HANDLE + p("M12 13v4M9.8 23v-3.8a2.2 2.2 0 014.4 0V23")),
  edgebeveler: tilt(HANDLE + p("M12 13v4") + p("M9.6 17h4.8v3.4L12 23l-2.4-2.6z", S)),
  // Round (head) knife: a half-moon blade under a short handle.
  roundknife: r(10.2, 1.8, 3.6, 9.4, 1.5, H) + p("M2.8 12.2c5.6 1.8 12.8 1.8 18.4 0 .5 5.4-3.9 9.4-9.2 9.4s-9.7-4-9.2-9.4z", S),
  // Strap cutter: a wooden beam and handle with a blade.
  strapcutter: r(2, 4.5, 20, 4.5, 1.2, H) + p("M3.8 9h4.7v9.6a2.35 2.35 0 01-4.7 0z", H) + p("M15 9h3.6v6.5L15 18.8z", S) + thin("M11 4.8v1.8M14 4.8v1.8M17 4.8v1.8"),
  // Rivet setter: a cupped rod over a rivet cap in the leather.
  rivetsetter: p("M9.6 2h4.8v10.6c-1.4-1-3.4-1-4.8 0z", S) + p("M7.4 18c.4-2.1 2.3-3.2 4.6-3.2s4.2 1.1 4.6 3.2z", A) + r(2.8, 18, 18.4, 3.6, 1, H),
  // Snap setter: a rod, a snap cap in the leather, and an anvil.
  snapsetter: r(9.6, 2, 4.8, 9.5, 1, S) + r(7.8, 13, 8.4, 2.8, 1.2, A) + r(2.8, 15.8, 18.4, 2.6, 0.8, H) + p("M6.5 18.4h11v3.1h-11z", S),
  // Edge slicker (burnisher): a turned wooden spindle with grooves.
  burnisher: tilt(p("M9 1h6v4.6l-1.6 1.7L15 9v3.4l-1.6 1.7L15 15.8v3L12 23l-3-4.2v-3l1.6-1.7L9 12.4V9l1.6-1.7L9 5.6z", H)),
  // ---------- tooling designs (what the finished leather looks like) ----------
  "design-border": PANEL + `<rect class="${B}" x="6.5" y="6.5" width="11" height="11" rx="1"/>` + thin("M9.5 9.5h5v5h-5z"),
  "design-basketweave": PANEL + p("M12 3v18M3 12h18") + thin("M5.6 6.2h4M5.6 8.8h4M14.7 5.5v4M17.3 5.5v4M6.7 14.5v4M9.3 14.5v4M14.4 15.2h4M14.4 17.8h4"),
  "design-corner": PANEL + p("M6.5 17.5c0-6.5 4.5-11 11-11M6.5 12.5c1.6-3.4 2.6-4.4 6-6", B) + o(7.6, 7.6, 1.6, A),
  // ---------- simulate ----------
  foldangle: r(3, 16.6, 18, 3.6, 1.2, H) + `<g transform="rotate(-52 4.5 16.6)">${r(4.5, 13, 15.5, 3.6, 1.2, H)}</g>` + p("M18.5 13.5a11 11 0 00-3.6-6", B),
  // Leathers: a whole hide (the shape every leatherworker buys).
  fabric: p(HIDE, H),
  // Fabric test: a strip of leather draped over a rod.
  fabrictest: p("M3.2 21.5C3.2 11.5 7 7.8 12 7.8s8.8 3.7 8.8 13.7h-3.6c0-7-2.2-10-5.2-10s-5.2 3-5.2 10z", H) + o(12, 5.4, 2.6, A),
  // How many can I make: pieces laid out on a hide.
  hidelayout: p(HIDE, H) + p("M7.3 8h4v7.5h-4zM13.6 8h3v3.6h-3zM13.6 14h3", B),
  // ---------- view ----------
  // Views: a cube on its turntable.
  views: p("M12 2l6 3.5v7L12 16l-6-3.5v-7z", T) + p("M6 5.5L12 9l6-3.5M12 9v7") + p("M5 15.2c-1.6.7-2.5 1.6-2.5 2.6 0 2.1 4.3 3.7 9.5 3.7s9.5-1.6 9.5-3.7c0-1-.9-1.9-2.5-2.6"),
  viewfront: p(CUBE) + p("M4 7.4l8 4.6v9.2l-8-4.6z", A) + p(CUBE_LINES),
  viewside: p(CUBE) + p("M12 12l8-4.6v9.2l-8 4.6z", A) + p(CUBE_LINES),
  viewtop: p(CUBE) + p("M4 7.4l8-4.6 8 4.6-8 4.6z", A) + p(CUBE_LINES),
  viewback: p(CUBE, T) + dash("M4 16.6l8-4.6 8 4.6M12 12V2.8"),
  panelmerge: p("M15 4.5h4.5a2 2 0 012 2v11a2 2 0 01-2 2H15z", A) + WINDOW + p("M15 12h6.5M5.2 12h6M8.8 9.6l2.4 2.4-2.4 2.4"),
  panelcollapse: WINDOW + p("M6.5 4.5v15M17.5 4.5v15M10.6 9.6L8.8 12l1.8 2.4M13.4 9.6l1.8 2.4-1.8 2.4"),
  // ---------- help and settings ----------
  // ---------- what to make (welcome and template categories) ----------
  // ---------- materials, kept for panels that may ask for them ----------
  gusset: r(3, 4.5, 18, 5, 1.2, H) + r(3, 14.5, 18, 5, 1.2, H) + dash("M6.5 9.5v5M17.5 9.5v5", B),
  lining: r(2.8, 2.8, 18.4, 18.4, 1.8, H) + r(6.5, 6.5, 11, 11, 1, T),
  // ---------- hardware pictures ----------
  "hw-snap": o(12, 12, 9.2, A) + o(12, 12, 6) + o(12, 12, 2.4, S),
  "hw-magnet": o(12, 12, 9.2, S) + o(12, 12, 4.6, A) + p("M12 1.6v2M12 20.4v2"),
  "hw-dring": p("M4 6h16v5.5a8 8 0 01-16 0z", B) + p("M7.2 6V2.5h9.6V6", H),
  // ---------- ready-sewn parts ----------
  "part-pocket": r(2.8, 2.8, 18.4, 18.4, 1.8, T) + p("M6 9.5h12v8.7H6z", H) + st("M7.8 9.8v6.6h8.4V9.8"),
  "part-handle": p("M2.5 16.5C2.5 9 6.5 5 12 5s9.5 4 9.5 11.5h-4.3c0-5-1.8-7.3-5.2-7.3s-5.2 2.3-5.2 7.3z", H) + dot(4.7, 14.6, 0.9) + dot(19.3, 14.6, 0.9) + p("M2.5 20.5h19"),
  "part-flap": p("M3 9.5h18v10a1.7 1.7 0 01-1.7 1.7H4.7A1.7 1.7 0 013 19.5z", H) + p("M3 3h18v7.5a4 4 0 01-4 4H7a4 4 0 01-4-4z", H) + st("M5 5.2h14") + o(12, 11.4, 1.4, A),
  "part-back": r(7.5, 2.8, 13.7, 14.5, 1.6, T) + r(2.8, 6.7, 13.7, 14.5, 1.6, H) + st("M5 7.2v11.7h9.3V7.2"),
  "side-in": p("M4 3.5v15a2 2 0 002 2h12a2 2 0 002-2v-15", H) + p("M12 2.8v11M8.4 10.4l3.6 3.6 3.6-3.6", B),
  "side-out": p("M4 9v9.5a2 2 0 002 2h12a2 2 0 002-2V9", H) + p("M12 14.5v-11M8.4 7L12 3.4 15.6 7", B),
  // A corner of a hide with a lifted, darker layer.
  leather: p(HIDE, H) + st("M9.2 8.4c1.8.5 3.8.5 5.6 0"),
};

/** Hardware metal swatches: a rivet drawn in its metal's colour. */
export const METAL_COLORS: Record<string, string> = {
  brass: "#b8923e",
  nickel: "#b9bcc1",
  gunmetal: "#5a5d63",
  copper: "#a8603a",
  black: "#26262a",
};
for (const [k, c] of Object.entries(METAL_COLORS)) {
  const fill = `style="fill:${c};fill-opacity:1"`;
  ICONS[`metal-${k}`] = `<path ${fill} d="M3.8 10.5C4.6 6.6 7.9 4.5 12 4.5s7.4 2.1 8.2 6z"/><path d="M10 10.5v6h4v-6"/><rect ${fill} x="5.5" y="16.5" width="13" height="3.2" rx="1.2"/>`;
}

/** Interface icons: files, views, panels, settings. They are not things made of leather or metal,
 * so they are drawn in one colour. */
const MONO = ["addpoint", "deletepoint", "panelmerge", "panelcollapse"];
for (const n of MONO) ICONS[n] = ICONS[n].replace(/class="f-[has]"/g, `class="${T}"`).replace(/ class="s-a"/g, "");

/** Older names that still draw: kept so a panel asking for one does not show the crossed square. */
const ALIASES: Record<string, string> = { thread: "sew", needle: "sew", stitchtype: "prickingiron", edge: "burnisher", hide: "hidelayout", oval: "ellipse", magnet: "snapobjects" };

const drawing = (name: string): string | undefined => ICONS[name] ?? ICONS[ALIASES[name] ?? ""];

export function hasIcon(name: string): boolean {
  return drawing(name) !== undefined;
}

/** Every icon name, for the contact sheet (aliases left out). */
export function iconNames(): string[] {
  return Object.keys(ICONS);
}

/** Carets, crosses and ticks take the colour of the text they sit in. */
const MARK = /^(c-\w+|close|tick|minus|plus|dots|start)$/;

/** An inline SVG icon. Unknown names draw a crossed square so a typo shows up on screen. */
export function icon(name: string, size = 24): SVGSVGElement {
  const wrap = document.createElement("span");
  wrap.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="ico${size <= 18 ? " sm" : ""}${MARK.test(name) ? " mark" : ""}" aria-hidden="true">${drawing(name) ?? '<rect x="4" y="4" width="16" height="16"/><path d="M4 4l16 16"/>'}</svg>`;
  return wrap.firstChild as SVGSVGElement;
}
