// Procedural, tileable PBR textures for leather and canvas (no image files needed).

import * as THREE from "three";

const SIZE = 512;

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Tileable value noise in [0, 1]. */
function valueNoise(size: number, cells: number, seed: number): Float32Array {
  const r = rng(seed);
  const g = new Float32Array(cells * cells).map(() => r());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => g[((j + cells) % cells) * cells + ((i + cells) % cells)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

/** Tileable Voronoi: returns F2 - F1 (0 on cell borders, larger in cell centres). */
function voronoiEdges(size: number, cells: number, seed: number): Float32Array {
  const r = rng(seed);
  const pts = new Float32Array(cells * cells * 2);
  for (let i = 0; i < cells * cells; i++) {
    pts[i * 2] = r();
    pts[i * 2 + 1] = r();
  }
  const out = new Float32Array(size * size);
  const cs = size / cells;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cs);
      const cy = Math.floor(y / cs);
      let f1 = 1e9;
      let f2 = 1e9;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const gx = cx + dx;
          const gy = cy + dy;
          const k = (((gy + cells) % cells) * cells + ((gx + cells) % cells)) * 2;
          const px = (gx + pts[k]) * cs;
          const py = (gy + pts[k + 1]) * cs;
          const d = Math.hypot(px - x, py - y);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      out[y * size + x] = (f2 - f1) / cs;
    }
  }
  return out;
}

function toTexture(fill: (data: Uint8ClampedArray) => void, srgb: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(SIZE, SIZE);
  fill(img.data);
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

function normalFrom(height: Float32Array, strength: number): THREE.CanvasTexture {
  return toTexture((d) => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const h = (i: number, j: number) => height[((j + SIZE) % SIZE) * SIZE + ((i + SIZE) % SIZE)];
        const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
        const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
        const l = Math.hypot(dx, dy, 1);
        const k = (y * SIZE + x) * 4;
        d[k] = ((-dx / l) * 0.5 + 0.5) * 255;
        d[k + 1] = ((-dy / l) * 0.5 + 0.5) * 255;
        d[k + 2] = ((1 / l) * 0.5 + 0.5) * 255;
        d[k + 3] = 255;
      }
    }
  }, false);
}

export type Finish = "smooth" | "pebbled" | "nubuck" | "canvas" | "hair" | "speckled" | "woven";

export interface SurfaceSet {
  grain: THREE.MeshPhysicalMaterial;
  flesh: THREE.MeshPhysicalMaterial;
  edge: THREE.MeshStandardMaterial;
  /** World millimetres covered by one texture tile. */
  tileMm: number;
}

const cache = new Map<string, SurfaceSet>();

/** Guess a finish from the material's kind and name. */
export function finishFor(kind: string, name: string): Finish {
  const n = name.toLowerCase();
  if (kind === "waxedCanvas") return "canvas";
  if (/hair.?on|cowhide rug/.test(n)) return /salt|pepper|speckl/.test(n) ? "speckled" : "hair";
  if (kind === "other" && /cordura|webbing|nylon|tricot|canvas|polyester|ripstop/.test(n)) return "woven";
  if (/deer|lamb|suede|nubuck/.test(n)) return "nubuck";
  if (/chrome|goat|pebble|kid/.test(n)) return "pebbled";
  return "smooth";
}

/** A default colour from the material's kind and name, if the user has not chosen one. */
export function colorFor(kind: string, name: string): string {
  const n = name.toLowerCase();
  if (kind === "waxedCanvas") return /duck/.test(n) ? "#b6a684" : "#5d5f3c";
  if (/hair.?on|cowhide rug/.test(n)) return /salt|pepper|speckl/.test(n) ? "#e6e0d6" : "#8a5a3c";
  if (/cordovan|horse/.test(n)) return "#4a1c14";
  if (/chrome/.test(n)) return "#4b2e1f";
  if (/pull|oil/.test(n)) return "#6a3d22";
  if (/deer/.test(n)) return "#c49a6c";
  if (/lamb/.test(n)) return "#d2b48c";
  if (/goat/.test(n)) return "#8d5a35";
  return "#c08a55";
}

function shade(hex: string, k: number): THREE.Color {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * (k < 1 ? 1.05 : 0.8)), Math.max(0, Math.min(1, hsl.l * k)));
}

/** Average `len` rows down each column, wrapping round, so the texture still tiles. */
function smear(src: Float32Array, len: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let x = 0; x < SIZE; x++) {
    let sum = 0;
    for (let k = 0; k < len; k++) sum += src[k * SIZE + x];
    for (let y = 0; y < SIZE; y++) {
      out[y * SIZE + x] = sum / len;
      sum += src[((y + len) % SIZE) * SIZE + x] - src[y * SIZE + x];
    }
  }
  return out;
}

