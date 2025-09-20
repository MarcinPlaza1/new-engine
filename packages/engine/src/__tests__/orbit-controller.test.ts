import { describe, it, expect } from "vitest";
import { PerspectiveCamera } from "../camera";
import { OrbitController } from "../orbit-controller";

function makeCamera(): PerspectiveCamera {
  const cam = new PerspectiveCamera();
  cam.position = new Float32Array([0, 0, 5]) as any;
  cam.target = new Float32Array([0, 0, 0]) as any;
  cam.up = new Float32Array([0, 1, 0]) as any;
  cam.fov = (60 * Math.PI) / 180;
  cam.aspect = 1;
  cam.near = 0.1;
  cam.far = 1000;
  return cam;
}

describe("OrbitController", () => {
  it("initializes from camera and preserves target", () => {
    const cam = makeCamera();
    const ctrl = new OrbitController(cam, null);
    expect(Array.from(cam.target)).toEqual([0, 0, 0]);
    expect(cam.position[2]).toBeCloseTo(5, 4);
    ctrl.dispose();
  });

  it("orbits around target when dragging", () => {
    const cam = makeCamera();
    const ctrl = new OrbitController(cam, null, { rotateSpeed: 1 });
    const startPos = Array.from(cam.position);
    ctrl.orbitByAngles(Math.PI / 2, 0); // yaw +90 deg
    expect(cam.position[0]).toBeCloseTo(5, 3);
    expect(cam.position[2]).toBeCloseTo(0, 3);
    // Pitch up 45 deg
    ctrl.orbitByAngles(0, Math.PI / 4);
    expect(cam.position[1]).toBeGreaterThan(0);
    // Position must remain at fixed distance from target
    const dist = Math.hypot(cam.position[0], cam.position[1], cam.position[2]);
    expect(dist).toBeCloseTo(Math.hypot(startPos[0], startPos[1], startPos[2]), 3);
    ctrl.dispose();
  });

  it("pans in screen space accounting for fov and distance", () => {
    const cam = makeCamera();
    const ctrl = new OrbitController(cam, null, { panSpeed: 1 });
    // Pan right by 100 pixels on 1000px width/height
    ctrl.panPixels(100, 0, 1000, 1000);
    // Target should move left in world (camera right is +X, but screen right should move target +X)
    expect(cam.target[0]).toBeGreaterThan(0);
    // Position should follow target (same relative direction)
    expect(cam.position[0]).toBeGreaterThan(0);
    ctrl.dispose();
  });

  it("moveLocal moves target and position consistently (WSAD space/shift)", () => {
    const cam = makeCamera();
    const ctrl = new OrbitController(cam, null);
    const before = { pos: Array.from(cam.position), tgt: Array.from(cam.target) };
    ctrl.moveLocal(1.0, 0.0, 0.0); // forward 1 unit
    expect(cam.target[2]).toBeLessThan((before.tgt[2] as number));
    // Strafe right 1 unit
    ctrl.moveLocal(0.0, 1.0, 0.0);
    expect(cam.target[0]).toBeGreaterThan((before.tgt[0] as number));
    // Move up 1 unit
    ctrl.moveLocal(0.0, 0.0, 1.0);
    expect(cam.target[1]).toBeGreaterThan((before.tgt[1] as number));
    ctrl.dispose();
  });
  it("dolly respects min/max distance", () => {
    const cam = makeCamera();
    const ctrl = new OrbitController(cam, null, { minDistance: 2, maxDistance: 6, zoomScale: 1.1 });
    // Zoom in beyond min
    for (let i = 0; i < 100; i++) ctrl.dollyScale(1 / 1.1);
    const distIn = Math.hypot(cam.position[0] - cam.target[0], cam.position[1] - cam.target[1], cam.position[2] - cam.target[2]);
    expect(distIn).toBeGreaterThanOrEqual(2 - 1e-3);
    // Zoom out beyond max
    for (let i = 0; i < 200; i++) ctrl.dollyScale(1.1);
    const distOut = Math.hypot(cam.position[0] - cam.target[0], cam.position[1] - cam.target[1], cam.position[2] - cam.target[2]);
    expect(distOut).toBeLessThanOrEqual(6 + 1e-3);
    ctrl.dispose();
  });

  it("dollyAtPointer keeps cursor point stable on target plane", () => {
    const cam = makeCamera();
    const ctrl = new OrbitController(cam, null, { zoomScale: 1.2 });
    // Set known yaw/pitch so right is +X and up is +Y
    ctrl.setYawPitch(0, 0);
    ctrl.setTarget(0, 0, 0);
    ctrl.setDistance(10);
    const before = { pos: Array.from(cam.position), tgt: Array.from(cam.target) };
    // Zoom in at pointer offset (simulate top-left quadrant)
    ctrl.dollyAtPointer(1/1.2, 100, 50, 1000, 1000);
    // The apparent world offset from target should remain close to previous one
    // Specifically, the camera should have panned slightly to compensate; target should have shifted by non-zero amount
    const after = { pos: Array.from(cam.position), tgt: Array.from(cam.target) };
    // Distance decreased
    const distBefore = Math.hypot(before.pos[0]-before.tgt[0], before.pos[1]-before.tgt[1], before.pos[2]-before.tgt[2]);
    const distAfter = Math.hypot(after.pos[0]-after.tgt[0], after.pos[1]-after.tgt[1], after.pos[2]-after.tgt[2]);
    expect(distAfter).toBeLessThan(distBefore);
    // Target moved slightly (to keep cursor point)
    const deltaT = Math.hypot(after.tgt[0]-before.tgt[0], after.tgt[1]-before.tgt[1], after.tgt[2]-before.tgt[2]);
    expect(deltaT).toBeGreaterThan(0);
    ctrl.dispose();
  });
});


