Tak,# Dual-Layer Block System Architecture

## 1. Vision Summary
- Dual-resolution world built from coarse 1x1x1 blocks with on-demand micro detail (8x8x8 grid) inside selected blocks.
- Editor UX: select block -> highlight full block bounds with translucent cyan outline -> toggle micro mode to sculpt sub-voxels.
- Memory efficiency: only allocate Micro containers when at least one sub-voxel is filled; reclaim instantly when emptied or uniform solid.
- Rendering pipeline keeps coarse and micro meshes separate but visually seamless via shared material atlas and synchronized updates.

## 2. Component Overview

### 2.1 Core Types
- `BlockType = Air | Solid(materialId: uint16) | Micro(handle: MicroHandle)`.
- `MICRO_RES = 8`, `MICRO_CELL_COUNT = 512`.
- `MaterialId` indexes into global atlas compatible with 16-entry micro palettes.
- `MicroHandle` references pooled `MicroContainer` instances (see 2.2).
- **DoD:** enum exposed in shared engine types; zero-cost switch between coarse and micro logic; serialization helpers for all variants.

TypeScript (shared `@ugc/types`):

```typescript
export type MaterialId = number; // uint16 in practice
export const MICRO_RES = 8 as const; // 8x8x8
export const MICRO_CELL_COUNT = MICRO_RES * MICRO_RES * MICRO_RES; // 512

export type Face = "px" | "nx" | "py" | "ny" | "pz" | "nz";

export interface AirBlock { kind: "air" }
export interface SolidBlock { kind: "solid"; materialId: MaterialId }
export interface MicroBlock { kind: "micro"; handle: number /* resolved by @ugc/voxels pool */ }
export type Block = AirBlock | SolidBlock | MicroBlock;

export interface CoarseHit { type: "coarse"; block: [number, number, number]; face: Face; t: number }
export interface MicroHit { type: "micro"; block: [number, number, number]; cell: number; localFace: Face; t: number }
export type RayHit = CoarseHit | MicroHit | null;
```

### 2.2 MicroContainer Layout
- Occupancy bitset: 512 bits (64 B) marking which sub-voxels are active.
- Palette: up to 16 `MaterialId` entries (packed array + `paletteCount`).
- Indices: 4-bit material index per occupied sub-voxel, tightly packed and aligned to bytes (nibbles). Stored only for set bits, compacted sequentially.
- Metadata: `filledCount` (0..512), `isUniform` flag, `uniformMaterialId` (valid when uniform), generation counter for change detection.
- Layout target: <= 512 B per fully filled micro block including allocator overhead.
- **DoD:** memory layout defined in engine docs, unit tests cover packing/unpacking, and perf benchmark ensures <10 ns access per sub-voxel on average.

Reference implementation (`@ugc/voxels`):

```typescript
export class MicroContainer {
  static readonly MaxPaletteSize = 16;
  // occupancy: 512-bit (16 * u32), palette: up to 16 MaterialId, indices: 4-bit packed by rank
  setCell(index: number, materialId: number): void;
  clearCell(index: number): void;
  getMaterialAt(index: number): number | null;
  getFilledCount(): number;
  getUniformMaterial(): number | null; // returns material when 512/512 same
}
```

### 2.3 Memory Management Lifecycle
- Pool allocator for `MicroContainer` (fixed-size slabs) with free list to avoid fragmentation.
- Lazy allocation on first micro edit: allocate container, zero occupancy, seed palette with parent solid material if any.
- Deallocate when `filledCount` drops to 0 or after auto-fusion converts to `Solid`.
- Global counters: total micro containers, per-chunk micro count, pooled capacity.
- Hook `onAllocate` / `onFree` to update chunk dirty flags and profiling.
- **DoD:** no leaks after repetitive fill/erase cycles (stress test); allocation path amortized O(1); instrumentation reports live vs pooled counts in HUD.

### 2.4 World and Chunk Storage
- Chunk dimensions configurable (32^3 default, option for 64^3). Each chunk stores flat array of `BlockType`.
- `ChunkState`: block array, optional `MicroContainer` handles, dirty flags (`dirtyMeshCoarse`, `dirtyMeshMicro`), `microCount`, and version for streaming.
- Neighbor references cached for meshing occlusion tests.
- Persistence layer streams chunks in/out (not covered here) but must retain micro handles across loads.
- **DoD:** chunk load/save preserves micro data; dirty flags flip on edits; micro count matches actual live handles (validated by assert in debug builds).

## 3. Interaction and Editing Pipeline

