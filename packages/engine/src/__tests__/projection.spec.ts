import { describe, it, expect } from "vitest";
import { mat4, vec4 } from "gl-matrix";
import { PerspectiveCamera } from "../camera";

function projectZ(projection: mat4, viewZ: number): number {
  const v = vec4.fromValues(0, 0, viewZ, 1);
  const clip = vec4.create();
  vec4.transformMat4(clip, v, projection);
  return clip[2] / clip[3];
}

describe("PerspectiveCamera ZO projection", () => {
  it("maps near plane to 0 and far plane to 1 in NDC z", () => {
    const cam = new PerspectiveCamera();
    cam.fov = (60 * Math.PI) / 180;
    cam.aspect = 1;
    cam.near = 0.1;
    cam.far = 100;

    const p = cam.projectionMatrix;

    // In a right-handed camera, the camera looks down -Z
    const zNear = projectZ(p, -cam.near);
    const zFar = projectZ(p, -cam.far);

    expect(zNear).toBeGreaterThanOrEqual(-1e-5);
    expect(zNear).toBeLessThanOrEqual(1e-4);
    expect(zFar).toBeGreaterThanOrEqual(1 - 1e-4);
    expect(zFar).toBeLessThanOrEqual(1 + 1e-5);
  });
});


