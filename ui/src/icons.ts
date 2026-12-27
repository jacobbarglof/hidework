// Command icons: pictures of the real things a leatherworker uses (swivel knife, pricking iron,
// round punch, mallet, edge slicker) and of familiar objects for everything else (printer, scissors,
// clipboard, magnifier, cube). One hand draws them all: a 24 × 24 grid with 2 px of air, 1.5 px
// lines with round ends and corners, 1.1 px for detail, and no more detail than reads at 18 px.
//
// Fill says what a thing is made of: leather and wood are tan, blades and tools are steel, the
// working part is brass, and paper and screens are a faint tint of the outline colour. The colours
// come from CSS (`.ico`, `.f-h`, `.f-s`, `.f-a`, `.f-t`, `.f-l`, `.s-a`), so every theme works.
// Long hand tools are drawn upright and turned 45° (handle top right, working end bottom left).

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
const st = (d: string): string => `<path d="${d}" stroke-width="1.2" stroke-dasharray="1.3 2.2"/>`;
const dash = (d: string, c = ""): string => `<path${cls(c)} d="${d}" stroke-dasharray="1.6 2.6"/>`;
/** An upright tool turned 45° clockwise: its top goes to the top right. */
const tilt = (body: string): string => `<g transform="rotate(45 12 12)">${body}</g>`;

