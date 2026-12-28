// Hardware in the live 3D window, instanced: every placement of the same kind, size, leather
// thickness and role shares one geometry per finish, drawn as one InstancedMesh. A tote with
// thirty rivets, screws and feet costs a handful of draw calls instead of one per part.
//
// Two-layer fasteners are matched up on the first frame: the layer whose grain faces away from
// its partner shows the front (cap), the other shows the back (post, burr, washer) on its flesh
// side, so nothing is drawn sandwiched between the layers.

import * as THREE from "three";
import type { SimInfo } from "../simtypes";
import type { Material, Piece } from "../types";
import { colorFor, finishFor, surfaces } from "../textures";
import { partMaterial } from "../fittings";
import { strapFinish, type Metal } from "./metals";
import { barRadius, hardwareParts, PAIRED, webbingFold, wireAt, type Role } from "./models";
import { WindowZip } from "./windowzip";
import { restSurface } from "./surface";

type Hw = SimInfo["hardware"][number];
type At = (tri: number, bary: [number, number, number]) => { p: THREE.Vector3; n: THREE.Vector3 };

interface Item {
  hw: Hw;
  /** Model kind and size: set hardware, or a stand-in for a labelled fastener hole. */
  kind: string;
  size: number;
  t: number;
  role: Role;
  partner?: Hw;
  /** A ring or clasp that swings by itself: its place in the engine's list of them. */
  ring?: number;
  /** The other half of a fastener through two layers. */
  mate?: Item;
  webbing?: Material;
  /** Plain punched hole drawn as a dark disc on the grain. */
  hole: boolean;
}

interface Batch {
  mesh: THREE.InstancedMesh;
  items: number[];
}

const HOLE_MAT = new THREE.MeshStandardMaterial({ color: "#140c07", roughness: 0.95 });

/** A unit disc (radius 1) or a slot outline for a punched hole. */
const holeGeoCache = new Map<string, THREE.BufferGeometry>();
function holeGeometry(d: number, slot: number): THREE.BufferGeometry {
  const key = slot > d ? `${d.toFixed(2)}|${slot.toFixed(2)}` : "disc";
  let g = holeGeoCache.get(key);
  if (!g) {
    g = slot > d ? new THREE.CapsuleGeometry(d / 2, slot - d, 4, 12) : new THREE.CircleGeometry(1, 24);
    if (slot > d) {
      // Capsule is a solid along y; flatten it into a slot outline in the xy plane.
      g.scale(1, 1, 0.001);
    }
    holeGeoCache.set(key, g);
  }
  return g;
}

export class HardwareLayer {
  readonly group = new THREE.Group();
  private items: Item[] = [];
  private readonly zips: WindowZip[] = [];
  private batches: Batch[] = [];
  private ready = false;
  private readonly basis = new THREE.Matrix4();
  private readonly out = new THREE.Vector3();
  private readonly xdir = new THREE.Vector3();
  private readonly ydir = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private where: { kind: string; p: THREE.Vector3 }[] = [];

