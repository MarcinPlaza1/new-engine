import { describe, it, expect } from "vitest";
import { sampleNeighborMaterial, sampleNeighborFilled } from "../blocks/neighbor-sampling";

const AIR: any = { kind: "air" };
const SOLID = (id: number): any => ({ kind: "solid", materialId: id });
const MICRO = (arr: number[]): any => ({ kind: "micro", handle: 1, __arr: arr });

describe("neighbor sampling across block boundaries", () => {
  it("returns material across +/-X edges for micro", () => {
    const res = 4;
    const arr = new Array(res * res * res).fill(0);
    // neighbor on -X has last column filled with material 7
    for (let y = 0; y < res; y++) for (let z = 0; z < res; z++) arr[(res-1) + y*res + z*res*res] = 7;
    const accessor = (bx: number, by: number, bz: number) => {
      if (bx === -1) return MICRO(arr);
      return AIR;
    };
    const resolve = (_: number) => ({ getMaterialAt: (i: number) => arr[i] ?? 0 });
    const mat = sampleNeighborMaterial(accessor as any, resolve, [0,0,0], -1, 0, 0);
    expect(mat).toBe(7);
    expect(sampleNeighborFilled(accessor as any, resolve, [0,0,0], -1, 0, 0)).toBe(true);
  });
  it("returns 0 for air neighbor", () => {
    const accessor = () => AIR;
    const mat = sampleNeighborMaterial(accessor as any, null, [0,0,0], 0, 0, -1);
    expect(mat).toBe(0);
    expect(sampleNeighborFilled(accessor as any, null, [0,0,0], 0, 0, -1)).toBe(false);
  });
  it("returns solid material id for solid neighbor", () => {
    const accessor = () => SOLID(3);
    const mat = sampleNeighborMaterial(accessor as any, null, [0,0,0], 8, 0, 0);
    expect(mat).toBe(3);
  });
});


