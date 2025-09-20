import { MicroContainer } from "./micro-container";
import { type Chunk, createChunk, ensureMicro } from "./world";

// Format:
// [64 bytes] occupancy bitset (16 * u32 little-endian)
// [1 byte] paletteCount (0..16)
// [paletteCount * 2 bytes] palette entries (uint16 LE)
// [N bytes] packed 4-bit indices for each occupied cell in rank order, ceil(filled/2)

export function encodeMicro(mc: MicroContainer): Uint8Array {
  const filled = mc.getFilledCount();
  const paletteCount = Math.min(mc.getPaletteCount(), 16);
  const bytes = 64 + 1 + paletteCount * 2 + Math.ceil(filled / 2);
  const out = new Uint8Array(bytes);
  const view = new DataView(out.buffer);
  // occupancy (we don't have direct getter for all words, use getOccupancyWord)
  for (let i = 0; i < 16; i++) view.setUint32(i * 4, mc.getOccupancyWord(i), true);
  out[64] = paletteCount;
  let offset = 65;
  // palette
  for (let i = 0; i < paletteCount; i++) view.setUint16(offset + i * 2, (mc as any).palette?.[i] ?? 0, true);
  offset += paletteCount * 2;
  // indices: rebuild by scanning set bits and reading palette index via material->palette mapping.
  let nibbleIndex = 0;
  let currentByte = 0;
  for (let idx = 0, rank = 0; idx < 512; idx++) {
    if (mc.getMaterialAt(idx) != null) {
      // Find palette index for this material; for simplicity, remap on read by first matching value in palette snapshot
      const mat = mc.getMaterialAt(idx)!;
      const p = findPaletteIndex(mc, mat);
      if ((nibbleIndex & 1) === 0) {
        currentByte = p & 0x0f;
      } else {
        currentByte |= (p & 0x0f) << 4;
        out[offset++] = currentByte;
      }
      nibbleIndex++;
    }
  }
  if ((nibbleIndex & 1) === 1) {
    out[offset++] = currentByte; // last half-filled byte
  }
  return out;
}

export function decodeMicro(data: Uint8Array): MicroContainer {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mc = new MicroContainer();
  // Prepare snapshot-like structures
  const occupancy32 = new Uint32Array(16);
  for (let i = 0; i < 16; i++) occupancy32[i] = view.getUint32(i * 4, true);
  const paletteCount = data[64];
  const palette = new Uint16Array(paletteCount);
  let offset = 65;
  for (let i = 0; i < paletteCount; i++) palette[i] = view.getUint16(offset + i * 2, true);
  offset += paletteCount * 2;
  // Recreate by iterating set bits and reading packed nibble
  let nibbleIndex = 0;
  const getNibble = () => {
    const byte = data[offset + (nibbleIndex >> 1)] ?? 0;
    return (nibbleIndex & 1) === 0 ? (byte & 0x0f) : ((byte >> 4) & 0x0f);
  };

  for (let idx = 0; idx < 512; idx++) {
    const word = idx >>> 5;
    const bit = idx & 31;
    if ((occupancy32[word] & (1 << bit)) !== 0) {
      const p = getNibble();
      nibbleIndex++;
      const mat = palette[p] ?? 0;
      mc.setCell(idx, mat);
    }
  }
  return mc;
}

function findPaletteIndex(mc: MicroContainer, materialId: number): number {
  const count = mc.getPaletteCount();
  for (let i = 0; i < count; i++) {
    if (((mc as any).palette?.[i] ?? null) === materialId) return i;
  }
  return 0;
}

// Chunk serialization (binary)
// Header: magic 'VXCH' (4B), version u16 (1), size u16, reserved u32 (0)
// Blocks: for i in 0..size^3-1: type u8 (0 air,1 solid,2 micro)
//   if solid: materialId u16
//   if micro: microLen u32, microBytes

export function encodeChunk(chunk: Chunk): Uint8Array {
  const { size, blocks } = chunk;
  // Precompute total size
  let total = 4 + 2 + 2 + 4; // header
  for (const b of blocks) {
    total += 1;
    if (b.kind === "solid") total += 2;
    else if (b.kind === "micro") {
      const mc = chunk.microPool[b.handle];
      const micro = encodeMicro(mc);
      total += 4 + micro.byteLength;
    }
  }
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  // header
  out.set([0x56, 0x58, 0x43, 0x48], 0); // 'VXCH'
  view.setUint16(4, 1, true);
  view.setUint16(6, size, true);
  view.setUint32(8, 0, true);
  let offset = 12;
  // blocks
  for (const b of blocks) {
    if (b.kind === "air") {
      out[offset++] = 0;
    } else if (b.kind === "solid") {
      out[offset++] = 1;
      view.setUint16(offset, b.materialId, true); offset += 2;
    } else { // micro
      out[offset++] = 2;
      const mc = chunk.microPool[b.handle];
      const micro = encodeMicro(mc);
      view.setUint32(offset, micro.byteLength, true); offset += 4;
      out.set(micro, offset); offset += micro.byteLength;
    }
  }
  return out;
}

export function decodeChunk(data: Uint8Array): Chunk {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data[0] !== 0x56 || data[1] !== 0x58 || data[2] !== 0x43 || data[3] !== 0x48) {
    throw new Error("Invalid chunk magic");
  }
  const version = view.getUint16(4, true);
  if (version !== 1) throw new Error("Unsupported chunk version");
  const size = view.getUint16(6, true);
  let offset = 12;
  const chunk = createChunk(size);
  for (let i = 0; i < size * size * size; i++) {
    const type = data[offset++];
    if (type === 0) {
      chunk.blocks[i] = { kind: "air" } as any;
    } else if (type === 1) {
      const mat = view.getUint16(offset, true); offset += 2;
      chunk.blocks[i] = { kind: "solid", materialId: mat } as any;
    } else if (type === 2) {
      const len = view.getUint32(offset, true); offset += 4;
      const microBytes = data.subarray(offset, offset + len); offset += len;
      const mc = decodeMicro(microBytes);
      const z = Math.floor(i / (size * size));
      const y = Math.floor((i - z * size * size) / size);
      const x = i % size;
      const handle = ensureMicro(chunk, x, y, z);
      chunk.microPool[handle] = mc;
    } else {
      throw new Error("Unknown block type");
    }
  }
  return chunk;
}