  constructor(info: SimInfo, private readonly metal: Metal, pieces: Piece[] = [], materials: Material[] = []) {
    const partners = new Map<number, Hw>();
    const straps = new Set<string>();
    for (const [ring, clasp] of info.strapLinks ?? []) {
      partners.set(ring, info.hardware[clasp]);
      partners.set(clasp, info.hardware[ring]);
      straps.add(info.hardware[clasp].pieceId);
    }
    const zips = info.hardware.filter((h) => h.kind === "zipper");
    for (const [index, hw] of info.hardware.entries()) {
      const piece = info.pieces.find((p) => p.id === hw.pieceId);
      const t = piece?.thicknessMm ?? 1.5;
      // The catalogue generates a matching slot for print. Its visible surface
      // is already supplied by the moving tape, never a second rigid capsule.
      if (!hw.kind && hw.slotMm && zips.some((z) => z.pieceId === hw.pieceId &&
        hw.slotMm === z.diameterMm + hw.diameterMm && z.at.tri === hw.at.tri &&
        z.at.bary.every((v, i) => v === hw.at.bary[i]))) continue;
      if (hw.kind === "zipper" && piece) {
        const notes = pieces.find((p) => p.id === hw.pieceId)?.notes ?? "";
        const description = hw.label + " " + notes;
        const zip = new WindowZip(info, hw, metal, info.suspended || /\b(coil|nylon)\b/i.test(description), /orange (pull|cord)/i.test(description));
        this.group.add(zip.group);
        this.zips.push(zip);
        continue;
      }
      if (hw.kind) {
        const ring = info.rings?.indexOf(index) ?? -1;
        const webbing = hw.kind === "swivel-clasp" ? materials.find((m) => m.id === piece?.materialId) : undefined;
        this.items.push({ hw, kind: hw.kind, size: hw.diameterMm, t, role: "single", hole: false, partner: partners.get(index), webbing, ring: ring < 0 ? undefined : ring });
      } else if (/rivet|snap|screw|stud|fasten/i.test(hw.label)) {
        // A hole the user labelled as a fastener: draw a matching fastener in it.
        const kind = /snap/i.test(hw.label) ? "snap-20" : /screw/i.test(hw.label) ? "chicago-screw" : "rivet-m";
        this.items.push({ hw, kind, size: THREE.MathUtils.clamp(hw.diameterMm * 2.2, 6, 15), t, role: "single", hole: false });
      } else {
        this.items.push({ hw, kind: "", size: hw.diameterMm, t, role: "single", hole: true });
      }
    }
    // Strap slides are placement marks in the pattern catalogue. A mark on
    // a doubled-back end consumes two lengths plus the bend around the eye.
    for (const id of straps) {
      const piece = info.pieces.find((p) => p.id === id);
      const strap = pieces.find((p) => p.id === id);
      const clasp = info.hardware.find((h) => h.pieceId === id && h.kind === "swivel-clasp");
      if (!piece || !strap || !clasp) continue;
      for (const m of strap.marks ?? []) {
        if (m.kind !== "text" || !/tri[- ]?glide/i.test(m.text ?? "")) continue;
        const surface = restSurface(info, piece);
        const p = new THREE.Vector3(m.center.x, m.center.y, 0);
        for (const [, index] of info.strapLinks ?? []) {
          const hook = info.hardware[index];
          if (hook.pieceId !== id) continue;
          const x = surface.position(hook.at).x;
          const run = Math.abs(p.x - x);
          if (run > 0 && run <= (strap.place?.tabMm ?? 0) + 0.01) {
            const bend = Math.PI * (barRadius(hook.kind, hook.diameterMm) + piece.thicknessMm / 2);
            p.x = x + Math.sign(p.x - x) * Math.max((run - bend) / 2, hook.diameterMm * 0.65);
            break;
          }
        }
        const at = surface.locate(p);
        const toward = surface.locate(p.setX(p.x + 3));
        if (!at || !toward) continue;
        const hw = { ...clasp, kind: "strap-slide", at, toward, label: m.text ?? "" };
        this.items.push({ hw, kind: hw.kind, size: hw.diameterMm, t: piece.thicknessMm, role: "single", hole: false });
      }
    }
    // Lets the dev gallery find hardware to aim the camera at.
    Object.defineProperty(this.group.userData, "locations", { get: () => this.where, enumerable: false });
  }

