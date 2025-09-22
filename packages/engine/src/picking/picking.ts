import { mat4 } from "gl-matrix";
import type { Block, BlockAccessor, Ray } from "@ugc/voxels";
import { ddaCoarse, ddaMicro } from "@ugc/voxels";

export type PickResult =
  | { type: "coarse"; block: [number, number, number]; face: "px" | "nx" | "py" | "ny" | "pz" | "nz" }
  | { type: "micro"; block: [number, number, number]; cell: number; localFace: "px" | "nx" | "py" | "ny" | "pz" | "nz" }
  | null;

export interface PickingDependencies {
  viewMatrix: mat4;
  projectionMatrix: mat4;
  blockAccessor?: BlockAccessor | null;
  resolveMicro?: ((handle: unknown) => { getMaterialAt(index: number): number | null } | null) | null;
}

export function pickFromNdc(
  deps: PickingDependencies,
  ndcX: number,
  ndcY: number
): PickResult {
  const { viewMatrix, projectionMatrix, blockAccessor, resolveMicro } = deps;
  const invVP = mat4.invert(mat4.create(), mat4.multiply(mat4.create(), projectionMatrix, viewMatrix));
  if (!invVP) return null;

  const near = unproject(ndcX, ndcY, 0, invVP);
  const far = unproject(ndcX, ndcY, 1, invVP);
  const dir = [far[0] - near[0], far[1] - near[1], far[2] - near[2]] as [number, number, number];
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const ray: Ray = { origin: [near[0], near[1], near[2]], direction: [dir[0] / len, dir[1] / len, dir[2] / len] };

  if (!blockAccessor) {
    return null;
  }
  const hit = ddaCoarse(ray, blockAccessor);
  if (!hit) return null;

  const blockCoords = hit.block;
  const block = blockAccessor(blockCoords[0], blockCoords[1], blockCoords[2]) as Block;
  if (block && (block as any).kind === "micro" && resolveMicro) {
    const mc = resolveMicro((block as any).handle);
    if (mc) {
      // Compute point just inside the hit face of the block
      const face = (hit as any).face as "px" | "nx" | "py" | "ny" | "pz" | "nz";
      const axis = face[1] === "x" ? 0 : face[1] === "y" ? 1 : 2;
      const sign = face[0] === "p" ? 1 : -1;
      const plane = (sign > 0 ? blockCoords[axis] + 1 : blockCoords[axis]);
      const o = ray.origin;
      const d = ray.direction;
      const da = d[axis] || 1e-6;
      const tFace = (plane - o[axis]) / da;
      const inside: [number, number, number] = [o[0] + d[0] * tFace, o[1] + d[1] * tFace, o[2] + d[2] * tFace];
      inside[axis] -= sign * 1e-4;
      const microHit = ddaMicro({ origin: inside, direction: d }, blockCoords, (i) => mc.getMaterialAt(i) != null);
      if (microHit) {
        return { type: "micro", block: blockCoords, cell: microHit.cell, localFace: microHit.localFace };
      }
    }
  }
  return { type: "coarse", block: blockCoords, face: hit.face };
}

function unproject(x: number, y: number, z: number, invVP: mat4): [number, number, number] {
  const v = [x, y, z, 1] as const;
  const out = [
    invVP[0] * v[0] + invVP[4] * v[1] + invVP[8] * v[2] + invVP[12] * v[3],
    invVP[1] * v[0] + invVP[5] * v[1] + invVP[9] * v[2] + invVP[13] * v[3],
    invVP[2] * v[0] + invVP[6] * v[1] + invVP[10] * v[2] + invVP[14] * v[3],
    invVP[3] * v[0] + invVP[7] * v[1] + invVP[11] * v[2] + invVP[15] * v[3],
  ] as unknown as Float32Array;
  const w = out[3] || 1;
  return [out[0] / w, out[1] / w, out[2] / w];
}


