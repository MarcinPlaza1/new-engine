import { MicroContainer, microIndex } from "./micro-container";

export type BlockType =
  | { kind: "air" }
  | { kind: "solid"; materialId: number }
  | { kind: "micro"; handle: number };

export interface Chunk {
  size: number; // 32
  blocks: BlockType[]; // length size^3
  microPool: MicroContainer[]; // handles are indices into this array
}

export function createChunk(size = 32): Chunk {
  return { size, blocks: new Array(size * size * size).fill({ kind: "air" }), microPool: [] };
}

export function index3D(x: number, y: number, z: number, size: number): number {
  return x + y * size + z * size * size;
}

export function inBounds(chunk: Chunk, x: number, y: number, z: number): boolean {
  return x >= 0 && y >= 0 && z >= 0 && x < chunk.size && y < chunk.size && z < chunk.size;
}

export function setSolid(chunk: Chunk, x: number, y: number, z: number, materialId: number) {
  if (!inBounds(chunk, x, y, z)) return;
  const idx = index3D(x, y, z, chunk.size);
  chunk.blocks[idx] = { kind: "solid", materialId };
}

/**
 * Ensures that the block at (x,y,z) is a micro block and returns its handle.
 * If the previous block was solid and preserveSolidAsUniform=true (default),
 * the created micro container is filled uniformly with that material.
 */
export function ensureMicro(
  chunk: Chunk,
  x: number,
  y: number,
  z: number,
  preserveSolidAsUniform: boolean = true
): number {
  if (!inBounds(chunk, x, y, z)) return -1;
  const idx = index3D(x, y, z, chunk.size);
  const current = chunk.blocks[idx];
  if (current.kind === "micro") return current.handle;
  const prevSolidMaterial = current.kind === "solid" ? current.materialId : null;
  const handle = chunk.microPool.push(new MicroContainer()) - 1;
  chunk.blocks[idx] = { kind: "micro", handle };
  if (preserveSolidAsUniform && prevSolidMaterial != null) {
    const mc = chunk.microPool[handle];
    fillMicroUniform(mc, prevSolidMaterial);
  }
  return handle;
}

export function getBlock(chunk: Chunk, x: number, y: number, z: number): BlockType {
  if (x < 0 || y < 0 || z < 0 || x >= chunk.size || y >= chunk.size || z >= chunk.size) return { kind: "air" };
  return chunk.blocks[index3D(x, y, z, chunk.size)];
}

export function resolveMicro(chunk: Chunk, handle: number): MicroContainer | undefined {
  return chunk.microPool[handle];
}

export function getMicroContainer(chunk: Chunk, x: number, y: number, z: number): MicroContainer | undefined {
  if (!inBounds(chunk, x, y, z)) return undefined;
  const b = getBlock(chunk, x, y, z);
  if (b.kind !== "micro") return undefined;
  return resolveMicro(chunk, b.handle);
}

export function setAir(chunk: Chunk, x: number, y: number, z: number) {
  if (!inBounds(chunk, x, y, z)) return;
  const idx = index3D(x, y, z, chunk.size);
  chunk.blocks[idx] = { kind: "air" };
}

export function setBlock(chunk: Chunk, x: number, y: number, z: number, block: BlockType) {
  if (!inBounds(chunk, x, y, z)) return;
  const idx = index3D(x, y, z, chunk.size);
  chunk.blocks[idx] = block;
}

export function setMicroCell(chunk: Chunk, x: number, y: number, z: number, mx: number, my: number, mz: number, materialId: number) {
  const mc = getMicroContainer(chunk, x, y, z);
  if (!mc) return;
  mc.setCell(microIndex(mx, my, mz), materialId);
}

export function clearMicroCell(chunk: Chunk, x: number, y: number, z: number, mx: number, my: number, mz: number) {
  const mc = getMicroContainer(chunk, x, y, z);
  if (!mc) return;
  mc.clearCell(microIndex(mx, my, mz));
}

export function fillMicroUniform(mc: MicroContainer, materialId: number) {
  // Fill all 8x8x8 cells with materialId
  for (let z = 0; z < 8; z++) {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        mc.setCell(microIndex(x, y, z), materialId);
      }
    }
  }
}

/**
 * If a micro block at (x,y,z) is uniform (single material) or empty,
 * collapses it back to a coarse block (solid or air). Returns true if collapsed.
 */
export function collapseMicroIfUniform(chunk: Chunk, x: number, y: number, z: number): boolean {
  const b = getBlock(chunk, x, y, z);
  if (b.kind !== "micro") return false;
  const mc = resolveMicro(chunk, b.handle);
  if (!mc) return false;
  const uniform = mc.getUniformMaterial();
  if (uniform != null) {
    setSolid(chunk, x, y, z, uniform);
    return true;
  }
  if (mc.getFilledCount() === 0) {
    setAir(chunk, x, y, z);
    return true;
  }
  return false;
}


