// Simulation and 3D quality that fits the computer running Hidework.
//
// Three levels trade detail for speed: how fine the leather mesh is (the solver's cost grows with
// it), and how much the 3D view draws (pixel density, soft shadows, ambient occlusion,
// anti-aliasing). "Auto" starts from what the machine reports (processor threads, memory, and
// whether the graphics chip is real or a software fallback) and then measures how fast the
// simulation and the drawing actually run, stepping down when the machine cannot keep up and up
// when it has speed to spare. The level it settles on is remembered for this computer.

export type QualityId = "fast" | "balanced" | "detailed";
export type QualityPref = "auto" | QualityId;

export interface Quality {
  id: QualityId;
  name: string;
  /** Solver mesh resolution (SimSpec.resolution). */
  resolution: number;
  /** Most device pixels per CSS pixel the 3D view draws. */
  pixelRatio: number;
  shadows: boolean;
  shadowMap: number;
  occlusion: boolean;
  antialias: boolean;
}

export const LEVELS: Quality[] = [
  { id: "fast", name: "Fast", resolution: 300, pixelRatio: 1, shadows: false, shadowMap: 512, occlusion: false, antialias: false },
  { id: "balanced", name: "Balanced", resolution: 550, pixelRatio: 1.25, shadows: true, shadowMap: 1024, occlusion: false, antialias: true },
  { id: "detailed", name: "Detailed", resolution: 900, pixelRatio: 2, shadows: true, shadowMap: 2048, occlusion: true, antialias: true },
];

const PREF_KEY = "hidework.quality";
// Numbered: a much faster solver or renderer raises it, so what an older version learned about this
// computer does not hold the new one back.
const LEARNED_KEY = "hidework.quality.learned.3";
const LEARNED_DRAW_KEY = "hidework.quality.learnedDraw.3";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* storage unavailable */
  }
}

const isLevel = (v: string | null): v is QualityId => v === "fast" || v === "balanced" || v === "detailed";

let pref: QualityPref = ((): QualityPref => {
  const v = read(PREF_KEY);
  return v === "auto" || isLevel(v) ? v : "auto";
})();

/** What the machine says about itself, for the first guess and for Help. */
export function machine(): { threads: number; memoryGb: number | null; gpu: string; software: boolean } {
  const threads = navigator.hardwareConcurrency || 2;
  const memoryGb = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null;
  let gpu = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    gpu = (ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "") || "";
  } catch {
    /* no WebGL details */
  }
  const software = /swiftshader|llvmpipe|softpipe|microsoft basic render|software/i.test(gpu);
  return { threads, memoryGb, gpu, software };
}

/** First guess from the hardware alone. */
function guess(): QualityId {
  const m = machine();
  if (m.software || m.threads <= 4 || (m.memoryGb !== null && m.memoryGb <= 4)) return "fast";
  if (m.threads <= 8 || (m.memoryGb !== null && m.memoryGb <= 8)) return "balanced";
  return "detailed";
}

/** The finest leather Auto uses: past this it adds little to a pose, and some items sway longer. */
const TOP_MESH = 1;

const rank = (id: QualityId): number => LEVELS.findIndex((l) => l.id === id);

/** This computer, so that what was learned on another graphics chip or processor is not used. */
const signature = ((): string => {
  const m = machine();
  return `${m.threads}/${m.gpu}`;
})();

function learn(key: string, id: QualityId): void {
  write(key, JSON.stringify({ level: id, on: signature }));
}

/** Where Auto starts: what this computer has shown it can do, or a guess from its hardware. */
function startLevel(key: string, top: number): QualityId {
  let id = guess();
  try {
    const v = JSON.parse(read(key) ?? "null");
    if (v?.on === signature && isLevel(v.level)) id = v.level;
  } catch {
    /* nothing learned yet */
  }
  return LEVELS[Math.min(rank(id), top)].id;
}

// The mesh and the drawing change separately: a slow graphics chip should not cost the leather
// its detail, nor a slow processor the picture its sharpness.
let autoLevel: QualityId = startLevel(LEARNED_KEY, TOP_MESH);
let autoDraw: QualityId = startLevel(LEARNED_DRAW_KEY, LEVELS.length - 1);

const level = (id: QualityId): Quality => LEVELS.find((l) => l.id === id) ?? LEVELS[1];

export function qualityPref(): QualityPref {
  return pref;
}

export function quality(): Quality {
  if (pref !== "auto") return level(pref);
  const mesh = level(autoLevel);
  return { ...level(autoDraw), id: mesh.id, name: mesh.name, resolution: mesh.resolution };
}

const listeners: ((q: Quality, rebuild: boolean) => void)[] = [];

/** Called when the level changes; `rebuild` says the simulation mesh must be rebuilt. */
export function onQualityChange(f: (q: Quality, rebuild: boolean) => void): void {
  listeners.push(f);
}

function changed(before: Quality, solverChanged = false): void {
  const q = quality();
  if (q.id === before.id && q.pixelRatio === before.pixelRatio && !solverChanged) return;
  for (const f of listeners) f(q, solverChanged || q.resolution !== before.resolution);
}

