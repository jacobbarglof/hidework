// Simulation and 3D quality that fits the computer running Hidework.
//
// Three levels trade detail for speed: how fine the leather mesh is (the solver's cost grows with
// it), and how much the 3D view draws (pixel density, soft shadows, ambient occlusion,
// anti-aliasing). "Auto" starts from what the machine reports (processor threads, memory, and
// whether the graphics chip is real or a software fallback) and then watches how fast the
// simulation and the drawing actually run, stepping down a level when the machine cannot keep up.
// The level it settles on is remembered for the next start on this computer.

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
const LEARNED_KEY = "hidework.quality.learned.2";
const LEARNED_DRAW_KEY = "hidework.quality.learnedDraw.2";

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

/** Where Auto starts for one of the two things it adjusts. */
function startLevel(key: string): QualityId {
  const learned = read(key);
  const g = guess();
  // Never start above what the hardware suggests; start lower if this computer taught us to.
  if (isLevel(learned)) return LEVELS.findIndex((l) => l.id === learned) < LEVELS.findIndex((l) => l.id === g) ? learned : g;
  return g;
}

// The mesh and the drawing step down separately: a slow graphics chip should not cost the leather
// its detail, nor a slow processor the picture its sharpness.
let autoLevel: QualityId = startLevel(LEARNED_KEY);
let autoDraw: QualityId = startLevel(LEARNED_DRAW_KEY);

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

// ---------- watching how fast it runs (Auto only) ----------

let windowStart = 0;
let simSeconds = 0;
let renderFrames = 0;
let slowWindows = 0;
let lastDrop = 0;

/** Report that `frames` simulation frames (1/90 s each) were computed. */
export function noteSim(frames: number): void {
  simSeconds += frames / 90;
}

/**
 * Called once per drawn frame while the simulation runs. Every two seconds it compares simulated
 * time with wall time and drawn frames with wall time; two slow windows in a row step Auto down.
 * Returns a message when it changed level.
 */
export function noteFrame(now: number, simulating: boolean): string | null {
  if (!simulating) {
    windowStart = 0;
    return null;
  }
  if (!windowStart) {
    windowStart = now;
    simSeconds = 0;
    renderFrames = 0;
    return null;
  }
  renderFrames++;
  const wall = (now - windowStart) / 1000;
  if (wall < 2) return null;
  const simSpeed = simSeconds / wall;
  const fps = renderFrames / wall;
  windowStart = now;
  simSeconds = 0;
  renderFrames = 0;
  // Drawing waits for the solver now and then, so a slow solver is blamed first.
  const slowSim = simSpeed < 0.45;
  const slow = slowSim || fps < 20;
  slowWindows = slow ? slowWindows + 1 : 0;
  if (pref !== "auto" || slowWindows < 2 || now - lastDrop < 6000) return null;
  const i = LEVELS.findIndex((l) => l.id === (slowSim ? autoLevel : autoDraw));
  if (i <= 0) return null;
  const before = quality();
  if (slowSim) write(LEARNED_KEY, (autoLevel = LEVELS[i - 1].id));
  else write(LEARNED_DRAW_KEY, (autoDraw = LEVELS[i - 1].id));
  slowWindows = 0;
  lastDrop = now;
  changed(before);
  return `This computer was running the 3D slowly (${Math.round(simSpeed * 100)}% speed, ${Math.round(fps)} frames a second), so it now uses ${LEVELS[i - 1].name} ${slowSim ? "leather detail" : "drawing"}. View > Simulation quality changes it.`;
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