// One shared tile for woven cloth in all colours. Keep the dye on the material:
// multiplying it into an 8-bit linear map loses the contrast of dark webbing.
let weave: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } | undefined;
function wovenSurface(color: string): SurfaceSet {
  if (!weave) {
    const height = new Float32Array(SIZE * SIZE);
    const fuzz = valueNoise(SIZE, 120, 5);
    // An alternating warp and weft. Round each exposed yarn across its width,
    // then tuck it under the yarn at the next crossing.
    const yarns = 32;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const u = x * yarns / SIZE, v = y * yarns / SIZE;
        const warp = (Math.floor(u) + Math.floor(v)) % 2 === 0;
        const width = Math.sin(((warp ? u : v) % 1) * Math.PI);
        const length = Math.sin(((warp ? v : u) % 1) * Math.PI);
        height[i] = width * (0.45 + 0.55 * length) * (0.75 + 0.4 * fuzz[i]);
      }
    }
    const map = toTexture((d) => {
      for (let i = 0; i < height.length; i++) {
        const h = height[i];
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 24 + 235 * h * h;
        d[i * 4 + 3] = 255;
      }
    }, false);
    weave = { map, normalMap: normalFrom(height, 2.6) };
  }
  const dye = new THREE.Color(color);
  const grey = dye.r * 0.21 + dye.g * 0.72 + dye.b * 0.07;
  dye.lerp(new THREE.Color(grey, grey, grey), 0.25).multiplyScalar(1.16);
  const grain = new THREE.MeshPhysicalMaterial({
    ...weave, color: dye, side: THREE.BackSide, roughness: 0.83, reflectivity: 0.18,
  });
  const flesh = grain.clone();
  flesh.side = THREE.FrontSide;
  const edge = new THREE.MeshStandardMaterial({
    color: dye.clone().multiplyScalar(0.22), roughness: 0.88, side: THREE.DoubleSide,
  });
  return { grain, flesh, edge, tileMm: 32 };
}

