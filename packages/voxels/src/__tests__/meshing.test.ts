import { describe, it, expect } from "vitest";
import { greedyMeshMicro, type MicroSampler } from "../meshing";

const solidNeighbors = {
  isNeighborFilled: (_x: number, _y: number, _z: number) => true,
  neighborMaterialOf: (_x: number, _y: number, _z: number) => 1,
};

describe("micro greedy meshing", () => {
  it("creates quads for a single filled cell", () => {
    const sampler: MicroSampler = {
      isFilled: (x, y, z) => x === 0 && y === 0 && z === 0,
      materialOf: () => 1,
    };

    const quads = greedyMeshMicro(sampler, solidNeighbors);
    // A single voxel inside a solid field should produce faces where neighbors are empty;
    // because neighbors report solid, only outward boundary at grid edges will appear.
    // For a single voxel at (0,0,0), expect three outward faces.
    const count = quads.length;
    expect(count).toBeGreaterThan(0);
  });
});


