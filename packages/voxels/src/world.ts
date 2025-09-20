import { MicroContainer } from "./micro-container";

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

export function setSolid(chunk: Chunk, x: number, y: number, z: number, materialId: number) {
  const idx = index3D(x, y, z, chunk.size);
  chunk.blocks[idx] = { kind: "solid", materialId };
}

export function ensureMicro(chunk: Chunk, x: number, y: number, z: number): number {
  const idx = index3D(x, y, z, chunk.size);
  const current = chunk.blocks[idx];
  if (current.kind === "micro") return current.handle;
  const handle = chunk.microPool.push(new MicroContainer()) - 1;
  chunk.blocks[idx] = { kind: "micro", handle };
  return handle;
}

export function getBlock(chunk: Chunk, x: number, y: number, z: number): BlockType {
  if (x < 0 || y < 0 || z < 0 || x >= chunk.size || y >= chunk.size || z >= chunk.size) return { kind: "air" };
  return chunk.blocks[index3D(x, y, z, chunk.size)];
}

export function resolveMicro(chunk: Chunk, handle: number): MicroContainer | undefined {
  return chunk.microPool[handle];
}


