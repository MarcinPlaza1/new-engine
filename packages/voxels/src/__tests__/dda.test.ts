import { describe, it, expect } from "vitest";
import { ddaCoarse, ddaMicro } from "../dda";
import type { Block } from "@ugc/types";

describe("DDA", () => {
  it("hits a solid block in coarse grid", () => {
    const getBlock = (x: number, y: number, z: number): Block => {
      if (x === 2 && y === 0 && z === 0) return { kind: "solid", materialId: 1 };
      return { kind: "air" };
    };
    const hit = ddaCoarse({ origin: [0.1, 0.1, 0.1], direction: [1, 0, 0] }, getBlock);
    expect(hit?.block).toEqual([2, 0, 0]);
  });

  it("hits a filled micro cell", () => {
    const filled = new Set<number>([0, 1, 2, 9]);
    const hit = ddaMicro({ origin: [0.0, 0.0, 0.0], direction: [1, 0, 0] }, [0, 0, 0], (i) => filled.has(i));
    expect(hit?.block).toEqual([0, 0, 0]);
    expect(typeof hit?.cell).toBe("number");
  });
});


