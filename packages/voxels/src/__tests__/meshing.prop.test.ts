import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { greedyMeshMicro, type MicroSampler, type NeighborQuery } from "../meshing";

const RES = 8;

function buildSamplerFromBitset(bits: Uint8Array): MicroSampler {
  const isFilled = (x: number, y: number, z: number) => bits[x + y * RES + z * RES * RES] === 1;
  const materialOf = (x: number, y: number, z: number) => (isFilled(x, y, z) ? 1 : 0);
  return { isFilled, materialOf };
}

const emptyNeighbors: NeighborQuery = {
  isNeighborFilled: () => false,
  neighborMaterialOf: () => 0,
};

describe("greedyMeshMicro property tests", () => {
  it("total quad area equals number of exposed faces", () => {
    const cellBitsArb = fc
      .array(fc.boolean(), { minLength: RES * RES * RES, maxLength: RES * RES * RES })
      .map(arr => Uint8Array.from(arr.map(b => (b ? 1 : 0))));

    fc.assert(
      fc.property(cellBitsArb, (bits) => {
        const sampler = buildSamplerFromBitset(bits);
        const quads = greedyMeshMicro(sampler, emptyNeighbors);

        // Compute naive exposed faces count
        let exposed = 0;
        const dirs: Array<[number, number, number]> = [
          [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
        ];
        for (let z = 0; z < RES; z++) {
          for (let y = 0; y < RES; y++) {
            for (let x = 0; x < RES; x++) {
              const idx = x + y * RES + z * RES * RES;
              if (bits[idx] !== 1) continue;
              for (const [dx, dy, dz] of dirs) {
                const nx = x + dx, ny = y + dy, nz = z + dz;
                const inside = nx >= 0 && nx < RES && ny >= 0 && ny < RES && nz >= 0 && nz < RES;
                const neighborFilled = inside ? bits[nx + ny * RES + nz * RES * RES] === 1 : false;
                if (!neighborFilled) exposed += 1;
              }
            }
          }
        }

        // Sum quad areas from greedy output
        const area = quads.reduce((acc, q) => acc + (q.x1 - q.x0) * (q.y1 - q.y0), 0);
        expect(area).toBe(exposed);
      }),
      { numRuns: 50 }
    );
  });
});


