## Physics Integration with Voxel Editing

### Engine Physics Stack
- Uses Rapier3D (compat) for rigid bodies and colliders.
- `Engine.enablePhysics()` initializes the world; bodies and colliders can be added per entity or procedurally.

### Voxel Colliders
Two collider paths:
- **Coarse voxels**: chunk quads are greedy-meshed; triangles are grouped by `materialId` and turned into static triangle-mesh colliders. Controlled by `voxelPhysicsConfig.buildCoarse`.
- **Micro voxels**: when a block is micro, meshed geometry for that micro container can be turned into static colliders. Controlled by `voxelPhysicsConfig.buildMicro`.

Configuration:
```ts
engine.configureVoxelPhysics({ chunkSize: 32, buildCoarse: true, buildMicro: true });
```

### Live Updates During Editing
- Coarse edits (place/remove): the editor calls `requestVoxelRebuildAround` which notifies rendering; when physics is enabled and coarse colliders are used, host should rebuild/update the affected chunk collider after batch edits for performance.
- Micro edits (paint/erase): when `buildMicro` is enabled, micro collider upserts/removals are handled together with micro mesh updates. When a micro block collapses back to solid/air, its micro collider is removed.

### Materials and Collider Properties
- The engine supports per-material presets for friction/restitution. When generating colliders, triangles are split by material id and assigned the preset.
- Collision groups/masks can be set via `addRigidBody`/`upsert*Collider` helpers.

### Best Practices
- Batch voxel edits during drags and update colliders once on release.
- Use `collapseMicroIfUniform` aggressively to reduce collider count and improve performance.
- Keep `chunkSize` aligned with your world chunking to limit collider rebuild scope.


