## Release: Coarse + Micro Voxel Editor, Overlay Preview, Physics Integration

### Highlights
- New `EditorController` enabling intuitive voxel building:
  - Coarse blocks: left-click place (adjacent to face), right-click erase.
  - Drag-extrude along hit face with live translucent AABB preview.
  - Micro (8×8×8) editing: hover cell highlight, cube brush (radius 0..3), continuous paint/erase while dragging.
- Rendering overlays: block outline and volume AABB preview during extrude.
- Documentation added for the editor and physics integration.

### Physics Integration
- Rapier-based colliders for voxels:
  - Coarse chunks: greedy-meshed triangles grouped per material into static colliders.
  - Micro blocks: optional static colliders updated alongside micro mesh when enabled.
- New hook: `collapseMicroIfUniform` to collapse uniform/empty micro blocks back to solid/air and remove their colliders.
- Recommendations: batch collider rebuilds after drag operations; use `configureVoxelPhysics({ chunkSize, buildCoarse, buildMicro })`.

### API Changes
- Engine:
  - `setBlockAccessor`, `setMicroResolver` for editor/raycast.
  - `setEditingCallbacks({ setSolid, setAir, ensureMicro, setMicroCell, clearMicroCell, collapseMicroIfUniform })`.
  - `setSelectedBlock`, `setMicroOverlay`, `setOverlayAabb` for visual feedback.
  - `collapseMicroIfUniformAt` utility for cleanup after micro edits.
- Editor:
  - `new EditorController(engine, canvas, { materialId })`.
  - `setMode("coarse"|"micro")`, `setTool("place"|"erase"|"extrude")`, adjustable micro brush radius.

### Migration Notes
- Ensure your world module wires: block accessor, micro resolver, and all editing callbacks.
- Enable physics only if required and configure voxel collider behavior appropriately.
- Consider collapsing micro blocks after paint/erase to reduce collider/mesh complexity.

### Docs
- `docs/voxel-editor.md`
- `docs/physics-integration.md`