export function setQualityPref(p: QualityPref): void {
  const before = quality();
  // Explicit Detailed opts out of the interactive solver, even on a fast GPU
  // where Auto already uses the highest rendering resolution.
  const solverChanged = (pref === "detailed") !== (p === "detailed");
  pref = p;
  write(PREF_KEY, p);
  changed(before, solverChanged);
}

// ---------- measuring how fast it runs (Auto only) ----------

/** Simulated time per second of work: below LOW it cannot keep up, above HIGH it has room to spare. */
const LOW = 0.7;
const HIGH = 2.6;

/** The pattern on screen: a level too slow for one pattern is not tried on it again. */
let subject = "";
const tooSlow = new Set<string>();

let workMs = 0;
let workFrames = 0;
let slowRuns = 0;
let windowStart = 0;
let drawnFrames = 0;
let slowWindows = 0;
let fastWindows = 0;

/** A new pattern (or a rebuilt one) starts simulating. */
export function qualitySubject(key: string): void {
  if (key !== subject) slowRuns = 0;
  subject = key;
  workMs = workFrames = windowStart = 0;
}

/** Report that `frames` simulation frames (1/90 s each) took `ms` to compute. */
export function noteSim(frames: number, ms: number): void {
  workMs += ms;
  workFrames += frames;
}

/** Simulated time per second of work since the last look, or null with too little to go on. */
function simSpeed(least: number): number | null {
  if (workFrames < least || workMs <= 0) return null;
  const speed = ((workFrames / 90) * 1000) / workMs;
  workMs = workFrames = 0;
  return speed;
}

function shiftMesh(by: number): string {
  const before = quality();
  if (by < 0) tooSlow.add(`${subject}|${autoLevel}`);
  autoLevel = LEVELS[rank(autoLevel) + by].id;
  learn(LEARNED_KEY, autoLevel);
  slowRuns = 0;
  changed(before);
  return `Leather detail is now ${level(autoLevel).name}, to suit this computer.`;
}

/**
 * Called once per drawn frame while the simulation runs. Steps Auto down when the solver or the
 * drawing cannot keep up, and the drawing up when it has long been smooth. Returns a message when
 * the leather's detail changed.
 */
export function noteFrame(now: number, simulating: boolean): string | null {
  if (!simulating || pref !== "auto") {
    windowStart = 0;
    return null;
  }
  const speed = simSpeed(45);
  if (speed !== null) {
    slowRuns = speed < LOW ? slowRuns + (speed < LOW / 2 ? 2 : 1) : 0;
    if (slowRuns >= 3 && rank(autoLevel) > 0) return shiftMesh(-1);
  }
  if (!windowStart) {
    windowStart = now;
    drawnFrames = 0;
    return null;
  }
  drawnFrames++;
  const wall = (now - windowStart) / 1000;
  if (wall < 1) return null;
  const fps = drawnFrames / wall;
  windowStart = 0;
  slowWindows = fps < 24 ? slowWindows + 1 : 0;
  fastWindows = fps > 50 ? fastWindows + 1 : 0;
  const i = rank(autoDraw);
  const to = slowWindows >= 2 ? i - 1 : fastWindows >= 4 && !tooSlow.has(`draw|${LEVELS[i + 1]?.id}`) ? i + 1 : i;
  if (to === i || !LEVELS[to]) return null;
  const before = quality();
  if (to < i) tooSlow.add(`draw|${autoDraw}`);
  learn(LEARNED_DRAW_KEY, (autoDraw = LEVELS[to].id));
  slowWindows = fastWindows = 0;
  changed(before);
  return null;
}

/**
 * The item has come to rest. With speed to spare, Auto uses finer leather; `free` says nothing is
 * being held or tried in it, so rebuilding it disturbs nothing.
 */
export function noteRest(free: boolean): string | null {
  const speed = simSpeed(30);
  const next = LEVELS[rank(autoLevel) + 1];
  if (pref !== "auto" || !free || speed === null || speed < HIGH || rank(autoLevel) >= TOP_MESH) return null;
  if (tooSlow.has(`${subject}|${next.id}`)) return null;
  return shiftMesh(1);
}

/** Fixed 90 Hz steps. Keep fractions between paints and account for time spent
 * waiting on IPC, but never queue a second request or replay a long tab sleep. */
export class PlaybackClock {
  private last: number | null = null;
  private due = 0;
  private maxBatch = 6;

  /** Keep a slow full-cloth solve from monopolising the simulation lock for
   * six consecutive steps when even a single tick is taking over 30 ms. */
  recordBatch(frames: number, elapsedMs: number): void {
    this.maxBatch = elapsedMs > frames * 30 ? 1 : 6;
  }

  advance(now: number, running: boolean, busy: boolean): number {
    if (!running || this.last === null) {
      this.last = running ? now : null;
      this.due = 0;
      this.maxBatch = 6;
      return 0;
    }
    const elapsed = Math.max(0, now - this.last);
    this.last = now;
    this.due = Math.min(6, this.due + elapsed * 90 / 1000);
    if (busy) return 0;
    // Correct floating point error when a timestamp lands on the tick boundary.
    const frames = Math.min(this.maxBatch, Math.floor(this.due + 1e-8));
    this.due -= frames;
    return frames;
  }
}
