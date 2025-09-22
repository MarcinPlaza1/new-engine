import { MICRO_RES } from "@ugc/types";

export type Face = "px" | "nx" | "py" | "ny" | "pz" | "nz";

export interface EditingCallbacks {
  setSolid?: (x: number, y: number, z: number, materialId: number) => void;
  setAir?: (x: number, y: number, z: number) => void;
  ensureMicro?: (x: number, y: number, z: number) => number | null;
  setMicroCell?: (x: number, y: number, z: number, mx: number, my: number, mz: number, materialId: number) => void;
  clearMicroCell?: (x: number, y: number, z: number, mx: number, my: number, mz: number) => void;
  collapseMicroIfUniform?: (x: number, y: number, z: number) => void;
}

export type RequestRebuildFn = (block: [number, number, number]) => void;
export type RebuildCoarsePhysicsFn = (block: [number, number, number]) => void;

export function placeBlockAdjacent(
  hit: { block: [number, number, number]; face: Face },
  materialId: number,
  callbacks: EditingCallbacks,
  requestRebuild: RequestRebuildFn,
) {
  const [x, y, z] = hit.block;
  const d: [number, number, number] =
    hit.face === "px" ? [1, 0, 0] :
    hit.face === "nx" ? [-1, 0, 0] :
    hit.face === "py" ? [0, 1, 0] :
    hit.face === "ny" ? [0, -1, 0] :
    hit.face === "pz" ? [0, 0, 1] : [0, 0, -1];
  const tx = x + d[0], ty = y + d[1], tz = z + d[2];
  callbacks.setSolid?.(tx, ty, tz, materialId);
  requestRebuild([x, y, z]);
  requestRebuild([tx, ty, tz]);
}

export function removeBlockAt(
  block: [number, number, number],
  callbacks: EditingCallbacks,
  requestRebuild: RequestRebuildFn,
  rebuildCoarsePhysicsAroundBlock?: RebuildCoarsePhysicsFn,
  physicsEnabled?: boolean
) {
  callbacks.setAir?.(block[0], block[1], block[2]);
  requestRebuild(block);
  if (physicsEnabled && rebuildCoarsePhysicsAroundBlock) {
    rebuildCoarsePhysicsAroundBlock(block);
  }
}

export function paintMicroCell(
  block: [number, number, number],
  cell: number,
  materialId: number,
  callbacks: EditingCallbacks,
  requestRebuild: RequestRebuildFn,
) {
  const mx = cell % MICRO_RES;
  const my = Math.floor(cell / MICRO_RES) % MICRO_RES;
  const mz = Math.floor(cell / (MICRO_RES * MICRO_RES));
  const handle = callbacks.ensureMicro?.(block[0], block[1], block[2]);
  if (handle == null) return;
  callbacks.setMicroCell?.(block[0], block[1], block[2], mx, my, mz, materialId);
  requestRebuild(block);
}

export function eraseMicroCell(
  block: [number, number, number],
  cell: number,
  callbacks: EditingCallbacks,
  requestRebuild: RequestRebuildFn,
) {
  const mx = cell % MICRO_RES;
  const my = Math.floor(cell / MICRO_RES) % MICRO_RES;
  const mz = Math.floor(cell / (MICRO_RES * MICRO_RES));
  callbacks.clearMicroCell?.(block[0], block[1], block[2], mx, my, mz);
  requestRebuild(block);
}

export function collapseMicroIfUniformAt(
  block: [number, number, number],
  callbacks: EditingCallbacks,
  requestRebuild: RequestRebuildFn,
) {
  callbacks.collapseMicroIfUniform?.(block[0], block[1], block[2]);
  requestRebuild(block);
}