const CUBE = "M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z";
const CUBE_LINES = "M4 7.4l8 4.6 8-4.6M12 12v9.2";
const SMALL_CUBE = "M12 7.5l4 2.3v4.6l-4 2.3-4-2.3V9.8z";
const SMALL_LINES = "M8 9.8l4 2.3 4-2.3M12 12.1v4.6";
const PAGE = p("M6.5 2.5H14l5 5V20a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 20V4a1.5 1.5 0 011.5-1.5z", T) + p("M14 2.5v5h5");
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
  // ---------- pieces (leather shapes with their stitch line) ----------
  rect: r(2.5, 5, 19, 14, 1, H) + st("M5.5 8h13v8h-13z"),
  roundrect: r(2.5, 5, 19, 14, 5, H) + st("M8.2 8h7.6a2.7 2.7 0 012.7 2.7v2.6a2.7 2.7 0 01-2.7 2.7H8.2a2.7 2.7 0 01-2.7-2.7v-2.6A2.7 2.7 0 018.2 8z"),
  circle: o(12, 12, 9.5, H) + st("M12 5.5a6.5 6.5 0 010 13 6.5 6.5 0 010-13z"),
  ellipse: `<ellipse class="${H}" cx="12" cy="12" rx="10" ry="6.8"/>` + st("M12 8.2c3.9 0 7 1.7 7 3.8s-3.1 3.8-7 3.8-7-1.7-7-3.8 3.1-3.8 7-3.8z"),
  // Slot: a long piece with both ends fully round (a keeper or belt loop).
  slot: r(2, 7.5, 20, 9, 4.5, H) + st("M6.5 12h11"),
  // Strap end: one square end and one rounded end.
  strapend: p("M2.5 7.5h14a4.5 4.5 0 010 9h-14z", H) + st("M2.8 12h13.5"),
  polygon: p("M12 2.6l9.4 6.9-3.6 11H6.2l-3.6-11z", H) + st("M12 6.4l5.8 4.3-2.2 6.8H8.4l-2.2-6.8z"),
  // A belt: buckle, holes and a pointed end.
  strap: p("M9 9h8.7l3.8 3-3.8 3H9z", H) + `<rect class="${B}" x="2.8" y="6.8" width="7.2" height="10.4" rx="2.2"/>` + p("M3 12h8.5") + dot(14.2, 12, 0.9) + dot(17.3, 12, 0.9),
  bag: p("M4.2 9.3h15.6l-1 9.9a1.8 1.8 0 01-1.8 1.6H7a1.8 1.8 0 01-1.8-1.6z", H) + p("M8.3 12.2V7a3.7 3.7 0 017.4 0v5.2") + st("M6 17.4h12"),
  // New project: a pattern sheet with a leather piece on it.
  template: PAGE + r(8, 11, 8, 7, 1.2, H),
  // ---------- drawing tools ----------
  // Pen: a drawing nib; click the points of an outline.
  pen: tilt(p("M12 22.5L7.2 13.8 9.8 6.5h4.4l2.6 7.3z", S) + p("M12 22v-6.4") + o(12, 13.8, 1.5) + r(9.3, 2.6, 5.4, 3.9, 1, A)),
  // Freehand: a pencil drawing a loose line.
  freehand: tilt(p("M9.6 1h4.8v11.5h-4.8z", H) + p("M9.6 12.5h4.8L12 17.5z", A)) + p("M3 20.8c2-2.2 3.6-2.2 4.8-.6s2.8 1.6 4.4 0 3-1.4 4.3.2"),
  // Mirror half: draw one half; the other half (dashed) follows across the centre line.
  mirrorhalf: p("M12 4H7.8L3.5 9.3v5.4L7.8 20H12z", H) + dash("M12 4h4.2l4.3 5.3v5.4L16.2 20H12") + p("M12 2v20", B),
  addpoint: EDGE_NODES + p("M6.2 2.8v6.4M3 6h6.4"),
  deletepoint: EDGE_NODES + p("M3 6h6.4"),
  // Curve an edge: a curved edge with its two handles.
  curveedge: p("M4 20C4 9.5 20 14.5 20 4") + thin("M4 20v-8M20 4v8") + dot(4, 20, 1.5) + dot(20, 4, 1.5) + o(4, 10.5, 1.9, A) + o(20, 13.5, 1.9, A),
  // Edge length: the edge with a dimension line over it.
  edgelength: p("M3 18h18", B) + dot(3, 18, 1.5) + dot(21, 18, 1.5) + thin("M3 5v8.5M21 5v8.5") + p("M6 9.2h12M8.3 6.9L6 9.2l2.3 2.3M15.7 6.9L18 9.2l-2.3 2.3"),
  // Edge angle: the edge turned up from level, with the angle marked.
  edgeangle: p("M3.5 19.5H21") + p("M3.5 19.5L15.5 4.8", B) + p("M13.5 19.5a10 10 0 00-3.7-7.7"),
  // Snap to objects: a magnet.
  snapobjects: p("M4.5 3.5h5v9a2.5 2.5 0 005 0v-9h5v9a7.5 7.5 0 01-15 0z", H) + p("M4.5 3.5h5v4h-5zM14.5 3.5h5v4h-5z", S),
  // Guides: rulers along the top and left with a guide line pulled from each.
  guides: p("M3.5 2.5h17a1 1 0 011 1v3h-15v15h-3a1 1 0 01-1-1v-17a1 1 0 011-1z", H) + thin("M10.5 2.8V4.6M14.5 2.8V4.6M18.5 2.8V4.6M2.8 10.5h1.8M2.8 14.5h1.8M2.8 18.5h1.8") + dash("M15 6.5V22M6.5 15H22", B),
  // ---------- files ----------
  new: PAGE + p("M12 11v7M8.5 14.5h7"),
  open: p("M3 6.8a1.5 1.5 0 011.5-1.5h4.4a1.5 1.5 0 011.1.5l1.6 1.7h7.9A1.5 1.5 0 0121 9v9.2a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 18.2z", T) + p("M3 11h18"),
  // Pick up where you left off: a page with a bookmark in it.
  resume: PAGE + p("M8 2.5h4v8l-2-1.8-2 1.8z", A) + p("M8.5 14h7M8.5 17.5h4.5"),
  save: p("M5 3.5h10.6l4.9 4.9V19a1.5 1.5 0 01-1.5 1.5H5A1.5 1.5 0 013.5 19V5A1.5 1.5 0 015 3.5z", T) + p("M7.8 3.7v4.8h7V3.7M7 20.3v-6.8h10v6.8"),
  saveas: p("M10.5 20H4.6A1.6 1.6 0 013 18.4V5.6A1.6 1.6 0 014.6 4h8.8L17.5 8v1.2", T) + p("M6.8 4.2v4.3h5.7V4.2M6.8 19.8v-6h4.4") + p("M13 20.8l.7-3.2 6-6a1.3 1.3 0 011.8 0l.7.7a1.3 1.3 0 010 1.8l-6 6z", A),
  // Bring in and send out: an arrow into, and out of, a tray.
  import: p("M3.5 14.5v3.8a2.2 2.2 0 002.2 2.2h12.6a2.2 2.2 0 002.2-2.2v-3.8") + p("M12 3v12M7.5 10.5L12 15l4.5-4.5", B),
  export: p("M3.5 14.5v3.8a2.2 2.2 0 002.2 2.2h12.6a2.2 2.2 0 002.2-2.2v-3.8") + p("M12 15.5V3.5M7.5 8L12 3.5 16.5 8", B),
  print: p("M7 8.5v-5h10v5") + p("M7 17.5H5A2.5 2.5 0 012.5 15v-4A2.5 2.5 0 015 8.5h14a2.5 2.5 0 012.5 2.5v4a2.5 2.5 0 01-2.5 2.5h-2", T) + r(7, 13.5, 10, 7.5, 0.8, H) + dot(18, 11.7, 0.9),
  paper: PAGE + thin("M8 12h2.5M8 15h2.5M8 18h2.5"),
  // PDF templates: a page of pattern tiles.
  pdf: PAGE + r(8, 10.5, 8, 8, 0.8, H) + thin("M12 10.5v8M8 14.5h8"),
  svg: PAGE + p("M8.5 18c0-7 7-.5 7-7") + r(7.2, 16.7, 2.6, 2.6, 0.5, A) + r(14.2, 9.7, 2.6, 2.6, 0.5, A),
  laser: r(7.5, 2.5, 9, 5.5, 1.2, S) + p("M10 8h4l-1.2 3h-1.6z", S) + p("M12 11.5v7.5", B) + p("M2.5 20h7M14.5 20h7") + thin("M8.8 17l-1.3-1.2M15.2 17l1.3-1.2"),
  // DXF: a drawing sheet with a square and a circle.
  dxf: PAGE + r(7.8, 10.8, 5.4, 5.4, 0.4) + o(13.7, 15.8, 2.8),
  // STL: a solid made of triangles.
  stl: p(CUBE, T) + p(CUBE_LINES) + thin("M4 7.4l8 13.6M20 7.4L12 21M8 5.1l12 2.3M4 16.6l8-4.6 8 4.6"),
  image: r(2.5, 4.5, 19, 15, 2, T) + p("M3 17l5-5.2a1 1 0 011.4 0l3.6 3.7 2-2a1 1 0 011.4 0l4.6 4.5") + o(16, 8.8, 1.6, A),
  image3d: r(2.5, 3.5, 19, 17, 2) + p(SMALL_CUBE, H) + p(SMALL_LINES),
  // ---------- edit ----------
  undo: p("M4 9h10.3a5.7 5.7 0 010 11.5H9M8.5 4.5L4 9l4.5 4.5"),
  redo: p("M20 9H9.7a5.7 5.7 0 000 11.5H15M15.5 4.5L20 9l-4.5 4.5"),
  select: p("M5.5 3.2l13 9.2-5.6.9 3 5.8-2.6 1.3-3-5.8-4 4z", T),
  selectall: `<rect x="2.5" y="2.5" width="19" height="19" rx="2" stroke-dasharray="1.8 2.8"/>` + p("M8 6.8l9 6.4-3.9.6 2 4-1.8.9-2-4L8 17.6z", T),
  cut: o(6.5, 17.8, 2.9) + o(17.5, 17.8, 2.9) + p("M8.3 15.5L16.8 3M15.7 15.5L7.2 3") + dot(12, 10.3, 0.7),
  copy: p("M15.5 7.5V4.8A1.8 1.8 0 0013.7 3H4.8A1.8 1.8 0 003 4.8v8.9a1.8 1.8 0 001.8 1.8h2.7") + r(8.5, 8.5, 12.5, 12.5, 1.8, T),
  paste: r(4.5, 4.5, 15, 17, 1.8, T) + r(8.5, 2.5, 7, 4, 1, A) + p("M8.3 11.5h7.4M8.3 15.5h5"),
  cancel: o(12, 12, 9.2, T) + p("M8.7 8.7l6.6 6.6M15.3 8.7l-6.6 6.6"),
  // ---------- modify ----------
  mirror: p("M9.3 5.5v13H2.8z", H) + p("M14.7 5.5v13h6.5z") + dash("M12 2.5v19"),
  flip: p("M5.5 9.3h13V2.8z", H) + p("M5.5 14.7h13v6.5z") + dash("M2.5 12h19"),
  rotate: r(8, 11, 10, 10, 1.4, H) + p("M4 13.5V11a7 7 0 017-7h6M14.2 1.4L17 4l-2.8 2.6"),
  duplicate: r(2.8, 2.8, 12, 12, 1.6) + r(9.2, 9.2, 12, 12, 1.6, H) + p("M15.2 12.4v5.6M12.4 15.2H18"),
  roundcorner: p("M3.5 20.5V13a9.5 9.5 0 019.5-9.5h7.5v17z", H) + dash("M3.5 9V3.5H9", B),
  dart: p("M3 4.5h6l3 9.5 3-9.5h6v15.5H3z", H) + dash("M12 14v6"),
  merge: p("M4.3 3.5h8.4A1.3 1.3 0 0114 4.8V9.5h5.7a1.3 1.3 0 011.3 1.3v8.4a1.3 1.3 0 01-1.3 1.3h-8.4a1.3 1.3 0 01-1.3-1.3v-4.7H4.3A1.3 1.3 0 013 13.2V4.8a1.3 1.3 0 011.3-1.3z", H) + `<path d="M10 14.5h4v-5h-4z" stroke-width="1.1" stroke-dasharray="1.2 1.9"/>`,
  delete: p("M3.8 6.5h16.4M8.8 6.3V4.6a1.4 1.4 0 011.4-1.4h3.6a1.4 1.4 0 011.4 1.4v1.7") + p("M5.8 6.5h12.4l-.8 12.7a1.7 1.7 0 01-1.7 1.6H8.3a1.7 1.7 0 01-1.7-1.6z", T) + p("M10 10.5v6.3M14 10.5v6.3"),
  // Nudge: a piece with a small step each way.
  nudge: r(8.5, 8.5, 7, 7, 1.2, H) + p("M9.8 4.8L12 2.6l2.2 2.2M9.8 19.2l2.2 2.2 2.2-2.2M4.8 9.8L2.6 12l2.2 2.2M19.2 9.8l2.2 2.2-2.2 2.2"),
  align: p("M3.5 2.5v19", B) + r(6.5, 5, 14, 5.5, 1.2, H) + r(6.5, 13.5, 8.5, 5.5, 1.2, H),
  alignleft: p("M3.5 2.5v19") + r(6.5, 5, 14, 5.5, 1.2, H) + r(6.5, 13.5, 8.5, 5.5, 1.2, H),
  aligncentre: p("M12 2.5v19") + r(4, 5, 16, 5.5, 1.2, H) + r(7, 13.5, 10, 5.5, 1.2, H),
  alignright: p("M20.5 2.5v19") + r(3.5, 5, 14, 5.5, 1.2, H) + r(9, 13.5, 8.5, 5.5, 1.2, H),
  aligntop: p("M2.5 3.5h19") + r(5, 6.5, 5.5, 14, 1.2, H) + r(13.5, 6.5, 5.5, 8.5, 1.2, H),
  alignmiddle: p("M2.5 12h19") + r(5, 4, 5.5, 16, 1.2, H) + r(13.5, 7, 5.5, 10, 1.2, H),
  alignbottom: p("M2.5 20.5h19") + r(5, 3.5, 5.5, 14, 1.2, H) + r(13.5, 9, 5.5, 8.5, 1.2, H),
  distribute: p("M3 3v18M21 3v18") + r(6.2, 7, 4, 10, 1, H) + r(13.8, 7, 4, 10, 1, H),
  distributey: p("M3 3h18M3 21h18") + r(7, 6.2, 10, 4, 1, H) + r(7, 13.8, 10, 4, 1, H),
  // ---------- pattern marks ----------
  fold: p("M8.2 4.5h12.3v10H8.2z", H) + p("M8.2 14.5h12.3l-4.7 5.5H3.5z", T) + dash("M8.2 14.5h12.3", B),
  folddir: dash("M2.5 12h19", B) + p("M12 8.5v-6M9.3 5.2L12 2.5l2.7 2.7M12 15.5v6M9.3 18.8l2.7 2.7 2.7-2.7"),
  measure: r(1.8, 7.5, 20.4, 9, 1.2, H) + p("M5.5 7.8v3.7M12 7.8v3.7M18.5 7.8v3.7") + thin("M8.7 7.8v2.2M15.3 7.8v2.2"),
  snap: thin("M3 9h18M3 15h18M9 3v18M15 3v18") + o(15, 9, 3, A),
  grid: r(3, 3, 18, 18, 1.6) + thin("M3 9h18M3 15h18M9 3v18M15 3v18"),
  // Check my pattern: a stitched piece with a large tick.
  check: r(2.8, 2.8, 15, 15, 1.6, H) + st("M5.8 5.8h9v9h-9z") + `<path class="${B}" d="M10.5 16.5l3.8 4 7.2-8.6" stroke-width="2.6"/>`,
  // ---------- sewing ----------
  // Sew: a harness needle with its thread.
  sew: tilt(p("M12 23.5l-1.7-6V2.6a1.7 1.7 0 013.4 0v14.9z", S) + thin("M12 3v3.2")) + p("M18.6 5.4c-1.5 4.6 3.6 4 2.6 7.6s-5.6 1.6-6 5c-.2 1.6.8 2.8 2.6 3", B),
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
  stitches: r(2.5, 6, 19, 12, 1.6, H) + `<path class="${B}" d="M5.6 13.6l2.8-3.2M10.6 13.6l2.8-3.2M15.6 13.6l2.8-3.2" stroke-width="2.2"/>`,
  // ---------- hardware ----------
  // Set hardware: a buckle on a strap.
  hardware: p("M10 8h9a2.5 2.5 0 012.5 2.5v3A2.5 2.5 0 0119 16h-9z", H) + `<rect class="${B}" x="3" y="4.5" width="10" height="15" rx="3.4" stroke-width="2.4"/>` + p("M3.2 12h11.6") + dot(18.2, 12, 1),
  // A rivet, side on: cap, post and back.
  rivet: p("M3.8 10.5C4.6 6.6 7.9 4.5 12 4.5s7.4 2.1 8.2 6z", A) + p("M10 10.5h4v6h-4z", S) + r(5.5, 16.5, 13, 3.2, 1.2, A),
  // Hardware metal: one stud in three finishes.
  metal: o(12, 7.2, 4.2, A) + o(7, 15.8, 4.2, S) + o(17, 15.8, 4.2, H),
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
  // Tooling: a scroll carved in leather.
  tooling: PANEL + p("M7 18c0-6.5 2.7-11.2 7.6-11.2 3.1 0 3.6 4.2.7 4.6-2 .2-2.4-2.2-.8-2.7M8.2 12.6c3.6-.4 6.6 1.2 7.4 4.6", B),
  mallet: r(10.4, 9.5, 3.2, 12, 1.2, H) + r(3.5, 2.5, 17, 7.5, 2, H) + p("M7.3 2.7v7.1M16.7 2.7v7.1", B),
  // Hand tools with wooden handles, turned like a pencil.
  awl: tilt(HANDLE + p("M11 13h2l-1 10z", S)),
  creaser: tilt(HANDLE + p("M12 13v4M9.8 23v-3.8a2.2 2.2 0 014.4 0V23")),
  skiving: tilt(r(9.2, 0.8, 5.6, 10.2, 1.6, H) + p("M9.2 11h5.6v7.2L9.2 23z", S)),
  edgebeveler: tilt(HANDLE + p("M12 13v4") + p("M9.6 17h4.8v3.4L12 23l-2.4-2.6z", S)),
  // Round (head) knife: a half-moon blade under a short handle.
  roundknife: r(10.2, 1.8, 3.6, 9.4, 1.5, H) + p("M2.8 12.2c5.6 1.8 12.8 1.8 18.4 0 .5 5.4-3.9 9.4-9.2 9.4s-9.7-4-9.2-9.4z", S),
  // Strap cutter: a wooden beam and handle with a blade.
  strapcutter: r(2, 4.5, 20, 4.5, 1.2, H) + p("M3.8 9h4.7v9.6a2.35 2.35 0 01-4.7 0z", H) + p("M15 9h3.6v6.5L15 18.8z", S) + thin("M11 4.8v1.8M14 4.8v1.8M17 4.8v1.8"),
  // Wing divider: two legs, a hinge, and the wing.
  wingdivider: p("M10.9 6.4L5.5 21.5M13.1 6.4l5.4 15.1") + p("M7.6 15.4c2.9-1.6 5.9-1.6 8.8 0", B) + o(12, 4.4, 2.4, A),
  // Rivet setter: a cupped rod over a rivet cap in the leather.
  rivetsetter: p("M9.6 2h4.8v10.6c-1.4-1-3.4-1-4.8 0z", S) + p("M7.4 18c.4-2.1 2.3-3.2 4.6-3.2s4.2 1.1 4.6 3.2z", A) + r(2.8, 18, 18.4, 3.6, 1, H),
  // Snap setter: a rod, a snap cap in the leather, and an anvil.
  snapsetter: r(9.6, 2, 4.8, 9.5, 1, S) + r(7.8, 13, 8.4, 2.8, 1.2, A) + r(2.8, 15.8, 18.4, 2.6, 0.8, H) + p("M6.5 18.4h11v3.1h-11z", S),
  // Edge slicker (burnisher): a turned wooden spindle with grooves.
  burnisher: tilt(p("M9 1h6v4.6l-1.6 1.7L15 9v3.4l-1.6 1.7L15 15.8v3L12 23l-3-4.2v-3l1.6-1.7L9 12.4V9l1.6-1.7L9 5.6z", H)),
  // ---------- tooling designs (what the finished leather looks like) ----------
  "design-border": PANEL + `<rect class="${B}" x="6.5" y="6.5" width="11" height="11" rx="1"/>` + thin("M9.5 9.5h5v5h-5z"),
  "design-basketweave": PANEL + p("M12 3v18M3 12h18") + thin("M5.6 6.2h4M5.6 8.8h4M14.7 5.5v4M17.3 5.5v4M6.7 14.5v4M9.3 14.5v4M14.4 15.2h4M14.4 17.8h4"),
  "design-floral": [0, 60, 120, 180, 240, 300].map((a) => `<ellipse class="${H}" cx="12" cy="6.3" rx="2.7" ry="3.9" transform="rotate(${a} 12 12)"/>`).join("") + o(12, 12, 2.4, A),
  "design-corner": PANEL + p("M6.5 17.5c0-6.5 4.5-11 11-11M6.5 12.5c1.6-3.4 2.6-4.4 6-6", B) + o(7.6, 7.6, 1.6, A),
  "design-checkerboard": PANEL + p("M3.8 3.8H9V9H3.8zM15 3.8h5.2V9H15zM9 9h6v6H9zM3.8 15H9v5.2H3.8zM15 15h5.2v5.2H15z", A),
  "design-diamond": PANEL + p("M12 3l9 9-9 9-9-9z") + thin("M7.5 7.5l9 9M16.5 7.5l-9 9") + p("M12 9.6l2.4 2.4-2.4 2.4L9.6 12z", A),
  "design-monogram": o(12, 12, 9.5, H) + p("M8.8 7.5v9M15.2 7.5v9M8.8 12h6.4M7.5 7.5h2.6M13.9 7.5h2.6M7.5 16.5h2.6M13.9 16.5h2.6", B),
  "design-heart": p("M12 20.5C5.2 15.8 2.8 12.4 2.8 8.9A4.9 4.9 0 0112 6.6a4.9 4.9 0 019.2 2.3c0 3.5-2.4 6.9-9.2 11.6z", A),
  "design-fawn": p("M8.4 9.6C5.2 9.8 2.8 7.4 2.4 4c3.4-.1 6.2 1.4 7.2 4.3zM15.6 9.6c3.2.2 5.6-2.2 6-5.6-3.4-.1-6.2 1.4-7.2 4.3z", H) + p("M8 9.4c1.2-2.2 6.8-2.2 8 0 1.1 3.2-1.1 9-4 11.5-2.9-2.5-5.1-8.3-4-11.5z", H) + dot(9.9, 13, 0.9) + dot(14.1, 13, 0.9) + `<ellipse class="${L}" cx="12" cy="18.6" rx="1.3" ry=".9"/>`,
  // ---------- simulate ----------
  // Simulate: the 3D piece with a play mark.
  simulate: p("M10 2.2l7 4v3.3L12.5 12v7.2l-2.5 1.4-7-4V6.2z", H) + p("M3 6.2l7 4 7-4M10 10.2v10.2") + p("M14.5 12.6v8.2a.7.7 0 001.1.6l6-4.1a.7.7 0 000-1.2l-6-4.1a.7.7 0 00-1.1.6z", A),
  pause: r(6, 4.5, 3.6, 15, 1.2, L) + r(14.4, 4.5, 3.6, 15, 1.2, L),
  see3d: p(CUBE, H) + p(CUBE_LINES),
  reset: p("M4.2 4v5.5h5.5M4.6 9.3A8.2 8.2 0 1112 20.2a8.2 8.2 0 01-7.7-5.4"),
  // Rebuild from the pattern: round again.
  rebuild: p("M20.2 10.5A8.4 8.4 0 005.2 7M3.8 13.5a8.4 8.4 0 0015 3.5M4.8 3v4.3h4.3M19.2 21v-4.3h-4.3") + r(9.2, 9.2, 5.6, 5.6, 1, H),
  pull: r(2.8, 9.5, 11.7, 11.7, 1.6, H) + p("M11.5 12.5l9-9M14.5 3.3h6.2v6.2", B),
  // Pick it up: leather lifted clear of the floor.
  lift: p("M2.8 14.2l9.2-3.6 9.2 3.6-9.2 3.6z", H) + p("M12 10V2.8M9 5.6l3-2.8 3 2.8", B) + dash("M4 21.5h16"),
  // Put it down: leather settled flat on the floor.
  settle: p("M12 2.5v7M9 6.9l3 2.8 3-2.8", B) + p("M2.8 15.8l9.2-3.6 9.2 3.6-9.2 3.6z", H) + p("M2.5 21.8h19"),
  pin: p("M8.3 2.8h7.4l-.8 1.7v4.7l2.8 3.6H6.3l2.8-3.6V4.5z", A) + p("M12 12.8v9"),
  weight: p("M9.3 8.8L8.2 6.6A2.6 2.6 0 0110.5 3h3a2.6 2.6 0 012.3 3.6l-1.1 2.2") + p("M7.6 8.8h8.8l2.9 9.9a1.8 1.8 0 01-1.7 2.3H6.4a1.8 1.8 0 01-1.7-2.3z", S),
  // Drop object: the things it can drop (a bottle, a phone).
  object: p("M5 2.5h3.2v3.2L10 8.4v11.4a1.7 1.7 0 01-1.7 1.7H4.9a1.7 1.7 0 01-1.7-1.7V8.4L5 5.7z", S) + p("M3.2 12.5H10") + r(13, 6.5, 8, 15, 1.8, T) + p("M16 18.6h2"),
  drop: r(7, 2.5, 10, 7.5, 1.4, H) + p("M12 12.5v5.8M9 15.6l3 2.9 3-2.9", B) + p("M2.5 21.5h19"),
  props: r(2.5, 6.5, 19, 4, 1.2, H) + p("M5.5 10.5V20.5M18.5 10.5V20.5"),
  stress: `<path class="${T}" d="M3 6a2 2 0 012-2h4v16H5a2 2 0 01-2-2z"/><path class="${H}" d="M9 4h6v16H9z"/><path class="${A}" d="M15 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4z"/>`,
  foldangle: r(3, 16.6, 18, 3.6, 1.2, H) + `<g transform="rotate(-52 4.5 16.6)">${r(4.5, 13, 15.5, 3.6, 1.2, H)}</g>` + p("M18.5 13.5a11 11 0 00-3.6-6", B),
  // Leathers: a whole hide (the shape every leatherworker buys).
  fabric: p(HIDE, H),
  // Fabric test: a strip of leather draped over a rod.
  fabrictest: p("M3.2 21.5C3.2 11.5 7 7.8 12 7.8s8.8 3.7 8.8 13.7h-3.6c0-7-2.2-10-5.2-10s-5.2 3-5.2 10z", H) + o(12, 5.4, 2.6, A),
  // How many can I make: pieces laid out on a hide.
  hidelayout: p(HIDE, H) + p("M7.3 8h4v7.5h-4zM13.6 8h3v3.6h-3zM13.6 14h3", B),
  // ---------- view ----------
  fit: p("M3 8V4.8A1.8 1.8 0 014.8 3H8M16 3h3.2A1.8 1.8 0 0121 4.8V8M21 16v3.2a1.8 1.8 0 01-1.8 1.8H16M8 21H4.8A1.8 1.8 0 013 19.2V16") + r(7.8, 7.8, 8.4, 8.4, 1.2, H),
  home: p("M3 11.2L12 3.5l9 7.7M5.3 9.4v9.8a1.3 1.3 0 001.3 1.3h10.8a1.3 1.3 0 001.3-1.3V9.4", T) + p("M9.8 20.3v-5.8h4.4v5.8"),
  orbit: o(12, 12, 3.4, H) + p("M21 9.3C19.3 7.6 16 6.6 12 6.6c-5.3 0-9.5 2.4-9.5 5.4s4.2 5.4 9.5 5.4c3.4 0 6.4-1 8-2.5M20.6 18.6v-4h-4"),
  // Pan: an open hand.
  pan: p("M7 13V6.4a1.5 1.5 0 013 0V4.3a1.5 1.5 0 013 0v1.2a1.5 1.5 0 013 0v2a1.5 1.5 0 013 0V15a6.6 6.6 0 01-6.6 6.6h-.6a6.4 6.4 0 01-5.2-2.7l-3.4-4.7a1.6 1.6 0 012.4-2.1z", T) + p("M10 6.4v5M13 5.5v5.9M16 7.5v3.9"),
  move: p("M12 2.8v18.4M2.8 12h18.4M9.4 5.4L12 2.8l2.6 2.6M9.4 18.6l2.6 2.6 2.6-2.6M5.4 9.4L2.8 12l2.6 2.6M18.6 9.4l2.6 2.6-2.6 2.6"),
  zoomin: o(10.3, 10.3, 7.3, T) + `<path d="M15.8 15.8l5.2 5.2" stroke-width="2.2"/>` + p("M7.2 10.3h6.2M10.3 7.2v6.2"),
  zoomout: o(10.3, 10.3, 7.3, T) + `<path d="M15.8 15.8l5.2 5.2" stroke-width="2.2"/>` + p("M7.2 10.3h6.2"),
  // Views: a cube on its turntable.
  views: p("M12 2l6 3.5v7L12 16l-6-3.5v-7z", T) + p("M6 5.5L12 9l6-3.5M12 9v7") + p("M5 15.2c-1.6.7-2.5 1.6-2.5 2.6 0 2.1 4.3 3.7 9.5 3.7s9.5-1.6 9.5-3.7c0-1-.9-1.9-2.5-2.6"),
  viewfront: p(CUBE) + p("M4 7.4l8 4.6v9.2l-8-4.6z", A) + p(CUBE_LINES),
  viewside: p(CUBE) + p("M12 12l8-4.6v9.2l-8 4.6z", A) + p(CUBE_LINES),
  viewtop: p(CUBE) + p("M4 7.4l8-4.6 8 4.6-8 4.6z", A) + p(CUBE_LINES),
  viewback: p(CUBE, T) + dash("M4 16.6l8-4.6 8 4.6M12 12V2.8"),
  layout3d: WINDOW + p(SMALL_CUBE, H) + p(SMALL_LINES),
  layoutboth: WINDOW + p("M12 4.5v15") + p("M7.2 8.7l2.7 1.6v3.3l-2.7 1.6-2.7-1.6v-3.3z", H) + r(14.3, 8.7, 5, 6.5, 0.8, H),
  layoutpattern: WINDOW + r(6.5, 8, 11, 8, 1, H) + st("M9 12h6"),
  // Panels: the app window with the panel in question filled.
  panelleft: p("M4.5 4.5H9v15H4.5a2 2 0 01-2-2v-11a2 2 0 012-2z", A) + WINDOW,
  panelright: p("M15 4.5h4.5a2 2 0 012 2v11a2 2 0 01-2 2H15z", A) + WINDOW,
  paneltop: p("M4.5 4.5h15a2 2 0 012 2V10h-19V6.5a2 2 0 012-2z", A) + WINDOW,
  panelfloat: WINDOW + r(8, 8.5, 9.5, 7.5, 1.2, A),
  panelmerge: p("M15 4.5h4.5a2 2 0 012 2v11a2 2 0 01-2 2H15z", A) + WINDOW + p("M15 12h6.5M5.2 12h6M8.8 9.6l2.4 2.4-2.4 2.4"),
  panelcollapse: WINDOW + p("M6.5 4.5v15M17.5 4.5v15M10.6 9.6L8.8 12l1.8 2.4M13.4 9.6l1.8 2.4-1.8 2.4"),
  units: r(1.8, 6.5, 20.4, 11, 1.4, H) + p("M5 6.8v3.4M9.7 6.8v3.4M14.3 6.8v3.4M19 6.8v3.4M5 17.2v-3.4M12 17.2v-3.4M19 17.2v-3.4"),
  // ---------- help and settings ----------
  help: o(12, 12, 9.3, T) + p("M9.2 9.3a2.9 2.9 0 115.2 1.8c-.9 1-2.4 1.4-2.4 3") + dot(12, 17.2, 1.1),
  // My steps: a checklist, the first steps done.
  steps: p("M3 5.6l1.7 1.7L8 3.7M3 12.6l1.7 1.7L8 10.7", B) + o(5.4, 19.3, 1.9) + p("M11.5 5.5H21M11.5 12.5H21M11.5 19.3H18"),
  // What would you like to make: an open pattern book.
  welcome: p("M12 6.2C9.6 4.6 6.6 4 2.8 4.2v14.6c3.8-.2 6.8.4 9.2 2 2.4-1.6 5.4-2.2 9.2-2V4.2c-3.8-.2-6.8.4-9.2 2z", T) + p("M12 6.2v14.6") + r(5.2, 8.5, 4, 5, 0.8, H) + p("M15 9h3.5M15 12.5h3.5"),
  // All patterns in one list: little pictures with their names.
  catalog: r(2.8, 3, 5.5, 5, 1, H) + r(2.8, 9.6, 5.5, 5, 1, H) + r(2.8, 16.2, 5.5, 5, 1, H) + p("M11.5 5.5h9.7M11.5 12.1h9.7M11.5 18.7H18"),
  // Search commands: a list with a magnifier over it.
  search: p("M2.8 4.5h11M2.8 9h4.4M2.8 13.5h3.6") + o(13.8, 13, 5.5, T) + `<path d="M18 17.2l3.6 3.6" stroke-width="2.2"/>`,
  keyboard: r(2, 5.5, 20, 13, 2.2, T) + dot(6, 9.6) + dot(10, 9.6) + dot(14, 9.6) + dot(18, 9.6) + p("M7.5 14.5h9"),
  command: r(2, 4, 20, 16, 2.2, T) + p("M6.3 9l3.2 3-3.2 3M12 15.5h5.5"),
  agent: r(5.5, 5.5, 13, 13, 2.2, T) + p("M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3") + r(9.5, 9.5, 5, 5, 1.2, A),
  // Settings: sliders.
  settings: p("M3 7h9M17 7h4M3 17h4M12 17h9") + o(14.5, 7, 2.6, A) + o(9.5, 17, 2.6, A),
  textbigger: p("M2.5 20L8 5l5.5 15M4.5 14.8h7") + p("M18.5 4.5v7M15 8h7", B),
  textsmaller: p("M2.5 20L8 5l5.5 15M4.5 14.8h7") + p("M15 8h7", B),
  // Text size: a large and a small letter.
  textsize: p("M2 20L7.8 4.5 13.6 20M4 14.8h7.6") + p("M14.8 20l3.6-9.5L22 20M16 17h4.8", B),
  // Fit text to window: a window with its corners pulled out.
  fitwindow: r(2.5, 4, 19, 16, 2, T) + p("M13.8 7.8h3.7v3.7M17.3 8l-4 4M10.2 16.2H6.5v-3.7M6.7 16l4-4", B),
  theme: o(12, 12, 9.3) + `<path class="${L}" d="M12 2.7a9.3 9.3 0 010 18.6z"/>`,
  tools: r(3, 3, 7.5, 7.5, 1.6, H) + r(13.5, 3, 7.5, 7.5, 1.6, T) + r(3, 13.5, 7.5, 7.5, 1.6, T) + r(13.5, 13.5, 7.5, 7.5, 1.6, A),
  // ---------- what to make (welcome and template categories) ----------
  wallet: p("M4.8 5.5h13.4A1.8 1.8 0 0120 7.3v1.2h.2A1.3 1.3 0 0121.5 9.8v7.9a1.8 1.8 0 01-1.8 1.8H4.8A2.3 2.3 0 012.5 17.2V7.8a2.3 2.3 0 012.3-2.3z", H) + p("M20 8.5H5") + p("M21.5 11.8h-4.4a2.2 2.2 0 000 4.4h4.4z", A),
  // A card holder: a leather body with cards standing in it.
  cardholder: r(6, 2.8, 12, 9, 1.4, A) + p("M3 8.5h18v10.7a1.8 1.8 0 01-1.8 1.8H4.8A1.8 1.8 0 013 19.2z", H) + p("M3 12.8h18") + st("M5.5 17.8h13"),
  // Change the size: a leather panel with an arrow along two sides.
  resize: r(2.8, 2.8, 13, 13, 1.4, H) + p("M20 3v12.6M18 5l2-2.2L22 5M18 13.6l2 2.2 2-2.2M3 20h12.6M5 18l-2.2 2L5 22M13.6 18l2.2 2-2.2 2"),
  book: p("M6.3 2.8h11.4A1.8 1.8 0 0119.5 4.6v14.8a1.8 1.8 0 01-1.8 1.8H6.3a1.8 1.8 0 01-1.8-1.8V4.6a1.8 1.8 0 011.8-1.8z", H) + p("M8.3 3v18") + p("M15.8 3v18", B),
  case: r(2.8, 7, 18.4, 13.2, 2, H) + p("M8.8 7V5.3a1.8 1.8 0 011.8-1.8h2.8a1.8 1.8 0 011.8 1.8V7M2.8 12.5h18.4") + r(10, 11, 4, 3.4, 0.8, A),
  // Small goods: a key fob.
  smallgoods: `<circle class="${B}" cx="12" cy="5.2" r="3"/>` + p("M8.3 9h7.4v9.2L12 21.8l-3.7-3.6z", H) + dot(12, 11.8, 0.9),
  // For the home: a valet tray, its corners folded up and snapped.
  homegoods: r(2.5, 4.5, 19, 15, 1.6, H) + r(6.5, 8.5, 11, 7, 1, T) + p("M3 5l3.7 3.7M21 5l-3.7 3.7M3 19l3.7-3.7M21 19l-3.7-3.7"),
  // Other things: an assortment of shapes.
  assorted: r(2.8, 2.8, 8, 8, 1.4, H) + o(17.2, 6.8, 4.1, A) + r(2.8, 14, 18.4, 7, 3.5, H),
  // ---------- materials, kept for panels that may ask for them ----------
  gusset: r(3, 4.5, 18, 5, 1.2, H) + r(3, 14.5, 18, 5, 1.2, H) + dash("M6.5 9.5v5M17.5 9.5v5", B),
  lining: r(2.8, 2.8, 18.4, 18.4, 1.8, H) + r(6.5, 6.5, 11, 11, 1, T),
  laminate: p("M12 3.2l9.2 4.5-9.2 4.5-9.2-4.5z", H) + p("M2.8 12.2l9.2 4.5 9.2-4.5M2.8 16.5l9.2 4.5 9.2-4.5"),
  bom: r(4, 2.8, 16, 18.4, 1.8, T) + p("M8 8h8M8 12h8M8 16h5"),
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

/** An inline SVG icon. Unknown names draw a crossed square so a typo shows up on screen. */
export function icon(name: string, size = 24): SVGSVGElement {
  const wrap = document.createElement("span");
  wrap.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="ico" aria-hidden="true">${drawing(name) ?? '<rect x="4" y="4" width="16" height="16"/><path d="M4 4l16 16"/>'}</svg>`;
  return wrap.firstChild as SVGSVGElement;
}
