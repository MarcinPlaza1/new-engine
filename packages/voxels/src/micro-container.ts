export type MaterialId = number;
export type MicroCellIndex = number;

const MICRO_RES = 8;
const MICRO_CELL_COUNT = MICRO_RES * MICRO_RES * MICRO_RES;

export interface MicroContainerSnapshot {
  occupancy32: Uint32Array; // 16 u32 => 512 bits
  palette: Uint16Array; // up to 16 entries
  indicesNibbles: Uint8Array; // ceil(filled/2)
}

export class MicroContainer {
  static readonly MaxPaletteSize = 16;

  private occupancy32: Uint32Array; // length 16
  private palette: Uint16Array; // capacity 16 (may use first paletteCount entries)
  private paletteCount = 0;
  private usageCounts: Uint16Array; // per palette entry usage
  private packedIndices: Uint8Array; // nibbles tightly packed for occupied cells
  private filledCount = 0;
  private uniformMaterialId: MaterialId | null = null;
  private version = 0;

  constructor() {
    this.occupancy32 = new Uint32Array(16);
    this.palette = new Uint16Array(MicroContainer.MaxPaletteSize);
    this.usageCounts = new Uint16Array(MicroContainer.MaxPaletteSize);
    this.packedIndices = new Uint8Array(0);
  }

  get isUniform(): boolean {
    return this.uniformMaterialId !== null && this.filledCount === MICRO_CELL_COUNT;
  }

  get isEmpty(): boolean {
    return this.filledCount === 0;
  }

  getVersion(): number {
    return this.version;
  }

  getFilledCount(): number {
    return this.filledCount;
  }

  getPaletteCount(): number {
    return this.paletteCount;
  }

  getUniformMaterial(): MaterialId | null {
    return this.isUniform ? this.uniformMaterialId : null;
  }

  private setBit(index: number): void {
    const word = index >>> 5;
    const bit = index & 31;
    this.occupancy32[word] |= 1 << bit;
  }

  private clearBit(index: number): void {
    const word = index >>> 5;
    const bit = index & 31;
    this.occupancy32[word] &= ~(1 << bit);
  }

  private testBit(index: number): boolean {
    const word = index >>> 5;
    const bit = index & 31;
    return (this.occupancy32[word] & (1 << bit)) !== 0;
  }

  private findOrInsertMaterial(materialId: MaterialId): number {
    for (let i = 0; i < this.paletteCount; i++) {
      if (this.palette[i] === materialId) {
        return i;
      }
    }
    if (this.paletteCount < MicroContainer.MaxPaletteSize) {
      this.palette[this.paletteCount] = materialId;
      this.usageCounts[this.paletteCount] = 0;
      this.paletteCount += 1;
      return this.paletteCount - 1;
    }
    // Eviction: choose least-used palette index
    let victim = 0;
    let minUse = this.usageCounts[0];
    for (let i = 1; i < MicroContainer.MaxPaletteSize; i++) {
      if (this.usageCounts[i] < minUse) {
        minUse = this.usageCounts[i];
        victim = i;
      }
    }
    // Replace victim entry with new material. Existing cells pointing to victim index effectively remap to new material.
    this.palette[victim] = materialId;
    // usageCounts[victim] remains as number of cells now mapped to new material; we'll increment for the new set below.
    return victim;
  }

  private repackIndices(newFilledCount: number): void {
    const nextLengthBytes = (newFilledCount + 1) >>> 1; // ceil(n/2)
    if (this.packedIndices.length !== nextLengthBytes) {
      const next = new Uint8Array(nextLengthBytes);
      next.set(this.packedIndices.subarray(0, Math.min(this.packedIndices.length, nextLengthBytes)));
      this.packedIndices = next;
    }
  }

  private setPackedIndex(rank: number, paletteIndex: number): void {
    const byteIndex = rank >>> 1;
    const isHighNibble = (rank & 1) === 1;
    const current = this.packedIndices[byteIndex] ?? 0;
    if (isHighNibble) {
      this.packedIndices[byteIndex] = (current & 0x0f) | ((paletteIndex & 0x0f) << 4);
    } else {
      this.packedIndices[byteIndex] = (current & 0xf0) | (paletteIndex & 0x0f);
    }
  }

  private getPackedIndex(rank: number): number {
    const byteIndex = rank >>> 1;
    const isHighNibble = (rank & 1) === 1;
    const current = this.packedIndices[byteIndex] ?? 0;
    return isHighNibble ? (current >>> 4) & 0x0f : current & 0x0f;
  }

