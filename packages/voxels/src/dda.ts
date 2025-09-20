export type Vec3i = [number, number, number];
export type Face = "px" | "nx" | "py" | "ny" | "pz" | "nz";
export interface AirBlock { kind: "air" }
export interface SolidBlock { kind: "solid"; materialId: number }
export interface MicroBlock { kind: "micro"; handle: number }
export type Block = AirBlock | SolidBlock | MicroBlock;
export type BlockAccessor = (x: number, y: number, z: number) => Block;
export interface CoarseHit { type: "coarse"; block: Vec3i; face: Face; t: number }
export interface MicroHit { type: "micro"; block: Vec3i; cell: number; localFace: Face; t: number }
export type RayHit = CoarseHit | MicroHit | null;
const MICRO_RES = 8;

export interface Ray {
  origin: [number, number, number];
  direction: [number, number, number];
  tMin?: number;
  tMax?: number;
}

export function ddaCoarse(ray: Ray, getBlock: BlockAccessor): CoarseHit | null {
  const tMin = ray.tMin ?? 0;
  const tMax = ray.tMax ?? 1e6;
  const ox = ray.origin[0];
  const oy = ray.origin[1];
  const oz = ray.origin[2];
  const dx = ray.direction[0];
  const dy = ray.direction[1];
  const dz = ray.direction[2];

  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const nextBoundary = (p: number, step: number): number => (step > 0 ? Math.floor(p) + 1 : Math.floor(p));
  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Number.POSITIVE_INFINITY;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Number.POSITIVE_INFINITY;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Number.POSITIVE_INFINITY;

  let tMaxX = stepX !== 0 ? (nextBoundary(ox, stepX) - ox) / dx : Number.POSITIVE_INFINITY;
  let tMaxY = stepY !== 0 ? (nextBoundary(oy, stepY) - oy) / dy : Number.POSITIVE_INFINITY;
  let tMaxZ = stepZ !== 0 ? (nextBoundary(oz, stepZ) - oz) / dz : Number.POSITIVE_INFINITY;

  let lastFace: "px" | "nx" | "py" | "ny" | "pz" | "nz" = "px";

  // Advance along the grid to reach tMin if needed
  if (tMin > 0) {
    let t = 0;
    while (t < tMin) {
      if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
        x += stepX;
        if (tMaxX > tMax) return null;
        t = tMaxX;
        tMaxX += tDeltaX;
      } else if (tMaxY <= tMaxZ) {
        y += stepY;
        if (tMaxY > tMax) return null;
        t = tMaxY;
        tMaxY += tDeltaY;
      } else {
        z += stepZ;
        if (tMaxZ > tMax) return null;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
      }
    }
  }

  while (true) {
    const block = getBlock(x, y, z);
    if (block && block.kind !== "air") {
      return { type: "coarse", block: [x, y, z], face: lastFace, t: Math.min(tMaxX, tMaxY, tMaxZ) };
    }
    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        lastFace = stepX > 0 ? "nx" : "px";
        if (tMaxX > tMax) break;
        tMaxX += tDeltaX;
      } else {
        z += stepZ;
        lastFace = stepZ > 0 ? "nz" : "pz";
        if (tMaxZ > tMax) break;
        tMaxZ += tDeltaZ;
      }
    } else {
      if (tMaxY < tMaxZ) {
        y += stepY;
        lastFace = stepY > 0 ? "ny" : "py";
        if (tMaxY > tMax) break;
        tMaxY += tDeltaY;
      } else {
        z += stepZ;
        lastFace = stepZ > 0 ? "nz" : "pz";
        if (tMaxZ > tMax) break;
        tMaxZ += tDeltaZ;
      }
    }
    if (!Number.isFinite(tMaxX) && !Number.isFinite(tMaxY) && !Number.isFinite(tMaxZ)) break;
  }
  return null;
}

export function ddaMicro(
  ray: Ray,
  block: Vec3i,
  isFilled: (localIndex: number) => boolean
): MicroHit | null {
  // Transform ray into block-local [0,1)^3 then scale by MICRO_RES
  const origin = [ray.origin[0] - block[0], ray.origin[1] - block[1], ray.origin[2] - block[2]] as const;
  const dir = ray.direction;
  const ox = origin[0] * MICRO_RES;
  const oy = origin[1] * MICRO_RES;
  const oz = origin[2] * MICRO_RES;
  const dx = dir[0] * MICRO_RES;
  const dy = dir[1] * MICRO_RES;
  const dz = dir[2] * MICRO_RES;

  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const nextBoundary = (p: number, step: number): number => (step > 0 ? Math.floor(p) + 1 : Math.floor(p));
  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Number.POSITIVE_INFINITY;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Number.POSITIVE_INFINITY;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Number.POSITIVE_INFINITY;

  let tMaxX = stepX !== 0 ? (nextBoundary(ox, stepX) - ox) / dx : Number.POSITIVE_INFINITY;
  let tMaxY = stepY !== 0 ? (nextBoundary(oy, stepY) - oy) / dy : Number.POSITIVE_INFINITY;
  let tMaxZ = stepZ !== 0 ? (nextBoundary(oz, stepZ) - oz) / dz : Number.POSITIVE_INFINITY;

  let lastFace: "px" | "nx" | "py" | "ny" | "pz" | "nz" = "px";

  while (x >= 0 && x < MICRO_RES && y >= 0 && y < MICRO_RES && z >= 0 && z < MICRO_RES) {
    const localIndex = x + y * MICRO_RES + z * MICRO_RES * MICRO_RES;
    if (isFilled(localIndex)) {
      return { type: "micro", block, cell: localIndex, localFace: lastFace, t: Math.min(tMaxX, tMaxY, tMaxZ) };
    }
    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        lastFace = stepX > 0 ? "nx" : "px";
        tMaxX += tDeltaX;
      } else {
        z += stepZ;
        lastFace = stepZ > 0 ? "nz" : "pz";
        tMaxZ += tDeltaZ;
      }
    } else {
      if (tMaxY < tMaxZ) {
        y += stepY;
        lastFace = stepY > 0 ? "ny" : "py";
        tMaxY += tDeltaY;
      } else {
        z += stepZ;
        lastFace = stepZ > 0 ? "nz" : "pz";
        tMaxZ += tDeltaZ;
      }
    }
  }
  return null;
}


