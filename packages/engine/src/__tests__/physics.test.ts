import { describe, it, expect, vi, beforeEach } from "vitest";
import { Physics } from "../physics";

// Mock Rapier compat to avoid WASM
vi.mock("@dimforge/rapier3d-compat", () => {
  class MockBody {
    private _t = { x: 0, y: 0, z: 0 };
    private _q = { x: 0, y: 0, z: 0, w: 1 };
    setNextKinematicTranslation(v: any) { this._t = { ...v }; }
    setNextKinematicRotation(q: any) { this._q = { ...q }; }
    translation() { return this._t; }
    rotation() { return this._q as any; }
  }
  return {
    default: {
      init: async () => {},
      World: class {
        integrationParameters: any = { dt: 1/60 };
        bodies: any[] = [];
        step() {}
        createRigidBody() { const b = new MockBody(); this.bodies.push(b); return b; }
        createCollider() { return { id: Math.random() }; }
        removeRigidBody() {}
        removeCollider() {}
      },
      RigidBodyDesc: {
        dynamic: () => ({ setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
        fixed: () => ({ setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
        kinematicPositionBased: () => ({ setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
        kinematicVelocityBased: () => ({ setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
      },
      ColliderDesc: {
        cuboid: () => ({ setRestitution() {}, setFriction() {}, setDensity() {} }),
        ball: () => ({ setRestitution() {}, setFriction() {}, setDensity() {} }),
      }
    }
  };
});

describe("Physics wrapper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("steps world and syncs transforms", async () => {
    const physics = await Physics.create();
    physics.addRigidBody("e1", { type: "kinematicPosition" }, { shape: { kind: "box", halfExtents: [0.5, 0.5, 0.5] }});
    physics.setKinematicTarget("e1", [1, 2, 3], [0, 0, 0]);
    physics.step(1/60);
    let updated: any = {};
    physics.syncSceneEntities({ setEntityTransform: (id, t) => { updated[id] = t; } });
    expect(updated["e1"].position).toEqual([1, 2, 3]);
  });
});


