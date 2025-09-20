import { MICRO_RES } from "@ugc/types";
import { microIndex, type Block } from "@ugc/voxels";

export type BlockAccessor = (bx: number, by: number, bz: number) => Block;
export type ResolveMicro = ((handle: number) => { getMaterialAt: (idx: number) => number | null } | undefined) | null;

export function sampleNeighborMaterial(
  blockAccessor: BlockAccessor | null,
  resolveMicro: ResolveMicro,
  block: [number, number, number],
  x: number,
  y: number,
  z: number
): number {
  if (!blockAccessor) return 0;
  let bx = block[0], by = block[1], bz = block[2];
  let lx = x, ly = y, lz = z;
  if (x < 0) { bx -= 1; lx = MICRO_RES - 1; }
  else if (x >= MICRO_RES) { bx += 1; lx = 0; }
  if (y < 0) { by -= 1; ly = MICRO_RES - 1; }
  else if (y >= MICRO_RES) { by += 1; ly = 0; }
  if (z < 0) { bz -= 1; lz = MICRO_RES - 1; }
  else if (z >= MICRO_RES) { bz += 1; lz = 0; }

  const neighbor = blockAccessor(bx, by, bz) as Block;
  if (!neighbor) return 0;
  if ((neighbor as any).kind === "solid") return (neighbor as any).materialId as number;
  if ((neighbor as any).kind === "micro" && resolveMicro) {
    const mc = resolveMicro((neighbor as any).handle as number);
    if (mc) {
      return mc.getMaterialAt(microIndex(lx, ly, lz)) ?? 0;
    }
  }
  return 0;
}

export function sampleNeighborFilled(
  blockAccessor: BlockAccessor | null,
  resolveMicro: ResolveMicro,
  block: [number, number, number],
  x: number,
  y: number,
  z: number
): boolean {
  return sampleNeighborMaterial(blockAccessor, resolveMicro, block, x, y, z) !== 0;
}


