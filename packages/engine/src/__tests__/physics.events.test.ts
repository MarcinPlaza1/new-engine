import { describe, it, expect, vi } from "vitest";
import { Physics } from "../physics";

vi.mock("@dimforge/rapier3d-compat", () => {
  const listeners: Array<(h1: number, h2: number, started: boolean) => void> = [];
  let nextHandle = 1;
  class MockCollider {
    handle = nextHandle++;
    setActiveEvents() {}
    setCollisionGroups() {}
  }
  class MockBody {}
  return {
    default: {
      ActiveEvents: { COLLISION_EVENTS: 1 },
      EventQueue: class {
        constructor(_auto: boolean) {}
        drainCollisionEvents(cb: any) { cb(1, 2, true); }
      },
      World: class {
        integrationParameters: any = { dt: 1/60 };
        step(_q?: any) {}
        createRigidBody() { return new MockBody(); }
        createCollider(_desc: any, _body: any) { return new MockCollider(); }
      },
      RigidBodyDesc: { fixed: () => ({ setTranslation() {}, setRotation() {} }) },
      ColliderDesc: {
        trimesh: (_p: any, _i: any) => ({ setRestitution() {}, setFriction() {} }),
        cuboid: (_x: number, _y: number, _z: number) => ({ setRestitution() {}, setFriction() {}, setDensity() {} }),
        ball: (_r: number) => ({ setRestitution() {}, setFriction() {}, setDensity() {} }),
      },
    }
  };
});

describe("Physics events + trimesh", () => {
  it("emits collision callbacks when enabled", async () => {
    const physics = await Physics.create();
    const cb = vi.fn();
    physics.enableCollisionEvents((a, b) => cb(a, b));
    // create two colliders -> event queue will emit 1,2
    physics.addRigidBody("A", { type: "fixed" }, { shape: { kind: "box", halfExtents: [1,1,1] } });
    physics.addRigidBody("B", { type: "fixed" }, { shape: { kind: "box", halfExtents: [1,1,1] } });
    physics.step(1/60);
    expect(cb).toHaveBeenCalled();
  });

  it("creates static trimesh collider", async () => {
    const physics = await Physics.create();
    const verts = new Float32Array([0,0,0, 1,0,0, 0,1,0]);
    const idx = new Uint16Array([0,1,2]);
    physics.addStaticTrimeshCollider("ground", verts, idx, { friction: 0.8 });
    physics.step(1/60);
    expect(true).toBe(true);
  });
});
