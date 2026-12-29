// Mirrors crates/hidework-core/src/sim.rs.

export type Shape =
  | { type: "box"; size: [number, number, number] }
  | { type: "sphere"; radius: number }
  | { type: "cylinder"; radius: number; height: number };

export type Prop =
  | { type: "box"; min: [number, number, number]; max: [number, number, number] }
  | { type: "pedestal"; center: [number, number]; radius: number; top: number }
  | { type: "bar"; a: [number, number, number]; b: [number, number, number]; radius: number };

export interface SimObject {
  id: string;
  name: string;
  shape: Shape;
  grams: number;
  pos: [number, number, number];
  /** How it is turned: a unit quaternion (w, x, y, z). */
  rot?: [number, number, number, number];
  /** Radius of a box's corners seen flat on. */
  cornerMm?: number;
}

/** How something put inside fits. */
export interface Fit {
  id: string;
  name: string;
  verdict: "fits" | "tight" | "out" | "loose";
  /** Room across its thickness, width and length (mm); null where that way is open. */
  spareMm: [number | null, number | null, number | null];
  outMm: number;
  overMm: number;
  message: string;
}

/** How the piece sits, left to itself. */
export interface Sit {
  verdict: "stands" | "leans" | "slumps" | "falls" | "lies" | "held" | "worn";
  leanDeg: number;
  tipsAtDeg: number;
  heightMm: number;
  message: string;
}

/** How something on the mannequin fits it. */
export interface Worn {
  pieceId: string;
  name: string;
  part: string | null;
  verdict: "open" | "meets" | "laps" | "tight" | "loose" | "hangs" | "short";
  gapMm: [number, number] | null;
  offMm: number | null;
  message: string;
}

export interface SurfacePoint {
  tri: number;
  bary: [number, number, number];
}

export interface SimInfo {
  suspended: boolean;
  pieces: { id: string; name: string; materialId: string; vertexStart: number; vertexCount: number; indexStart: number; indexCount: number; thicknessMm: number }[];
  rest: number[];
  indices: number[];
  boundary: [number, number][];
  boundaryFinish: string[];
  stitches: { pieceId: string; closed: boolean; holes: SurfacePoint[]; kind: string; lace: boolean; wrapsEdge: boolean; edge: SurfacePoint[]; hidden: number[]; row: number }[];
  /** Hardware that swings by itself (indexes into `hardware`), in the order the positions give it. */
  rings: number[];
  hardware: { pieceId: string; at: SurfacePoint; diameterMm: number; slotMm: number; angleDeg: number; label: string; kind: string; toward: SurfacePoint | null }[];
  /** Indices of physically linked [D-ring, swivel clasp] placements. */
  strapLinks?: [number, number][];
  decor: { construction: string; pairs: [number, number][]; widthMm: number; thicknessMm: number; materialId: string | null }[];
  seams: number;
  fasteners: number;
  laminated: number;
  warnings: string[];
  /** Where the mannequin stands, and how far it is turned (degrees, seen from above). */
  body: { at: [number, number, number]; turnDeg: number } | null;
}

export interface SimMetrics {
  suspended: boolean;
  timeS: number;
  loadG: number;
  clothG: number;
  maxStressMpa: number;
  maxStrainPct: number;
  maxStitchN: number;
  stitchCapacityN: number;
  maxPinN: number;
  pinCapacityN: number;
  panelStrengthMpa: number;
  capacityKg: number | null;
  limitedBy: string;
  sagMm: number;
  settled: boolean;
  pins: number;
}

export interface SimStatus {
  metrics: SimMetrics;
  pins: [string, [number, number, number]][];
  objects: SimObject[];
  objectPositions: [string, [number, number, number]][];
  weights: [string, number, [number, number, number]][];
  props: Prop[];
  /** Where the leather is held to keep a pose (id, place, vertex). */
  holds: [string, [number, number, number], number][];
  fits: Fit[];
  sit: Sit;
  worn?: Worn[];
}