### 3.1 Picking (Coarse + Micro DDA)
- Stage 1: world-space DDA against coarse grid (standard voxel traversal) returning hit block position, face normal, and entry distance.
- Stage 2: if hit block is `Micro`, transform ray into local [0,1)^3 coordinates (scale by 1/8) and run secondary DDA over 8^3 grid using occupancy bitset for early exit.
- Outputs: `HitType = CoarseBlock | MicroCell`, block coordinates, face direction, and for micro hits the sub-voxel index (0..511) plus local face.
- Edge handling uses half-open intervals to avoid double hits on shared faces.
- **DoD:** analytic tests cover axis-aligned, diagonal, and grazing rays; micro hit accuracy >= 99.9% vs reference scenes; picking latency < 0.1 ms per query on target hardware.

### 3.2 Editing Modes
- Block mode: place/remove `Air` or `Solid`. Converting `Micro` to `Solid` clears handle through auto-fusion flow (see 3.3).
- Micro mode: painting/erasing sub-voxels, flood fill, material picker, palette management (reuse index if material already present, add new entry otherwise).
- Palette eviction strategy when exceeding 16 materials: prefer reusing closest existing material or prompt user; background job can reindex micro mesh when palette shrinks.
- Command stack integration: each edit (coarse or micro) encapsulated as undoable command storing before/after state, including palette diffs.
- Dirty flag updates: coarse edits mark `dirtyMeshCoarse`; micro edits mark micro dirty plus coarse when transitioning uniform/non-uniform.
- **DoD:** first micro edit allocates container; clearing last sub-voxel frees container; undo/redo restores palette and occupancy; stress UI test confirms no crashes after 1000 ops.

### 3.3 Auto-Fusion Rules
- Triggered after each micro edit or batch operation.
- Condition: `filledCount == 512` AND all occupied indices reference same palette entry; fallback if `paletteCount == 1`.
- Action: replace block with `Solid(uniformMaterialId)`, enqueue coarse mesh rebuild, release micro container back to pool.
- Execution runs on worker thread but must lock chunk before swapping block data to avoid race with edits.
- **DoD:** fusion completes < 1 ms after condition met; mesh rebuild produces no cracks; integration tests verify fusion after fill and reversion after erase.

## 4. Meshing Strategy

### 4.1 Coarse Greedy Meshing
- Run greedy meshing per axis over chunk blocks, skipping `Air` and non-uniform `Micro`.
- `Micro` that is uniform solid treated as `Solid` with same material, enabling large quads.
- Neighbor checks eliminate shared faces between adjacent solids to avoid z-fighting.
- UV mapping derived from material atlas, using atlas metadata for orientation consistency.
- **DoD:** regression tests ensure no duplicate quads; profiling shows <= 1.0 ms p95 per chunk; matches existing render material pipeline.

### 4.2 Micro Greedy Meshing
- Operates on 8x8x8 volume in block-local space with scale 1/8.
- For each axis, build mask of visible faces considering occupancy and neighbors:
  - Inside same micro: check adjacent sub-voxel occupancy.
  - Neighboring block: if neighbor is `Micro`, sample its border occupancy; if `Solid`, treat as full occluder; if `Air`, face visible.
- Half-open grid ensures faces align at shared boundaries; reuse global vertex layout with position scaled and offset by block origin.
- Greedy pass merges contiguous quads with identical material index; reuse palette to resolve actual `MaterialId` at emit time.
- **DoD:** integration tests verify no cracks at micro-to-micro and micro-to-coarse transitions; meshing cost <= 1.5 ms p95 for fully detailed block.

API (`@ugc/voxels`):

```typescript
export interface MicroSampler {
  isFilled: (x: number, y: number, z: number) => boolean;
  materialOf: (x: number, y: number, z: number) => number;
}
export interface NeighborQuery {
  isNeighborFilled: (x: number, y: number, z: number) => boolean;
  neighborMaterialOf: (x: number, y: number, z: number) => number;
}
export function greedyMeshMicro(sampler: MicroSampler, neighbors: NeighborQuery): Quad[];
```

### 4.3 Mesh Integration and Upload
- Maintain separate mesh buffers (or sections) for coarse and micro geometry, optionally with material flag or scale attribute.
- Double-buffer mesh data per chunk: background worker builds new buffers, main thread swaps handles and uploads to GPU (WebGPU queue) with staging buffer reuse.
- Dirty flags reset after successful upload; partial rebuild supported (e.g., micro only).
- **DoD:** render thread never stalls > 0.2 ms on swap; uploads <= 0.5 ms p95; no visual popping during rebuilds (verified via capture).

