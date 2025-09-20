import { describe, it, expect } from "vitest";
import { ddaCoarse, ddaMicro, type BlockAccessor } from "../dda";

describe("DDA additional edges", () => {
  it("axis-parallel along +Z hits correct block", () => {
    const blocks: Record<string, any> = { "0,0,3": { kind: "solid", materialId: 1 } };
    const getBlock: BlockAccessor = (x, y, z) => blocks[`${x},${y},${z}`] ?? { kind: "air" };
    const ray = { origin: [0.1, 0.1, 0.1], direction: [0, 0, 1] } as const;
    const hit = ddaCoarse(ray as any, getBlock);
    expect(hit?.block).toEqual([0, 0, 3]);
  });

  it("grazing along boundary with small epsilon doesn't skip cell", () => {
    const isFilled = (i: number) => i === 0; // (0,0,0)
    const eps = 1e-6;
    const hit = ddaMicro({ origin: [0, eps, eps], direction: [1, 0, 0] } as any, [0, 0, 0] as any, isFilled);
    expect(hit).not.toBeNull();
    expect((hit as any).cell).toBe(0);
  });
});


