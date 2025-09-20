export type Vec3 = [number, number, number];

export type BodyType = "dynamic" | "fixed" | "kinematicPosition" | "kinematicVelocity";

export interface PhysicsBodyOptions {
  type?: BodyType;
  position?: Vec3;
  rotationEuler?: Vec3; // radians, XYZ order
  lockRotations?: boolean;
  linearDamping?: number;
  angularDamping?: number;
}

export type ColliderShape =
  | { kind: "box"; halfExtents: Vec3 }
  | { kind: "ball"; radius: number };

export interface ColliderOptions {
  shape: ColliderShape;
  restitution?: number;
  friction?: number;
  density?: number;
}

/** Lightweight Rapier wrapper with entity mapping and scene sync helpers. */
export class Physics {
  private RAPIER: any;
  private world: any;
  private entityToBody = new Map<string, any>();
  private entityToCollider = new Map<string, any>();
  private gravity: Vec3;
  private eventQueue: any | null = null;
  private onCollision: ((a: string, b: string) => void) | null = null;
  private onCollisionStart: ((a: string, b: string) => void) | null = null;
  private onCollisionEnd: ((a: string, b: string) => void) | null = null;

  private constructor(RAPIER: any, world: any, gravity: Vec3) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.gravity = gravity;
  }

  static async create(options?: { gravity?: Vec3 }): Promise<Physics> {
    const gravity: Vec3 = options?.gravity ?? [0, -9.81, 0];
    const mod = (await import("@dimforge/rapier3d-compat")) as any;
    const RAPIER = (mod?.default ?? mod) as any;
    if (typeof RAPIER.init === "function") {
      await RAPIER.init();
    }
    const world = new RAPIER.World({ x: gravity[0], y: gravity[1], z: gravity[2] });
    return new Physics(RAPIER, world, gravity);
  }

  dispose() {
    try {
      for (const collider of this.entityToCollider.values()) {
        this.world.removeCollider(collider, true);
      }
      for (const body of this.entityToBody.values()) {
        this.world.removeRigidBody(body);
      }
    } catch {}
    this.entityToBody.clear();
    this.entityToCollider.clear();
    // Allow GC of WASM resources
    (this.world as any) = null;
    (this.RAPIER as any) = null;
  }

  step(dt: number) {
    if (!this.world) return;
    try {
      if ((this.world as any).timestep != null) {
        (this.world as any).timestep = dt;
      } else if ((this.world as any).integrationParameters) {
        (this.world as any).integrationParameters.dt = dt;
      }
    } catch {}
    if (this.eventQueue) {
      this.world.step(this.eventQueue);
      this.drainCollisionEvents();
    } else {
      this.world.step();
    }
  }

  addRigidBody(entityId: string, bodyOptions?: PhysicsBodyOptions, colliderOptions?: ColliderOptions & { groups?: { membership: number; mask: number } }) {
    const R = this.RAPIER;
    const type = bodyOptions?.type ?? "dynamic";
    let desc: any;
    switch (type) {
      case "fixed":
        desc = R.RigidBodyDesc.fixed();
        break;
      case "kinematicPosition":
        desc = R.RigidBodyDesc.kinematicPositionBased();
        break;
      case "kinematicVelocity":
        desc = R.RigidBodyDesc.kinematicVelocityBased();
        break;
      case "dynamic":
      default:
        desc = R.RigidBodyDesc.dynamic();
        break;
    }
    const p = bodyOptions?.position ?? [0, 0, 0];
    desc.setTranslation(p[0], p[1], p[2]);
    if (bodyOptions?.rotationEuler) {
      const q = eulerXyzToQuaternion(bodyOptions.rotationEuler);
      if (typeof desc.setRotation === "function") {
        desc.setRotation(q, true);
      }
    }
    if (bodyOptions?.lockRotations) desc.lockRotations();
    if (typeof bodyOptions?.linearDamping === "number") desc.setLinearDamping(bodyOptions.linearDamping);
    if (typeof bodyOptions?.angularDamping === "number") desc.setAngularDamping(bodyOptions.angularDamping);

    const body = this.world.createRigidBody(desc);
    this.entityToBody.set(entityId, body);

    if (colliderOptions) {
      const colliderDesc = this.createColliderDesc(colliderOptions);
      const collider = this.world.createCollider(colliderDesc, body);
      this.entityToCollider.set(entityId, collider);
      // Tag collider with owner for event routing
      try { collider.setActiveEvents?.(this.RAPIER.ActiveEvents.COLLISION_EVENTS); } catch {}
      if (colliderOptions.groups) {
        // Rapier expects a 32-bit group: (membership << 16) | mask
        const g = ((colliderOptions.groups.membership & 0xFFFF) << 16) | (colliderOptions.groups.mask & 0xFFFF);
        try { collider.setCollisionGroups?.(g); } catch {}
      }
    }
  }

  removeRigidBody(entityId: string) {
    const collider = this.entityToCollider.get(entityId);
    if (collider) {
      try { this.world.removeCollider(collider, true); } catch {}
      this.entityToCollider.delete(entityId);
    }
    const body = this.entityToBody.get(entityId);
    if (body) {
      try { this.world.removeRigidBody(body); } catch {}
      this.entityToBody.delete(entityId);
    }
  }

  /** Set linear velocity of a body (dynamic or kinematic-velocity). */
  setLinearVelocity(entityId: string, velocity: Vec3) {
    const body = this.entityToBody.get(entityId);
    if (!body) return;
    try {
      body.setLinvel({ x: velocity[0], y: velocity[1], z: velocity[2] }, true);
    } catch {}
  }

  /** Get linear velocity of a body, if available. */
  getLinearVelocity(entityId: string): Vec3 | null {
    const body = this.entityToBody.get(entityId);
    if (!body) return null;
    try {
      const v = body.linvel();
      return [v.x as number, v.y as number, v.z as number];
    } catch {}
    return null;
  }

  removeCollider(colliderId: string) {
    const collider = this.entityToCollider.get(colliderId);
    if (collider) {
      try { this.world.removeCollider(collider, true); } catch {}
      this.entityToCollider.delete(colliderId);
    }
  }

  /** Updates kinematic target for a body (use with kinematicPosition type). */
  setKinematicTarget(entityId: string, position?: Vec3, rotationEuler?: Vec3) {
    const body = this.entityToBody.get(entityId);
    if (!body) return;
    const t = body.translation();
    const q = body.rotation();
    const nx = position ? position[0] : t.x;
    const ny = position ? position[1] : t.y;
    const nz = position ? position[2] : t.z;
    let nq = q;
    if (rotationEuler) nq = eulerXyzToQuaternion(rotationEuler);
    if (typeof body.setNextKinematicTranslation === "function" && typeof body.setNextKinematicRotation === "function") {
      body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
      body.setNextKinematicRotation(nq);
    }
  }

  /** Copy body transforms into the provided scene using its public transform mutator. */
  syncSceneEntities(scene: { setEntityTransform: (id: string, t: { position?: Vec3; rotation?: Vec3 }) => void }) {
    for (const [id, body] of this.entityToBody.entries()) {
      const tr = body.translation();
      const rot = body.rotation(); // quaternion
      const euler = quaternionToEulerXyz(rot);
      scene.setEntityTransform(id, { position: [tr.x, tr.y, tr.z], rotation: euler });
    }
  }

  private createColliderDesc(options: ColliderOptions): any {
    const R = this.RAPIER;
    let desc: any;
    if (options.shape.kind === "box") {
      const h = options.shape.halfExtents;
      desc = R.ColliderDesc.cuboid(h[0], h[1], h[2]);
    } else if (options.shape.kind === "ball") {
      desc = R.ColliderDesc.ball(options.shape.radius);
    }
    if (typeof options.restitution === "number") desc.setRestitution(options.restitution);
    if (typeof options.friction === "number") desc.setFriction(options.friction);
    if (typeof options.density === "number") desc.setDensity(options.density);
    return desc;
  }

  // Collision events API
  enableCollisionEvents(onCollision: (a: string, b: string) => void, onStart?: (a: string, b: string) => void, onEnd?: (a: string, b: string) => void) {
    this.onCollision = onCollision;
    this.onCollisionStart = onStart ?? null;
    this.onCollisionEnd = onEnd ?? null;
    if (this.RAPIER && !this.eventQueue) {
      try { this.eventQueue = new this.RAPIER.EventQueue(true); } catch { this.eventQueue = null; }
    }
  }

  private drainCollisionEvents() {
    if (!this.eventQueue || !this.onCollision) return;
    const handleToEntity = new Map<number, string>();
    for (const [id, collider] of this.entityToCollider.entries()) {
      const h = collider.handle ?? collider.colliderHandle;
      if (typeof h === "number") handleToEntity.set(h, id);
    }
    try {
      this.eventQueue.drainCollisionEvents((h1: number, h2: number, started: boolean) => {
        const a = handleToEntity.get(h1);
        const b = handleToEntity.get(h2);
        if (a && b) {
          this.onCollision?.(a, b);
          if (started) this.onCollisionStart?.(a, b);
          else this.onCollisionEnd?.(a, b);
        }
      });
    } catch {}
  }

  // Static triangle-mesh collider from mesh data (world-space positions)
  addStaticTrimeshCollider(
    entityId: string,
    triangles: Float32Array,
    indices: Uint16Array | Uint32Array,
    params?: { restitution?: number; friction?: number; groups?: { membership: number; mask: number } }
  ) {
    const R = this.RAPIER;
    const body = this.entityToBody.get(entityId);
    // Ensure fixed body exists
    const fixed = body ?? this.world.createRigidBody(R.RigidBodyDesc.fixed());
    if (!body) this.entityToBody.set(entityId, fixed);
    // Replace existing collider if present
    const existing = this.entityToCollider.get(entityId);
    if (existing) {
      try { this.world.removeCollider(existing, true); } catch {}
      this.entityToCollider.delete(entityId);
    }
    const col = R.ColliderDesc.trimesh(triangles, indices);
    if (params?.restitution != null) col.setRestitution(params.restitution);
    if (params?.friction != null) col.setFriction(params.friction);
    const collider = this.world.createCollider(col, fixed);
    this.entityToCollider.set(entityId, collider);
    try { collider.setActiveEvents?.(this.RAPIER.ActiveEvents.COLLISION_EVENTS); } catch {}
    if (params?.groups) {
      const g = ((params.groups.membership & 0xFFFF) << 16) | (params.groups.mask & 0xFFFF);
      try { collider.setCollisionGroups?.(g); } catch {}
    }
  }

  // Pool-aware helpers: ensure body and upsert colliders with separate ids
  ensureFixedBody(bodyId: string): any {
    const R = this.RAPIER;
    let body = this.entityToBody.get(bodyId);
    if (!body) {
      body = this.world.createRigidBody(R.RigidBodyDesc.fixed());
      this.entityToBody.set(bodyId, body);
    }
    return body;
  }

  ensureFixedBodyAt(bodyId: string, position?: Vec3): any {
    const body = this.ensureFixedBody(bodyId);
    if (position) {
      try { body.setTranslation({ x: position[0], y: position[1], z: position[2] }, true); } catch {}
    }
    return body;
  }

  upsertTrimeshCollider(
    colliderId: string,
    bodyId: string,
    triangles: Float32Array,
    indices: Uint16Array | Uint32Array,
    params?: { restitution?: number; friction?: number; groups?: { membership: number; mask: number } }
  ) {
    const body = this.ensureFixedBody(bodyId);
    const existing = this.entityToCollider.get(colliderId);
    if (existing) {
      try { this.world.removeCollider(existing, true); } catch {}
      this.entityToCollider.delete(colliderId);
    }
    const col = this.RAPIER.ColliderDesc.trimesh(triangles, indices);
    if (params?.restitution != null) col.setRestitution(params.restitution);
    if (params?.friction != null) col.setFriction(params.friction);
    const collider = this.world.createCollider(col, body);
    this.entityToCollider.set(colliderId, collider);
    try { collider.setActiveEvents?.(this.RAPIER.ActiveEvents.COLLISION_EVENTS); } catch {}
    if (params?.groups) {
      const g = ((params.groups.membership & 0xFFFF) << 16) | (params.groups.mask & 0xFFFF);
      try { collider.setCollisionGroups?.(g); } catch {}
    }
  }

  upsertHeightfieldCollider(
    colliderId: string,
    bodyId: string,
    rows: number,
    cols: number,
    heights: Float32Array,
    scale: { x: number; y: number; z: number },
    params?: { restitution?: number; friction?: number; groups?: { membership: number; mask: number };
               bodyPosition?: Vec3 }
  ) {
    const body = this.ensureFixedBodyAt(bodyId, params?.bodyPosition);
    const existing = this.entityToCollider.get(colliderId);
    if (existing) {
      try { this.world.removeCollider(existing, true); } catch {}
      this.entityToCollider.delete(colliderId);
    }
    const col = this.RAPIER.ColliderDesc.heightfield(rows, cols, heights, scale);
    if (params?.restitution != null) col.setRestitution(params.restitution);
    if (params?.friction != null) col.setFriction(params.friction);
    const collider = this.world.createCollider(col, body);
    this.entityToCollider.set(colliderId, collider);
    try { collider.setActiveEvents?.(this.RAPIER.ActiveEvents.COLLISION_EVENTS); } catch {}
    if (params?.groups) {
      const g = ((params.groups.membership & 0xFFFF) << 16) | (params.groups.mask & 0xFFFF);
      try { collider.setCollisionGroups?.(g); } catch {}
    }
  }
}

