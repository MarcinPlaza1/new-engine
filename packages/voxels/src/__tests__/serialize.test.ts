import { describe, it, expect } from "vitest";
import { MicroContainer } from "../micro-container";
import { encodeMicro, decodeMicro } from "../serialize";

describe("micro serialization", () => {
  it("round-trips occupancy and materials", () => {
    const mc = new MicroContainer();
    // Fill a checkerboard-ish pattern with two materials 3 and 7
    for (let z = 0; z < 8; z++) {
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const idx = x + y * 8 + z * 64;
          if (((x ^ y ^ z) & 1) === 1) {
            mc.setCell(idx, (x + y + z) % 3 === 0 ? 3 : 7);
          }
        }
      }
    }
    const encoded = encodeMicro(mc);
    const decoded = decodeMicro(encoded);
    // Compare all cells
    for (let i = 0; i < 512; i++) {
      expect(decoded.getMaterialAt(i)).toBe(mc.getMaterialAt(i));
    }
  });
});


