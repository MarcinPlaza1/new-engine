import { describe, it, expect } from "vitest";
import { generateHeightmapChunk, defaultHeightFn } from "../terrain";

describe("terrain heightmap", () => {
  it("generates a chunk with solids and micro surface", () => {
    const chunk = generateHeightmapChunk({ size: 32, baseHeight: 10, amplitude: 6, frequency: (Math.PI * 2) / 32 });
    // Ensure some solids exist
    let solidCount = 0;
    let microCount = 0;
    for (let x = 0; x < chunk.size; x++) {
      for (let y = 0; y < chunk.size; y++) {
        for (let z = 0; z < chunk.size; z++) {
          const b = chunk.blocks[x + y * chunk.size + z * chunk.size * chunk.size];
          if (b.kind === "solid") solidCount++;
          if (b.kind === "micro") microCount++;
        }
      }
    }
    expect(solidCount).toBeGreaterThan(0);
    expect(microCount).toBeGreaterThan(0);
  });

  it("uses world coords at +X boundary (matches global height function)", () => {
    const size = 32;
    const opts = { size, baseHeight: 10, amplitude: 6, frequency: (Math.PI * 2) / size };
    const left = generateHeightmapChunk({ ...opts, offsetX: 0, offsetZ: 0 });
    const right = generateHeightmapChunk({ ...opts, offsetX: size, offsetZ: 0 });

    const idx = (x: number, y: number, z: number, s: number) => x + y * s + z * s * s;
    const microYAt = (chunk: any, x: number, z: number): number => {
      for (let y = 0; y < chunk.size; y++) {
        const b = chunk.blocks[idx(x, y, z, chunk.size)];
        if (b.kind === "micro") return y;
      }
      return -1;
    };

    for (let z = 0; z < size; z++) {
      const yL = microYAt(left, size - 1, z);
      const yR = microYAt(right, 0, z);
      const hL = defaultHeightFn(size - 1, z, { baseHeight: opts.baseHeight!, amplitude: opts.amplitude!, frequency: opts.frequency! });
      const yCoarseL = Math.max(0, Math.min(size - 1, Math.floor(hL)));
      const fracL = Math.max(0, Math.min(0.999, hL - yCoarseL));
      const microHeightL = Math.floor(fracL * 8);
      const hR = defaultHeightFn(size, z, { baseHeight: opts.baseHeight!, amplitude: opts.amplitude!, frequency: opts.frequency! });
      const yCoarseR = Math.max(0, Math.min(size - 1, Math.floor(hR)));
      const fracR = Math.max(0, Math.min(0.999, hR - yCoarseR));
      const microHeightR = Math.floor(fracR * 8);
      if (microHeightL <= 0) expect(yL).toBe(-1); else expect(yL).toBe(yCoarseL);
      if (microHeightR <= 0) expect(yR).toBe(-1); else expect(yR).toBe(yCoarseR);
    }
  });

  it("uses world coords at +Z boundary (matches global height function)", () => {
    const size = 32;
    const opts = { size, baseHeight: 10, amplitude: 6, frequency: (Math.PI * 2) / size };
    const front = generateHeightmapChunk({ ...opts, offsetX: 0, offsetZ: 0 });
    const back = generateHeightmapChunk({ ...opts, offsetX: 0, offsetZ: size });

    const idx = (x: number, y: number, z: number, s: number) => x + y * s + z * s * s;
    const microYAt = (chunk: any, x: number, z: number): number => {
      for (let y = 0; y < chunk.size; y++) {
        const b = chunk.blocks[idx(x, y, z, chunk.size)];
        if (b.kind === "micro") return y;
      }
      return -1;
    };

    for (let x = 0; x < size; x++) {
      const yF = microYAt(front, x, size - 1);
      const yB = microYAt(back, x, 0);
      const hF = defaultHeightFn(x, size - 1, { baseHeight: opts.baseHeight!, amplitude: opts.amplitude!, frequency: opts.frequency! });
      const yCoarseF = Math.max(0, Math.min(size - 1, Math.floor(hF)));
      const fracF = Math.max(0, Math.min(0.999, hF - yCoarseF));
      const microHeightF = Math.floor(fracF * 8);
      const hB = defaultHeightFn(x, size, { baseHeight: opts.baseHeight!, amplitude: opts.amplitude!, frequency: opts.frequency! });
      const yCoarseB = Math.max(0, Math.min(size - 1, Math.floor(hB)));
      const fracB = Math.max(0, Math.min(0.999, hB - yCoarseB));
      const microHeightB = Math.floor(fracB * 8);
      if (microHeightF <= 0) expect(yF).toBe(-1); else expect(yF).toBe(yCoarseF);
      if (microHeightB <= 0) expect(yB).toBe(-1); else expect(yB).toBe(yCoarseB);
    }
  });

  it("does not allocate micro blocks when amplitude is 0 (flat)", () => {
    const size = 32;
    const chunk = generateHeightmapChunk({ size, baseHeight: 12, amplitude: 0, frequency: (Math.PI * 2) / size });
    let microCount = 0;
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        for (let z = 0; z < size; z++) {
          const idx = x + y * size + z * size * size;
          const b = chunk.blocks[idx];
          if (b.kind === "micro") microCount++;
        }
      }
    }
    expect(microCount).toBe(0);
  });
});


