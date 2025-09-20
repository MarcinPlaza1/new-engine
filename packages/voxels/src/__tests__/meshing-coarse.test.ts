import { describe, it, expect } from "vitest";
import { greedyMeshCoarse } from "../meshing-coarse";

describe("coarse greedy meshing", () => {
  it("merges adjacent solids into large quads", () => {
    const size = 4;
    const blocks = new Array(size * size * size).fill({ kind: "air" } as any);
    // Fill a 2x2 face on Z=0 with material 1
    const at = (x: number, y: number, z: number) => x + y * size + z * size * size;
    blocks[at(0, 0, 0)] = { kind: "solid", materialId: 1 };
    blocks[at(1, 0, 0)] = { kind: "solid", materialId: 1 };
    blocks[at(0, 1, 0)] = { kind: "solid", materialId: 1 };
    blocks[at(1, 1, 0)] = { kind: "solid", materialId: 1 };

    const quads = greedyMeshCoarse({ size, blocks });
    // Expect at least one quad, ideally merged 2x2
    const anyLarge = quads.some(q => q.axis === 2 && q.d === 0 && q.x0 === 0 && q.y0 === 0 && q.x1 === 2 && q.y1 === 2);
    expect(anyLarge).toBe(true);
  });
});