// Math helpers
function eulerXyzToQuaternion(e: Vec3) {
  const [rx, ry, rz] = e;
  const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
  // XYZ order
  const qx = { x: sx, y: 0, z: 0, w: cx } as any;
  const qy = { x: 0, y: sy, z: 0, w: cy } as any;
  const qz = { x: 0, y: 0, z: sz, w: cz } as any;
  return multiplyQuat(multiplyQuat(qx, qy), qz);
}

function quaternionToEulerXyz(q: { x: number; y: number; z: number; w: number }): Vec3 {
  const { x, y, z, w } = q;
  // roll (X)
  const sinr = 2 * (w * x + y * z);
  const cosr = 1 - 2 * (x * x + y * y);
  const rx = Math.atan2(sinr, cosr);
  // pitch (Y)
  const sinp = 2 * (w * y - z * x);
  const ry = Math.abs(sinp) >= 1 ? Math.sign(sinp) * Math.PI / 2 : Math.asin(sinp);
  // yaw (Z)
  const siny = 2 * (w * z + x * y);
  const cosy = 1 - 2 * (y * y + z * z);
  const rz = Math.atan2(siny, cosy);
  return [rx, ry, rz];
}

function multiplyQuat(a: { x: number; y: number; z: number; w: number }, b: { x: number; y: number; z: number; w: number }) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  } as any;
}

export type { PhysicsBodyOptions as RigidBodyOptions, ColliderOptions as PhysicsColliderOptions };


