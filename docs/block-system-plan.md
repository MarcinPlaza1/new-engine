# Block System Implementation Plan

## Overview
- Reference design: see `docs/block-system.md` for full architecture and DoD.
- Goal: coordinate engine and editor leads on dual-layer block system delivery with thin iterations.
- Scope includes data model, micro allocation, meshing, rendering overlays, editor UX, serialization, metrics, and concurrency.

## Workstream Summary
- **Engine Core (owner: Engine Lead)**: data structures, memory lifecycle, meshing, rendering, serialization, runtime integration.
- **Editor Experience (owner: Editor Lead)**: UX flows, block/micro editing commands, overlays, undo/redo, selection.
- **Shared Platform (owner: Platform Lead)**: telemetry hooks, file format versioning, QA automation, performance validation rigs.

## Phased Delivery
1. **Wave 0 - Foundations (1 sprint)**
   - Implement core block enum, micro container skeleton, allocation pool, chunk counters.
   - Stub editor outline/highlight using coarse selection only.
   - Instrument profiling scaffolding without full HUD rendering.
2. **Wave 1 - Micro Editing MVP (2 sprints)**
   - Complete DDA picking, micro palette management, editing commands, lazy allocation/free.
   - Build coarse meshing updates plus micro meshing prototype rendered in debug view.
   - Add serialization roundtrip for chunks with micro data.
3. **Wave 2 - Productionization (2-3 sprints)**
   - Final greedy meshing (coarse + micro) with occlusion correctness and GPU upload double buffering.
   - Overlay polish (cyan outline, micro grid), QA metrics dashboard, auto-fusion, stability passes.
   - Performance tuning to hit FPS/latency targets, regression harness, telemetry panels.

## Module Breakdown & Tasks

### Core Types & MicroContainer (Engine)
- Define `BlockType` enum, `MaterialId`, `MicroHandle` in shared types package.
- Implement `MicroContainer` struct with occupancy bitset, palette, packed indices, metadata, and accessor API.
- Add unit tests for packing/unpacking 4-bit indices, palette re-use, uniform detection.

### Memory Management Lifecycle (Engine)
- Build slab allocator with free list for micro containers; expose diagnostic counters.
- Integrate lazy allocation on first micro edit; seed palette from existing solid when applicable.
- Implement auto free on `filledCount` reaching zero and instrumentation hooks for profiler.
- Stress test scenario (fill/erase) validating constant memory usage and leak absence.

### World & Chunk Storage (Engine)
- Extend chunk struct with block array, micro handle table, dirty flags, versioning.
- Update streaming/loading code paths to persist micro handles and counters.
- Add invariants/validation (debug asserts) for micro count vs actual handles.

### Picking Pipeline (Engine + Editor)
- Implement coarse DDA traversal returning block hit metadata.
- Add micro DDA with local coordinate transform and half-open interval handling.
- Expose `HitType` to editor tools, include local face and micro index.
- Benchmark picking path; integrate into editor cursor highlighting logic.

### Editing Modes & Command Stack (Editor)
- Extend editor selection state to support block vs micro mode toggling.
- Implement block placement/removal commands affecting `BlockType` and dirty flags.
- Implement micro paint/erase commands with palette management, undo/redo snapshots.
- Handle palette eviction (<=16 entries) with user feedback and background remap job.

### Auto-Fusion (Engine)
- Post-edit hook checking uniform fill condition; convert to `Solid` and recycle container.
- Ensure coarse dirty flag toggled and mesh rebuild requested.
- Add regression tests for fill-to-uniform and erase-from-uniform paths.

### Meshing - Coarse Pass (Engine)
- Extend existing greedy mesher to treat uniform micro as solid and skip non-uniform micro.
- Confirm removal of duplicate faces via neighbor queries.
- Validate UV/material mapping vs atlas.

### Meshing - Micro Pass (Engine)
- Implement 8x8x8 greedy mesher with neighbor occlusion (micro-to-micro and micro-to-coarse).
- Share vertex layout with coarse mesh (scale + offset on emit).
- Create tests/scenes verifying no cracks across borders and compare triangle counts.

### Mesh Integration & GPU Upload (Engine)
- Introduce double-buffered mesh data for coarse/micro sections per chunk.
- Manage background meshing queue with cancellation on new edits.
- Hook GPU upload pipeline with command queue fences and staging buffer reuse.

### Rendering & UX Overlays (Engine + Editor)
- Draw coarse then micro meshes in main pass with shared material pipeline.
- Implement cyan wireframe/stencil outline for selected block with depth bias.
- Add micro mode overlay grid (8x8x8) and hovered sub-voxel highlight.
- Validate overlay stability (no flicker) under camera movement.

### Material & Shader Integration (Engine)
- Extend material atlas to ensure IDs line up with micro palette entries.
- Update shaders to branch on scale flag/material ID for normal/UV logic.
- Handle palette updates by triggering micro mesh rebuild and GPU buffer refresh.

### Serialization & IO (Engine + Platform)
- Define chunk binary format version with micro sections (bitset, palette, indices).
- Implement read/write and regression tests comparing hashes pre/post roundtrip.
- Document migration strategy for future format versions.

### Profiling, Telemetry & HUD (Engine + Platform)
- Collect counters: live micro containers, fill ratio, triangles, meshing/upload timings.
- Surface HUD overlay with frame timing graph and toggles.
- Pipe metrics into telemetry exporters (Prometheus or in-engine stats buffer).

### Concurrency & Stability (Engine)
- Ensure per-chunk job queue with cancellation; guard edits vs meshing via locks/RW locks.
- Synchronize GPU uploads with fences; prevent buffer mutation mid-draw.
- Run long-duration fuzz test (random edits + camera) and TSan/ASan builds.

### QA & Tooling (Shared)
- Build deterministic regression scenes (checkerboard, diagonal rays, full micro fill/erase).
- Automate picking accuracy tests (99.9% target) within integration test suite.
- Extend CI to capture HUD metrics snapshots for performance trend tracking.

## Dependencies & Integration Points
- Material atlas update must land before final meshing to avoid palette mismatches.
- Serialization changes require coordination with backend storage format upgrades.
- Telemetry/HUD relies on Platform team to expose data sinks and dashboards.
- Editor command stack changes require UX sign-off for palette eviction workflow.

## Sign-off & Next Checkpoints
- Leads to review and confirm scope split during weekly architecture sync.
- Track progress in roadmap under Engine and Editor workstreams with Wave milestones.
- After Wave 1, reassess performance metrics and adjust Wave 2 backlog if needed.