  /** Match two-layer fasteners up and make the instanced meshes (needs the first positions). */
  private build(at: At): void {
    const P = this.items.map((it) => at(it.hw.at.tri, it.hw.at.bary));
    this.items.forEach((it, i) => {
      if (it.hole || !PAIRED.has(it.kind)) return;
      let best = -1;
      let bd = Infinity;
      this.items.forEach((o, j) => {
        if (j === i || o.kind !== it.kind) return;
        const gap = P[j].p.clone().sub(P[i].p);
        const d = gap.length();
        // On one piece folded back on itself, the other half is across the leather, not beside it.
        if (o.hw.pieceId === it.hw.pieceId && Math.abs(gap.dot(P[i].n)) < 0.7 * d) return;
        if (d < bd) [best, bd] = [j, d];
      });
      if (best < 0 || bd > it.t + this.items[best].t + 4) return;
      // Grain normal is -n; the partner lies along it for the inner layer.
      const toward = P[best].p.clone().sub(P[i].p).dot(P[i].n.clone().negate());
      it.role = toward > 0 ? "inner" : "outer";
      it.mate = this.items[best];
    });
    const groups = new Map<string, number[]>();
    this.items.forEach((it, i) => {
      const key = it.hole ? `hole|${it.hw.diameterMm.toFixed(2)}|${(it.hw.slotMm ?? 0).toFixed(2)}` : `${it.kind}|${it.size.toFixed(1)}|${it.t.toFixed(2)}|${it.role}|${!!it.partner}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(i);
    });
    for (const [key, ids] of groups) {
      const first = this.items[ids[0]];
      if (first.hole) {
        const mesh = new THREE.InstancedMesh(holeGeometry(first.hw.diameterMm, first.hw.slotMm ?? 0), HOLE_MAT, ids.length);
        mesh.name = key;
        this.batches.push({ mesh, items: ids });
        this.group.add(mesh);
        continue;
      }
      const kind = first.partner ? (first.kind === "swivel-clasp" ? "linked-swivel" : "linked-d-ring") : first.kind;
      const coated = first.partner || kind === "strap-slide" ? strapFinish(this.metal) : undefined;
      for (const part of hardwareParts(kind, first.size, first.t, first.role)) {
        const mesh = new THREE.InstancedMesh(part.geo, coated ?? partMaterial(part.finish, this.metal), ids.length);
        mesh.name = key;
        mesh.castShadow = part.finish !== "dark" && part.finish !== "engrave";
        mesh.receiveShadow = true;
        this.batches.push({ mesh, items: ids });
        this.group.add(mesh);
      }
      if (kind === "linked-swivel" && first.webbing) {
        const mat = first.webbing;
        const cloth = surfaces(mat.color ?? colorFor(mat.kind, mat.name), finishFor(mat.kind, mat.name));
        const fold = webbingFold(first.size, first.t, cloth.tileMm);
        const mesh = new THREE.InstancedMesh(fold, cloth.grain, ids.length);
        mesh.castShadow = mesh.receiveShadow = true;
        this.batches.push({ mesh, items: ids });
        this.group.add(mesh);
      }
    }
    this.ready = true;
  }

  /** Follow the cloth: place every instance on its surface point. */
  update(at: At, swing?: ArrayLike<number>): void {
    for (const zip of this.zips) zip.update(at);
    if (!this.ready) this.build(at);
    const frames: THREE.Matrix4[] = this.items.map((it) => {
      const { p, n } = at(it.hw.at.tri, it.hw.at.bary);
      const half = it.t / 2;
      const m = new THREE.Matrix4();
      if (it.hole) {
        // Dark disc just above the grain face (grain is on the -n side).
        const r = (it.hw.slotMm ?? 0) > it.hw.diameterMm ? 1 : it.hw.diameterMm / 2;
        this.out.copy(n).negate();
        this.pos.copy(p).addScaledVector(n, -(half + 0.05));
        this.xdir.set(1, 0, 0);
        const ang = ((it.hw.angleDeg ?? 0) * Math.PI) / 180;
        // Slots run along their angle; the piece's x is not known here, so use the world x.
        this.xdir.applyAxisAngle(this.out, ang);
        this.xdir.addScaledVector(this.out, -this.xdir.dot(this.out));
        if (this.xdir.lengthSq() < 1e-8) this.xdir.set(0, 1, 0).addScaledVector(this.out, -this.out.y);
        this.xdir.normalize();
        this.ydir.crossVectors(this.out, this.xdir);
        // Capsules are built along y; turn them so the slot runs along x.
        this.basis.makeBasis(this.ydir.clone().negate(), this.xdir, this.out);
        this.quat.setFromRotationMatrix(this.basis);
        this.scl.set(r, r, 1);
        return m.compose(this.pos, this.quat, this.scl);
      }
      if (it.ring !== undefined && swing && swing.length >= it.ring * 7 + 7) {
        const k = it.ring * 7;
        this.pos.set(swing[k], swing[k + 1], swing[k + 2]);
        this.quat.set(swing[k + 4], swing[k + 5], swing[k + 6], swing[k + 3]);
        this.out.set(0, 0, 1).applyQuaternion(this.quat);
        this.pos.addScaledVector(this.out, -wireAt(it.kind, it.size));
        return m.compose(this.pos, this.quat, this.scl.set(1, 1, 1));
      }
      // Local +z out of the grain side, +x along the hardware's angle.
      this.out.copy(n).negate();
      if (it.mate) {
        // One post through both layers: both halves lie along the line between them.
        const post = p.clone().sub(at(it.mate.hw.at.tri, it.mate.hw.at.bary).p);
        const l = post.length();
        if (l > 0.5 && Math.abs(post.dot(n)) > 0.7 * l) this.out.copy(post).multiplyScalar(Math.sign(-post.dot(n)) / l);
      }
      if (it.partner) {
        // Linked fittings hinge at the bars caught in the two webbing folds.
        const other = it.partner.at;
        this.out.subVectors(at(other.tri, other.bary).p, p).normalize();
      }
      if (it.hw.toward) this.xdir.copy(at(it.hw.toward.tri, it.hw.toward.bary).p).sub(p);
      else this.xdir.set(1, 0, 0);
      if (it.partner && it.kind === "d-ring" && this.xdir.lengthSq() > 1e-8) {
        // The straight bar is trapped in the tab. A sideways pull moves the
        // clasp along the curved bow, while the ring pivots about the bar.
        this.xdir.normalize();
        this.out.addScaledVector(this.xdir, -this.xdir.dot(this.out));
        if (this.out.lengthSq() < 1e-8) this.out.copy(n).addScaledVector(this.xdir, -this.xdir.dot(n));
        this.out.normalize();
      }
      this.xdir.addScaledVector(this.out, -this.xdir.dot(this.out));
      if (this.xdir.lengthSq() < 1e-8) this.xdir.set(0, 1, 0).cross(this.out);
      if (this.xdir.lengthSq() < 1e-8) this.xdir.set(0, 0, 1).cross(this.out);
      this.xdir.normalize();
      this.ydir.crossVectors(this.out, this.xdir);
      this.pos.copy(p).addScaledVector(this.out, it.partner ? -barRadius(it.kind, it.size) : half);
      return m.makeBasis(this.xdir, this.ydir, this.out).setPosition(this.pos);
    });
    for (const b of this.batches) {
      b.items.forEach((i, k) => b.mesh.setMatrixAt(k, frames[i]));
      b.mesh.instanceMatrix.needsUpdate = true;
      b.mesh.computeBoundingSphere();
    }
    this.where = this.items.map((it, i) => ({ kind: it.kind, p: new THREE.Vector3().setFromMatrixPosition(frames[i]) }));
    for (const zip of this.zips) this.where.push({ kind: "zipper", p: zip.centre });
  }

  /** Instanced meshes do not own their geometry or materials (both are shared caches). */
  dispose(): void {
    for (const zip of this.zips) zip.dispose();
    for (const b of this.batches) b.mesh.dispose();
    this.group.clear();
  }
}
