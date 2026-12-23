// Map local pattern millimetres to the same triangle/barycentric references
// the simulator uses for attachments. Called at mesh build, never per frame.
import * as THREE from "three";
import type { SimInfo, SurfacePoint } from "../simtypes";

export function restSurface(info: SimInfo, piece: SimInfo["pieces"][number]) {
  const { rest, indices } = info;
  const vertex = (k: number) => new THREE.Vector3(rest[2 * indices[k]], rest[2 * indices[k] + 1], 0);
  const tris: THREE.Triangle[] = [];
  for (let k = piece.indexStart; k < piece.indexStart + piece.indexCount; k += 3) {
    tris.push(new THREE.Triangle(vertex(k), vertex(k + 1), vertex(k + 2)));
  }
  const weights = new THREE.Vector3();
  return {
    position(sp: SurfacePoint): THREE.Vector3 {
      const centre = new THREE.Vector3();
      sp.bary.forEach((b, i) => centre.addScaledVector(vertex(3 * sp.tri + i), b));
      return centre;
    },
    locate(p: THREE.Vector3): SurfacePoint | undefined {
      let best: SurfacePoint | undefined;
      let distance = Infinity;
      for (let k = 0; k < tris.length; k++) {
        if (!tris[k].getBarycoord(p, weights)) continue;
        // Match the solver's nearest-triangle fallback on a trimmed boundary.
        const outside = Math.max(0, -weights.x, -weights.y, -weights.z);
        if (outside < distance) {
          distance = outside;
          best = { tri: piece.indexStart / 3 + k, bary: [weights.x, weights.y, weights.z] };
          if (outside < 1e-6) break;
        }
      }
      return best;
    },
  };
}
