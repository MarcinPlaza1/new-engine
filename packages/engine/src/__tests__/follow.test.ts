import { describe, it, expect } from "vitest";
import { computeFollowCamera } from "../follow";

describe("computeFollowCamera", () => {
  it("moves camera towards target with offset using smoothing", () => {
    const curPos: [number, number, number] = [0, 0, 0];
    const curTarget: [number, number, number] = [0, 0, 0];
    const target: [number, number, number] = [10, 0, 0];
    const { nextPos, nextTarget } = computeFollowCamera(curPos, curTarget, target, { offset: [0, 0, -10], smooth: 10 }, 0.016);
    // Should have advanced a bit towards desired values
    expect(nextTarget[0]).toBeGreaterThan(0);
    expect(nextPos[2]).toBeLessThan(0);
  });
});


