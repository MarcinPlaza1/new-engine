import { describe, it, expect } from "vitest";
import { ddaCoarse, ddaMicro, type BlockAccessor } from "../dda";

describe("DDA edge cases", () => {
  it("ddaCoarse hits a block starting exactly at integer boundary", () => {
    const blocks: Record<string, any> = { "0,0,0": { kind: "solid", materialId: 1 } };
    const getBlock: BlockAccessor = (x, y, z) => blocks[`${x},${y},${z}`] ?? { kind: "air" };
    const ray = { origin: [-1, 0, 0], direction: [1, 0, 0] } as const;
    const hit = ddaCoarse(ray as any, getBlock);
    expect(hit).not.toBeNull();
    expect((hit as any).block).toEqual([0,0,0]);
  });

  it("ddaMicro traverses correctly when starting on cell boundary", () => {
    const isFilled = (i: number) => i === 0; // cell (0,0,0)
    const hit = ddaMicro({ origin: [0,0,0], direction: [1,0,0] } as any, [0,0,0] as any, isFilled);
    // Starting exactly at a block corner; first cell should register
    expect(hit).not.toBeNull();
    expect((hit as any).cell).toBe(0);
  });
});


