import { describe, it, expect } from "vitest";
import { accelerateTowardsXZ, moveTowardsAngle } from "../utils/movement";

describe("accelerateTowardsXZ", () => {
  it("accelerates towards target with cap", () => {
    const dt = 0.016;
    const accel = 10;
    const decel = 10;
    const out = accelerateTowardsXZ(0, 0, 5, 0, dt, accel, decel);
    expect(out.x).toBeCloseTo(accel * dt, 6);
    expect(out.z).toBeCloseTo(0, 6);
  });

  it("decelerates to zero when target is zero", () => {
    const dt = 0.02;
    const accel = 10;
    const decel = 20;
    const out = accelerateTowardsXZ(2, 0, 0, 0, dt, accel, decel);
    const expected = Math.max(0, 2 - decel * dt);
    expect(out.x).toBeCloseTo(expected, 6);
    expect(out.z).toBeCloseTo(0, 6);
  });

  it("snaps when within maxDelta", () => {
    const dt = 0.1;
    const accel = 10;
    const decel = 10;
    const out = accelerateTowardsXZ(0, 0, 0.5, 0, dt, accel, decel);
    expect(out.x).toBeCloseTo(0.5, 6);
    expect(out.z).toBeCloseTo(0, 6);
  });

  it("moveTowardsAngle wraps shortest path across -π/π boundary", () => {
    const cur = Math.PI - 0.1; // ~3.04159
    const target = -Math.PI + 0.1; // ~-3.04159, shortest delta is +0.2 (wrap forward)
    const out = moveTowardsAngle(cur, target, 0.1);
    // Should move positive by maxDelta towards target (shortest path)
    expect(out).toBeCloseTo(cur + 0.1, 6);
  });
});