  private rankOf(index: number): number {
    // Count number of set bits before index. For simplicity, do a small loop over 16 words.
    const wordIndex = index >>> 5;
    const bitIndex = index & 31;
    let rank = 0;
    for (let w = 0; w < wordIndex; w++) {
      rank += popcnt32(this.occupancy32[w]);
    }
    const mask = (1 << bitIndex) - 1;
    rank += popcnt32(this.occupancy32[wordIndex] & mask);
    return rank;
  }

  getOccupancyWord(wordIndex: number): number {
    return this.occupancy32[wordIndex] ?? 0;
  }

  getMaterialAt(index: MicroCellIndex): MaterialId | null {
    if (!this.testBit(index)) return null;
    const rank = this.rankOf(index);
    const paletteIndex = this.getPackedIndex(rank);
    return this.palette[paletteIndex] ?? null;
  }

  setCell(index: MicroCellIndex, materialId: MaterialId): void {
    if (index < 0 || index >= MICRO_CELL_COUNT) return;
    const alreadySet = this.testBit(index);
    const paletteIndex = this.findOrInsertMaterial(materialId);

    if (!alreadySet) {
      const rank = this.rankOf(index);
      this.repackIndices(this.filledCount + 1);
      // Shift indices after rank by half-nibbles. For simplicity, rebuild tail by moving backward.
      for (let i = this.filledCount; i > rank; i--) {
        this.setPackedIndex(i, this.getPackedIndex(i - 1));
      }
      this.setPackedIndex(rank, paletteIndex);
      this.setBit(index);
      this.filledCount += 1;
      this.usageCounts[paletteIndex] += 1;
    } else {
      const rank = this.rankOf(index);
      const prev = this.getPackedIndex(rank);
      if (prev !== paletteIndex) {
        this.setPackedIndex(rank, paletteIndex);
        this.usageCounts[prev] = Math.max(0, this.usageCounts[prev] - 1);
        this.usageCounts[paletteIndex] += 1;
      }
    }

    this.uniformMaterialId = this.evaluateUniform();
    this.version += 1;
  }

  clearCell(index: MicroCellIndex): void {
    if (index < 0 || index >= MICRO_CELL_COUNT) return;
    if (!this.testBit(index)) return;

    const rank = this.rankOf(index);
    // Shift indices after rank left by one rank
    const prev = this.getPackedIndex(rank);
    for (let i = rank; i < this.filledCount - 1; i++) {
      this.setPackedIndex(i, this.getPackedIndex(i + 1));
    }
    this.repackIndices(this.filledCount - 1);
    this.clearBit(index);
    this.filledCount -= 1;
    this.usageCounts[prev] = Math.max(0, this.usageCounts[prev] - 1);
    this.uniformMaterialId = this.evaluateUniform();
    this.version += 1;
  }

  private evaluateUniform(): MaterialId | null {
    if (this.filledCount !== MICRO_CELL_COUNT || this.filledCount === 0) return null;
    const first = this.getPackedIndex(0);
    for (let i = 1; i < this.filledCount; i++) {
      if (this.getPackedIndex(i) !== first) return null;
    }
    return this.palette[first] ?? null;
  }

  // Helper for auto-fusion condition is provided above as getUniformMaterial()

  toSnapshot(): MicroContainerSnapshot {
    return {
      occupancy32: this.occupancy32.slice(),
      palette: this.palette.slice(0, this.paletteCount),
      indicesNibbles: this.packedIndices.slice(),
    };
  }

  fromSnapshot(s: MicroContainerSnapshot): void {
    if (s.occupancy32.length !== 16) throw new Error("occupancy32 must have length 16");
    this.occupancy32.set(s.occupancy32);
    this.paletteCount = Math.min(s.palette.length, MicroContainer.MaxPaletteSize);
    this.palette.fill(0);
    this.palette.set(s.palette.subarray(0, this.paletteCount));
    this.packedIndices = new Uint8Array(s.indicesNibbles);
    this.filledCount = 0;
    for (let w = 0; w < 16; w++) this.filledCount += popcnt32(this.occupancy32[w]);
    this.recalcUsageCounts();
    this.uniformMaterialId = this.evaluateUniform();
    this.version += 1;
  }

  private recalcUsageCounts(): void {
    this.usageCounts.fill(0);
    // Iterate ranks and count palette usage
    for (let i = 0; i < this.filledCount; i++) {
      const p = this.getPackedIndex(i);
      this.usageCounts[p] += 1;
    }
  }

  getPaletteEntry(index: number): number {
    return this.palette[index] ?? 0;
  }
}

function popcnt32(v: number): number {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
}

export function microIndex(x: number, y: number, z: number): MicroCellIndex {
  return x + y * MICRO_RES + z * MICRO_RES * MICRO_RES;
}


