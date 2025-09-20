export type MaterialId = number; // uint16 in practice

export const MICRO_RES = 8 as const;
export const MICRO_CELL_COUNT = MICRO_RES * MICRO_RES * MICRO_RES; // 512

export type MicroCellIndex = number; // 0..511

export type Vec3i = [number, number, number];

export type Face = "px" | "nx" | "py" | "ny" | "pz" | "nz";

export interface AirBlock {
  kind: "air";
}

export interface SolidBlock {
  kind: "solid";
  materialId: MaterialId;
}

export type MicroHandle = number; // resolved by the voxels runtime/pool

export interface MicroBlock {
  kind: "micro";
  handle: MicroHandle;
}

export type Block = AirBlock | SolidBlock | MicroBlock;

export interface CoarseHit {
  type: "coarse";
  block: Vec3i;
  face: Face;
  t: number; // distance along the ray
}

export interface MicroHit {
  type: "micro";
  block: Vec3i;
  cell: MicroCellIndex;
  localFace: Face;
  t: number; // distance along the ray
}

export type RayHit = CoarseHit | MicroHit | null;

export type BlockAccessor = (x: number, y: number, z: number) => Block;
export type MicroResolver = (handle: MicroHandle) => unknown; // implementation-specific in @ugc/voxels

export interface MicroSerialized {
  occupancy32: Uint32Array; // length 16 (16 * 32 = 512 bits)
  palette: Uint16Array; // up to 16 entries (material ids)
  indicesNibbles: Uint8Array; // ceil(filledCount/2) bytes, packed 4-bit indices
}


