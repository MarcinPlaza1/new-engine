import { describe, it, expect, vi, beforeEach } from "vitest";
import { Physics } from "../physics";

// Extended mock Rapier with simple gravity integration for dynamics
class MockBody {
  _t = { x: 0, y: 0, z: 0 };
  _q = { x: 0, y: 0, z: 0, w: 1 };
  _v = { x: 0, y: 0, z: 0 };
  _dynamic = true;
  setNextKinematicTranslation(v: any) { this._t = { ...v }; this._dynamic = false; }
  setNextKinematicRotation(q: any) { this._q = { ...q }; this._dynamic = false; }
  translation() { return this._t; }
  rotation() { return this._q as any; }
}

const colliderCreates: any[] = [];

vi.mock("@dimforge/rapier3d-compat", () => {
  return {
    default: {
      init: async () => {},
      World: class {
        integrationParameters: any = { dt: 1/60 };
        bodies: MockBody[] = [];
        gravity = { x: 0, y: -9.81, z: 0 };
        constructor(g: any) { this.gravity = g; }
        step() {
          // naive Euler for dynamics
          for (const b of this.bodies) {
            if ((b as any)._dynamic) {
              const dt = this.integrationParameters.dt ?? 1/60;
              b._v.x += this.gravity.x * dt;
              b._v.y += this.gravity.y * dt;
              b._v.z += this.gravity.z * dt;
              b._t.x += b._v.x * dt;
              b._t.y += b._v.y * dt;
              b._t.z += b._v.z * dt;
            }
          }
        }
        createRigidBody(desc: any) {
          const b = new MockBody();
          // mark dynamic only when requested
          const kind = desc?.__kind ?? "dynamic";
          (b as any)._dynamic = kind === "dynamic";
          this.bodies.push(b);
          return b;
        }
        createCollider(desc: any, _body: any) { colliderCreates.push(desc); return { id: Math.random(), desc }; }
        removeRigidBody(body: any) { const i = this.bodies.indexOf(body); if (i >= 0) this.bodies.splice(i, 1); }
        removeCollider(_c: any) {}
      },
      RigidBodyDesc: {
        dynamic: () => ({ __kind: "dynamic", setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
        fixed: () => ({ __kind: "fixed", setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
        kinematicPositionBased: () => ({ __kind: "kinematic", setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
        kinematicVelocityBased: () => ({ __kind: "kinematic", setTranslation() {}, setRotation() {}, lockRotations() {}, setLinearDamping() {}, setAngularDamping() {} }),
      },
      ColliderDesc: {
        cuboid: (x: number, y: number, z: number) => ({ kind: "box", x, y, z, setRestitution() {}, setFriction() {}, setDensity() {} }),
        ball: (r: number) => ({ kind: "ball", r, setRestitution() {}, setFriction() {}, setDensity() {} }),
      }
    }
  };
});

beforeEach(() => {
  colliderCreates.length = 0;
});

describe("Physics extended", () => {
  it("gravity moves dynamic body, fixed stays", async () => {
    const physics = await Physics.create();
    physics.addRigidBody("dyn", { type: "dynamic", position: [0, 0, 0] }, { shape: { kind: "box", halfExtents: [0.5, 0.5, 0.5] } });
    physics.addRigidBody("fix", { type: "fixed", position: [0, 0, 0] }, { shape: { kind: "box", halfExtents: [0.5, 0.5, 0.5] } });
    const updated: Record<string, any> = {};
    for (let i = 0; i < 10; i++) {
      physics.step(1/60);
      physics.syncSceneEntities({ setEntityTransform: (id, t) => updated[id] = t });
    }
    expect(updated["dyn"].position![1]).toBeLessThan(0);
    expect(updated["fix"].position![1]).toBe(0);
  });

  it("kinematic targets update position and sync", async () => {
    const physics = await Physics.create();
    physics.addRigidBody("k", { type: "kinematicPosition", position: [0, 0, 0] }, { shape: { kind: "ball", radius: 1 } });
    // Use a small single-axis rotation to avoid Euler ambiguity
    physics.setKinematicTarget("k", [3, 4, 5], [0.1, 0.0, 0.0]);
    physics.step(1/60);
    let got: any = {};
    physics.syncSceneEntities({ setEntityTransform: (id, t) => { got[id] = t; } });
    expect(got["k"].position).toEqual([3, 4, 5]);
    const r = got["k"].rotation as [number, number, number];
    expect(Array.isArray(r) && r.length === 3).toBe(true);
    expect(Math.abs(r[0] - 0.1)).toBeLessThan(1e-4);
    expect(Math.abs(r[1] - 0.0)).toBeLessThan(1e-4);
    expect(Math.abs(r[2] - 0.0)).toBeLessThan(1e-4);
  });

  it("collider params are respected for box/ball", async () => {
    const physics = await Physics.create();
    physics.addRigidBody("c1", { type: "dynamic" }, { shape: { kind: "box", halfExtents: [1, 2, 3] }, restitution: 0.5, friction: 0.2, density: 2 });
    physics.addRigidBody("c2", { type: "dynamic" }, { shape: { kind: "ball", radius: 2 }, restitution: 0.1 });
    expect(colliderCreates.some(c => c.kind === "box" && c.x === 1 && c.y === 2 && c.z === 3)).toBe(true);
    expect(colliderCreates.some(c => c.kind === "ball" && c.r === 2)).toBe(true);
  });

  it("removing a body stops syncing updates", async () => {
    const physics = await Physics.create();
    physics.addRigidBody("rm", { type: "dynamic", position: [0, 0, 0] }, { shape: { kind: "box", halfExtents: [0.5, 0.5, 0.5] } });
    physics.removeRigidBody("rm");
    physics.step(1/60);
    const got: any = {};
    physics.syncSceneEntities({ setEntityTransform: (id, t) => { got[id] = t; } });
    expect(got["rm"]).toBeUndefined();
  });
});


