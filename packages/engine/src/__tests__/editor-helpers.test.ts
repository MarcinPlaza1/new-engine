import { describe, it, expect } from "vitest";
import type { CoarseHit } from "@ugc/voxels";
import { computeExtrudeRangeForTest } from "../editor/editor-controller";

function hit(block: [number, number, number], face: CoarseHit["face"]): CoarseHit {
  return { type: "coarse", block, face, t: 0 };
}

describe("computeExtrudeRangeForTest", () => {
  it("extrudes +X from px face", () => {
    const a = hit([10, 5, 3], "px");
    const [min, max] = computeExtrudeRangeForTest(a, [15, 5, 3]);
    expect(min).toEqual([11, 5, 3]);
    expect(max).toEqual([15, 5, 3]);
  });

  it("extrudes -X from nx face", () => {
    const a = hit([10, 5, 3], "nx");
    const [min, max] = computeExtrudeRangeForTest(a, [6, 5, 3]);
    expect(min).toEqual([6, 5, 3]);
    expect(max).toEqual([9, 5, 3]);
  });

  it("extrudes +Y from py face", () => {
    const a = hit([2, 7, 9], "py");
    const [min, max] = computeExtrudeRangeForTest(a, [2, 12, 9]);
    expect(min).toEqual([2, 8, 9]);
    expect(max).toEqual([2, 12, 9]);
  });

  it("extrudes -Z from nz face", () => {
    const a = hit([1, 1, 1], "nz");
    const [min, max] = computeExtrudeRangeForTest(a, [-3, -4, -2]);
    expect(min).toEqual([1, 1, -2]);
    expect(max).toEqual([1, 1, 0]);
  });
});


