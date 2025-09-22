import { describe, it, expect } from "vitest";

describe("Chunk generation worker", () => {
  it("encodes chunk and transfers buffer", async () => {
    // Import worker module function directly (not as Worker) to test encode path
    const mod = await import("../workers/chunk-gen.worker.ts");
    const bytes: Uint8Array = mod.generateHeightmapChunkEncoded({ size: 8, baseHeight: 2.5, amplitude: 2.0, frequency: Math.PI / 8 });
    expect(bytes).toBeInstanceOf(Uint8Array);
    // Sanity: minimal header length and magic
    expect(bytes.length).toBeGreaterThan(16);
    expect(bytes[0]).toBe(0x56); // 'V'
    expect(bytes[1]).toBe(0x58); // 'X'
    expect(bytes[2]).toBe(0x43); // 'C'
    expect(bytes[3]).toBe(0x48); // 'H'
  });
});


