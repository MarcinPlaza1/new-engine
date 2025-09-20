import { describe, it, expect } from "vitest";
import { mat4, vec3, vec4 } from "gl-matrix";
import { PerspectiveCamera } from "../camera";

function projectZ(projection: mat4, viewZ: number): number {
  const v = vec4.fromValues(0, 0, viewZ, 1);
  const clip = vec4.create();
  vec4.transformMat4(clip, v, projection);
  return clip[2] / clip[3];
}

describe("PerspectiveCamera", () => {
  it("caches view and projection and updates when parameters change", () => {
    const cam = new PerspectiveCamera();
    // First reads allocate and cache
    const v0 = cam.viewMatrix;
    const p0 = cam.projectionMatrix;
    // Re-reads should return the same object references
    expect(cam.viewMatrix).toBe(v0);
    expect(cam.projectionMatrix).toBe(p0);
    // Changing position should update view values
    const vBefore = Array.from(v0);
    cam.position = vec3.fromValues(0, 2, 10);
    const v1 = cam.viewMatrix;
    expect(v1).toBe(v0); // same reference, mutated values
    expect(Array.from(v1)).not.toEqual(vBefore);
    // Changing fov should update projection values
    const pBefore = Array.from(p0);
    cam.fov = (75 * Math.PI) / 180;
    const p1 = cam.projectionMatrix;
    expect(p1).toBe(p0);
    expect(Array.from(p1)).not.toEqual(pBefore);
    // viewProjection available and consistent
    const vp = cam.viewProjectionMatrix;
    const vp2 = cam.viewProjectionMatrix;
    expect(vp2).toBe(vp);
  });

  it("supports infinite far plane in zero-to-one depth", () => {
    const cam = new PerspectiveCamera();
    cam.near = 0.1;
    cam.far = Infinity;
    const p = cam.projectionMatrix;
    // Near plane maps to 0 (z in view space is negative)
    const zNear = projectZ(p, -cam.near);
    expect(zNear).toBeGreaterThanOrEqual(-1e-4);
    expect(zNear).toBeLessThanOrEqual(1e-3);
    // A very far point approaches 1
    const zVeryFar = projectZ(p, -100000);
    expect(zVeryFar).toBeGreaterThan(0.98);
    expect(zVeryFar).toBeLessThanOrEqual(1.00001);
  });

  it("clamps invalid parameters to safe ranges", () => {
    const cam = new PerspectiveCamera();
    // FOV clamps between 5deg and 175deg
    cam.fov = (1 * Math.PI) / 180;
    expect(cam.fov).toBeCloseTo((5 * Math.PI) / 180, 6);
    cam.fov = (200 * Math.PI) / 180;
    expect(cam.fov).toBeCloseTo((175 * Math.PI) / 180, 6);
    // Aspect must be positive; negative becomes 1
    cam.aspect = -2;
    expect(cam.aspect).toBe(1);
    // Near must be positive small epsilon
    cam.near = -10;
    expect(cam.near).toBeGreaterThan(0);
    // Far must be > near, unless Infinity allowed
    const prevNear = cam.near;
    cam.far = prevNear * 0.5; // invalid, should clamp to >= near + eps
    expect(cam.far).toBeGreaterThan(prevNear);
  });
});