export function surfaces(color: string, finish: Finish): SurfaceSet {
  const key = `${color}|${finish}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (finish === "woven") {
    const set = wovenSurface(color);
    cache.set(key, set);
    return set;
  }
  const base = new THREE.Color(color);
  const mottle = valueNoise(SIZE, 8, 11);
  const hairy = finish === "hair" || finish === "speckled";
  // Dark hairs among the light ones, thicker in some places than others.
  const flecks = finish === "speckled" ? smear(valueNoise(SIZE, 150, 31), 9) : null;
  let grainHeight: Float32Array;
  let normalStrength: number;
  let roughBase: number;
  const fabric = finish === "canvas";
  if (fabric) {
    // Plain weave: alternating over/under threads.
    const threads = 48;
    grainHeight = new Float32Array(SIZE * SIZE);
    const fuzz = valueNoise(SIZE, 64, 5);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * threads;
        const w = (y / SIZE) * threads;
        const over = (Math.floor(u) + Math.floor(w)) % 2 === 0;
        const across = Math.sin((u % 1) * Math.PI);
        const down = Math.sin((w % 1) * Math.PI);
        grainHeight[y * SIZE + x] = (over ? across * 0.6 + down * 0.4 : down * 0.6 + across * 0.4) + fuzz[y * SIZE + x] * 0.15;
      }
    }
    normalStrength = 3.5;
    roughBase = 0.62;
  } else if (hairy) {
    // Short hair lying one way: fine noise smeared along the nap.
    grainHeight = smear(valueNoise(SIZE, 256, 21), 26);
    normalStrength = 7;
    roughBase = 0.7;
  } else {
    const cells = finish === "pebbled" ? 40 : finish === "nubuck" ? 90 : 70;
    const vor = voronoiEdges(SIZE, cells, 7);
    const fine = valueNoise(SIZE, 128, 3);
    grainHeight = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < grainHeight.length; i++) {
      const pebble = Math.min(1, vor[i] * 2.2);
      grainHeight[i] = pebble * (finish === "pebbled" ? 1 : 0.5) + fine[i] * 0.25;
    }
    normalStrength = finish === "pebbled" ? 6 : finish === "nubuck" ? 2.5 : 2.2;
    roughBase = finish === "smooth" ? 0.42 : finish === "pebbled" ? 0.55 : 0.85;
  }
  const map = toTexture((d) => {
    for (let i = 0; i < SIZE * SIZE; i++) {
      const m = 0.88 + mottle[i] * 0.2 - (1 - Math.min(1, grainHeight[i])) * 0.06;
      const dark = flecks ? 1 - 0.93 * Math.min(1, Math.max(0, (flecks[i] + (mottle[i] - 0.5) * 0.7 - 0.5) * 7)) : 1;
      d[i * 4] = Math.min(255, base.r * 255 * m * dark);
      d[i * 4 + 1] = Math.min(255, base.g * 255 * m * dark);
      d[i * 4 + 2] = Math.min(255, base.b * 255 * m * dark);
      d[i * 4 + 3] = 255;
    }
  }, false);
  map.colorSpace = THREE.NoColorSpace; // colour above is already linear
  const rough = toTexture((d) => {
    for (let i = 0; i < SIZE * SIZE; i++) {
      const r = Math.min(1, roughBase + (1 - Math.min(1, grainHeight[i])) * 0.15 + mottle[i] * 0.08);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = r * 255;
      d[i * 4 + 3] = 255;
    }
  }, false);
  const normal = normalFrom(grainHeight, normalStrength);
  const grain = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map,
    roughnessMap: rough,
    roughness: 1,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    clearcoat: finish === "smooth" ? 0.25 : finish === "canvas" ? 0.15 : 0.05,
    clearcoatRoughness: 0.45,
    sheen: finish === "nubuck" ? 0.6 : hairy ? 0.4 : 0,
    sheenRoughness: 0.8,
    sheenColor: shade(color, 1.3),
    side: THREE.BackSide,
  });
  // Flesh side: fibrous suede, lighter and fully matte.
  const fleshColor = fabric ? shade(color, 0.9) : shade(color, 1.25);
  const flesh = new THREE.MeshPhysicalMaterial({
    color: fleshColor,
    roughness: 0.95,
    normalMap: fabric ? normal : normalFrom(valueNoise(SIZE, 160, 9), 1.8),
    normalScale: new THREE.Vector2(0.6, 0.6),
    sheen: fabric ? 0 : 1,
    sheenRoughness: 0.9,
    sheenColor: shade(color, 1.45),
    side: THREE.FrontSide,
  });
  const edge = new THREE.MeshStandardMaterial({ color: shade(color, 0.55), roughness: 0.35, metalness: 0, side: THREE.DoubleSide });
  const set: SurfaceSet = { grain, flesh, edge, tileMm: fabric ? 25 : 40 };
  cache.set(key, set);
  return set;
}

/** Millimetres covered by one `leatherTile`. */
export const TILE_MM = 40;
const tiles = new Map<string, HTMLCanvasElement>();
const tileHeights = new Map<string, { height: Float32Array; tone: Float32Array }>();

/** A flat picture of a leather: its colour with the grain lit from the top left. For the pattern
 * window, swatches and thumbnails; it tiles. */
export function leatherTile(color: string, finish: Finish): HTMLCanvasElement {
  const key = `${color}|${finish}`;
  const hit = tiles.get(key);
  if (hit) return hit;
  const n = 256;
  let base = tileHeights.get(finish);
  if (!base) {
    const tone = valueNoise(n, 5, 11);
    let height: Float32Array;
    if (finish === "canvas" || finish === "woven") {
      height = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const over = ((x >> 3) + (y >> 3)) % 2 === 0;
        height[y * n + x] = Math.sin((((over ? y : x) % 8) / 8) * Math.PI) * 0.8;
      }
    } else if (finish === "hair" || finish === "speckled") {
      const src = valueNoise(n, 128, 21);
      height = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let sum = 0;
        for (let k = 0; k < 14; k++) sum += src[((y + k) % n) * n + x];
        height[y * n + x] = (sum / 14) * 3;
      }
    } else {
      const vor = voronoiEdges(n, finish === "pebbled" ? 26 : 40, 7);
      const fine = valueNoise(n, 96, 3);
      const k = finish === "pebbled" ? 1 : finish === "nubuck" ? 0.25 : 0.5;
      height = vor.map((v, i) => Math.min(1, v * 2) * k + fine[i] * 0.35);
    }
    tileHeights.set(finish, (base = { height, tone }));
  }
  const rgb = parseInt(color.replace("#", ""), 16);
  const [r, g, b] = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const lit = base.height[i] - base.height[((y + n - 1) % n) * n + ((x + n - 1) % n)];
    let k = 1.06 + (base.tone[i] - 0.5) * 0.06 + lit * 0.3;
    if (finish === "speckled" && base.height[i] + (base.tone[i] - 0.5) * 1.6 > 1.62) k *= 0.3;
    img.data[i * 4] = r * k;
    img.data[i * 4 + 1] = g * k;
    img.data[i * 4 + 2] = b * k;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  tiles.set(key, c);
  return c;
}

const tileUrls = new Map<string, string>();
/** The same picture as a CSS background. */
export function leatherCss(color: string, finish: Finish): string {
  const key = `${color}|${finish}`;
  let url = tileUrls.get(key);
  if (!url) tileUrls.set(key, (url = `url(${leatherTile(color, finish).toDataURL("image/jpeg", 0.85)})`));
  return url;
}
