import { describe, it, expect } from "vitest";
import { computeFollowCameraCollide } from "../follow";

const solid = { kind: "solid", materialId: 1 } as const;
const air = { kind: "air" } as const;

describe("computeFollowCameraCollide", () => {
  it("backs camera off when coarse block between target and desired camera", () => {
    const target: [number, number, number] = [0, 1, 0];
    const desiredOffset: [number, number, number] = [0, 0, -6];
    const curPos: [number, number, number] = [0, 1, -6];
    const curTarget: [number, number, number] = [0, 1, 0];
    // Place a solid wall at z = -2, x = 0, y = 1
    const getBlock = (x: number, y: number, z: number) => {
      if (x === 0 && y === 1 && z === -2) return solid as any;
      return air as any;
    };
    const p = computeFollowCameraCollide(
      curPos,
      curTarget,
      target,
      { offset: desiredOffset, smooth: 100, collide: { enabled: true, radius: 0.25, minDistance: 0.5, backoff: 0.05 } },
      0.016,
      getBlock as any
    );
    // desired z = -6, but wall at z=-2 should clamp to around -2 + radius + backoff
    expect(p.nextPos[2]).toBeGreaterThan(-6);
    expect(p.nextPos[2]).toBeLessThan(-1.5);
  });

  it("does not clamp if no obstacle and respects minDistance", () => {
    const target: [number, number, number] = [0, 1, 0];
    const curPos: [number, number, number] = [0, 1, -1];
    const curTarget: [number, number, number] = [0, 1, 0];
    const getBlock = (_x: number, _y: number, _z: number) => air as any;
    const p = computeFollowCameraCollide(
      curPos,
      curTarget,
      target,
      { offset: [0, 0, -0.1], smooth: 100, collide: { enabled: true, minDistance: 0.8 } },
      0.016,
      getBlock as any
    );
    expect(p.nextPos[2]).toBeLessThanOrEqual(-0.8);
  });
});


