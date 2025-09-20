import { describe, it, expect } from "vitest";
import { MicroContainer } from "../micro-container";

describe("palette eviction", () => {
  it("evicts least-used palette entry when >16 materials", () => {
    const mc = new MicroContainer();
    // Seed 16 materials with 1 usage each
    for (let i = 0; i < 16; i++) mc.setCell(i, i + 1);
    // Bump usage of material 1 a few times
    mc.setCell(100, 1);
    mc.setCell(101, 1);
    // Now insert a new material 99 -> should evict one of the least-used entries (not material 1)
    mc.setCell(200, 99);
    // Ensure material 1 still present in palette
    let hasMat1 = false;
    for (let p = 0; p < mc.getPaletteCount(); p++) {
      if (mc.getPaletteEntry(p) === 1) { hasMat1 = true; break; }
    }
    expect(hasMat1).toBe(true);
  });
});


