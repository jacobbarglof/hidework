// A zipper in a cut window is flexible. Bind the chain once, in flat pattern
// space, and drive both the tape and the teeth from the deformed panel.
import * as THREE from "three";
import type { SimInfo, SurfacePoint } from "../simtypes";
import { metalFinish, strapFinish, tape, type Metal } from "./metals";
import { zipperSlider, zipperTooth } from "./models";
import { roundBox } from "./shapes";
import { restSurface } from "./surface";

type Hardware = SimInfo["hardware"][number];
type Sample = (tri: number, bary: SurfacePoint["bary"]) => { p: THREE.Vector3; n: THREE.Vector3 };

/** Find the chain's stations only among triangles of its own pattern piece. */
function stations(info: SimInfo, piece: SimInfo["pieces"][number], hw: Hardware, count: number): SurfacePoint[] {
  const surface = restSurface(info, piece);
  const centre = surface.position(hw.at);
  const angle = THREE.MathUtils.degToRad(hw.angleDeg);
  const axis = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
  return Array.from({ length: count }, (_, i) => {
    const p = centre.clone().addScaledVector(axis, (i / (count - 1) - 0.5) * hw.diameterMm);
    return surface.locate(p) ?? hw.at;
  });
}

const nylon = new THREE.MeshStandardMaterial({ color: "#24252a", roughness: 0.58 });
const orange = new THREE.MeshStandardMaterial({ color: "#ee4505", roughness: 0.82 });
const stop = roundBox(2.5, 5.5, 1.65, 0.32).translate(0, 0, -0.825);
let cord: THREE.TubeGeometry | undefined;

/** A short doubled pull cord passed through the slider tab. */
function pullCord(): THREE.TubeGeometry {
  if (cord) return cord;
  const points = [[-8, 0, 0], [-10, 0, 2.8], [-18, -0.6, 4.3], [-30, -3.1, 7],
    [-35, 0, 5], [-30, 3.1, 3], [-18, 1.3, 2.8], [-17, 0, 0.2]];
  const path = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), true);
  cord = new THREE.TubeGeometry(path, 52, 1.08, 8, true);
  return cord;
}

export class WindowZip {
  readonly group = new THREE.Group();
  readonly centre = new THREE.Vector3();
  private readonly anchors: SurfacePoint[];
  private readonly ribbon = new THREE.BufferGeometry();
  private readonly teeth: THREE.InstancedMesh;
  private readonly slider = new THREE.Group();
  private readonly end: THREE.Mesh;
  private readonly lift: number;

  constructor(info: SimInfo, hw: Hardware, metal: Metal, coil: boolean, withCord: boolean) {
    const piece = info.pieces.find((p) => p.id === hw.pieceId)!;
    this.lift = piece.thicknessMm / 2 + 0.25;
    const count = THREE.MathUtils.clamp(Math.round(hw.diameterMm / 0.95), 2, 4096);
    this.anchors = stations(info, piece, hw, count);
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < count; i++) {
      const u = hw.diameterMm * i / (count - 1);
      uv.push(u, 0, u, 8);
      const k = i * 2;
      if (i) index.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
    }
    for (const key of ["position", "normal"]) {
      this.ribbon.setAttribute(key, new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage));
    }
    this.ribbon.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    this.ribbon.setIndex(index);
    const band = new THREE.Mesh(this.ribbon, tape());
    band.receiveShadow = true;
    const finish = coil ? "black" : metal;
    const hardware = coil ? strapFinish("black")! : metalFinish(finish, "polished");
    this.teeth = new THREE.InstancedMesh(zipperTooth(), coil ? nylon : hardware, count);
    this.teeth.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const part of zipperSlider()) {
      this.slider.add(new THREE.Mesh(part.geo, hardware));
    }
    if (withCord) this.slider.add(new THREE.Mesh(pullCord(), orange));
    this.end = new THREE.Mesh(stop, coil ? nylon : hardware);
    this.group.add(band, this.teeth, this.slider, this.end);
  }

  update(at: Sample): void {
    const samples = this.anchors.map(({ tri, bary }) => at(tri, bary));
    const last = samples.length - 1;
    const position = this.ribbon.getAttribute("position");
    const normal = this.ribbon.getAttribute("normal");
    const basis = new THREE.Matrix4();
    const x = new THREE.Vector3(), y = new THREE.Vector3(), out = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= last; i++) {
      const { p, n } = samples[i];
      // Grain is on -n. Use the local tangent so a curved/rotated window has
      // a continuous frame, even on a vertical section of the gusset.
      out.copy(n).negate();
      x.subVectors(samples[Math.min(last, i + 1)].p, samples[Math.max(0, i - 1)].p);
      y.crossVectors(out, x).normalize();
      x.crossVectors(y, out);
      const centre = v.copy(p).addScaledVector(out, this.lift);
      if (i === Math.floor(last / 2)) this.centre.copy(centre);
      for (let j = 0; j <= 1; j++) {
        const d = j ? 4 : -4;
        position.setXYZ(2 * i + j, centre.x + d * y.x, centre.y + d * y.y, centre.z + d * y.z);
        normal.setXYZ(2 * i + j, out.x, out.y, out.z);
      }
      basis.makeBasis(x, y, out);
      if (i === Math.min(Math.floor(last / 2), 7)) {
        this.slider.position.copy(centre).addScaledVector(out, 1.3);
        this.slider.quaternion.setFromRotationMatrix(basis);
      }
      if (i === last) {
        this.end.position.copy(centre).addScaledVector(out, 0.72);
        this.end.quaternion.setFromRotationMatrix(basis);
      }
      if (i % 2) basis.makeBasis(x.negate(), y.negate(), out);
      this.teeth.setMatrixAt(i, basis.setPosition(centre.addScaledVector(y, -0.6)));
    }
    position.needsUpdate = normal.needsUpdate = this.teeth.instanceMatrix.needsUpdate = true;
    this.ribbon.computeBoundingSphere();
    this.teeth.computeBoundingSphere();
  }

  dispose(): void {
    this.ribbon.dispose();
    this.teeth.dispose();
  }
}
