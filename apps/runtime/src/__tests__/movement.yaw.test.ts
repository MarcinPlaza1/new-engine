import { describe, it, expect } from "vitest";
import { rotateVectorByYaw, normalize2 } from "../utils/movement";

describe("rotateVectorByYaw", () => {
  it("keeps forward when yaw = 0 (W forward)", () => {
    const v = normalize2(0, -1);
    const r = rotateVectorByYaw(v.x, v.z, 0);
    expect(r.worldX).toBeCloseTo(0, 6);
    expect(r.worldZ).toBeCloseTo(-1, 6);
  });

  it("rotates right by +90deg yaw (W becomes +X)", () => {
    const v = normalize2(0, -1);
    const r = rotateVectorByYaw(v.x, v.z, Math.PI / 2);
    expect(r.worldX).toBeCloseTo(1, 6);
    expect(r.worldZ).toBeCloseTo(0, 6);
  });

  it("rotates left by -90deg yaw (W becomes -X)", () => {
    const v = normalize2(0, -1);
    const r = rotateVectorByYaw(v.x, v.z, -Math.PI / 2);
    expect(r.worldX).toBeCloseTo(-1, 6);
    expect(r.worldZ).toBeCloseTo(0, 6);
  });

  it("diagonal (W+D) normalized then rotated 45deg aligns to +X", () => {
    const v = normalize2(1, -1);
    const r = rotateVectorByYaw(v.x, v.z, Math.PI / 4);
    // sqrt(2)/2 rotated by 45deg should give ~ (+1, 0)
    expect(r.worldX).toBeCloseTo(1, 6);
    expect(r.worldZ).toBeCloseTo(0, 6);
  });
});