## 5. Rendering and UX Overlays
- Main render pass draws coarse then micro meshes using shared pipeline; micro quads scaled by 1/8 and offset by block origin.
- Selection outline: translucent cyan box (wireframe gizmo or stencil + inflated box) anchored to coarse block bounds; depth bias to avoid z-fighting.
- Micro mode overlay: render subtle 8x8x8 grid aligned with selected block, highlight targeted sub-voxel with emissive tint.
- Overlays respect camera motion; IDs for selected block/sub-voxel stable across frames.
- **DoD:** outline never flickers (manual QA); overlay render cost <= 0.3 ms p95; depth test passes confirm no z-fighting.

WGSL overlay (engine `overlay.wgsl`):

```wgsl
@group(0) @binding(0) var<uniform> mvp : mat4x4<f32>;
@group(0) @binding(1) var<uniform> color : vec4<f32>;
@vertex fn vs_main(@location(0) position: vec3<f32>) -> @builtin(position) vec4<f32> {
  return mvp * vec4<f32>(position, 1.0);
}
@fragment fn fs_main() -> @location(0) vec4<f32> { return color; }
```

## 6. Material and Shader Model
- Global material atlas keyed by `MaterialId`; supports both coarse blocks and micro palette indices.
- Micro meshing resolves palette indices to `MaterialId` during vertex emission; coarse uniform micro uses same path as standard solids.
- Shader receives material ID plus scale flag to choose correct normal/UV logic; optional normal maps loaded from atlas metadata.
- Palette updates trigger dependent micro mesh rebuild to propagate new material assignment.
- **DoD:** lighting consistent between coarse and micro surfaces; shader unit tests cover atlas sampling; memory footprint for palette uniforms minimal.

## 7. Serialization and IO
- Coarse block serialization: `(type, materialId)` compacted per block (e.g., 1 byte type + optional 2 bytes material).
- Micro serialization:
  - 64 B occupancy bitset.
  - `paletteCount` + palette entries (`uint16` each).
  - Packed 4-bit indices for each set bit, stored sequentially (optionally RLE for long runs).
- Versioned chunk format with header storing micro count, version, checksum.
- Stream decoder reconstructs micro containers via pool allocator and repopulates palette/indices.
- **DoD:** read-write roundtrip diff-free on test scenes; version bump documented; IO throughput meets target (chunk load < 5 ms on SSD).

## 8. Profiling, Telemetry, and Debug HUD
- Counters: live micro containers, average fill ratio, coarse vs micro triangle counts, mesh build times, GPU upload times.
- Frame timing: median/p95 per pass (meshing, upload, draw main, overlay) displayed in HUD mini-graph.
- Toggle overlay to show chunk dirty status and highlight asynchronous uploads.
- Telemetry hooks emit events for micro allocation churn and auto-fusion occurrences.
- **DoD:** metrics collected continuously with <1% frame overhead; HUD toggleable in editor; logs stored for regression analysis.

## 9. Concurrency and Stability Guarantees
- Meshing jobs queued per chunk; newest job cancels previous pending work when edits arrive.
- Chunk-level mutex or RW lock guards block array and micro handles during edits vs meshing.
- GPU upload synchronized via command queue fences; background threads cannot modify buffers in use.
- Fuzz test: random edits + camera movement for 10 minutes without crashes or memory growth.
- **DoD:** no data races detected under ThreadSanitizer build; cancellation leaves chunk in consistent state; long-run stability test passes.

## 10. Acceptance Criteria Checklist
- Performance targets (p95): coarse meshing <= 1.0 ms, micro meshing <= 1.5 ms, GPU upload <= 0.5 ms, main draw <= 4.0 ms, overlay <= 0.3 ms.
- Frame rate: >= 120 FPS on reference scene (64^3 chunk, 10% micro usage); never below 60 FPS during editing bursts.
- Picking accuracy: 99.9% success on test suite covering edge/corner sub-voxels and oblique rays.
- Visual integrity: zero visible cracks between micro/micro and micro/coarse blocks under extreme lighting.
- Memory budget: <= 512 B per fully filled micro block; HUD reports average and peak usage.
- Auto-fusion: uniform micro blocks convert to solid within 1 ms and release memory; dirty flags and meshes updated without artifacts.
- Regeneration discipline: only dirty chunks rebuild meshes; camera movement alone never triggers regeneration.
- Stability: 10-minute intensive edit/play test passes without crashes or increasing memory footprint.
- Serialization: chunk save/load roundtrips with matching hashes; backward compatibility maintained when format evolves.

Tests implemented (`@ugc/voxels`):
- MicroContainer pack/unpack, uniform detection
- DDA: coarse hit and micro hit
- Greedy meshing: basic quad emission
