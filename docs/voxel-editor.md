## Voxel Editor (Blocks + Mini Blocks)

### Overview
The editor supports two resolutions:
- **Coarse blocks**: 1×1×1 cells for fast building.
- **Micro blocks**: optional 8×8×8 micro-voxels inside a block for fine detail.

Seamless editing and rendering are achieved by lazily allocating micro containers only when needed and collapsing back to coarse when uniform/empty.

### Integration Points
- `Engine.setBlockAccessor(fn)`: provide readonly access to world voxels.
- `Engine.setMicroResolver(fn)`: retrieve a micro container by handle.
- `Engine.setEditingCallbacks({...})`: mutators used by the editor for placing/removing blocks and micro cells.
- `EditorController(engine, canvas, { materialId })`: attaches pointer handlers and provides coarse/micro tools.

### Coarse Editing
- Left click: place adjacent block on the face hit (`placeBlockAdjacent`).
- Right click: remove the hit block (`removeBlockAt`).
- Drag on a face: extrude along that face normal with a live AABB preview, commit on release.

### Micro Editing
- Hover: highlights the micro cell under the cursor when the block is a micro block.
- Brush: cube brush with adjustable radius (0..3). Drag to continuously paint/erase inside the 8×8×8 grid.
- Cleanup: after micro edits, `collapseMicroIfUniform` can convert uniform/empty micro back to a coarse solid/air for performance.

### Host Wiring Example
```ts
engine.setBlockAccessor((x,y,z)=>world.getBlock(x,y,z));
engine.setMicroResolver((h)=>world.resolveMicro(h));
engine.setEditingCallbacks({
  setSolid: (x,y,z,mat)=>voxels.setSolid(chunk,x,y,z,mat),
  setAir: (x,y,z)=>voxels.setAir(chunk,x,y,z),
  ensureMicro: (x,y,z)=>voxels.ensureMicro(chunk,x,y,z),
  setMicroCell: (x,y,z,mx,my,mz,mat)=>voxels.setMicroCell(chunk,x,y,z,mx,my,mz,mat),
  clearMicroCell: (x,y,z,mx,my,mz)=>voxels.clearMicroCell(chunk,x,y,z,mx,my,mz),
  collapseMicroIfUniform: (x,y,z)=>voxels.collapseMicroIfUniform(chunk,x,y,z),
});
const editor = new EditorController(engine, canvas, { materialId: 1 });
```

### UI/UX Defaults
- Coarse: LPM place, PPM erase, drag extrude; translucent cyan overlays.
- Micro: hover cell highlight; LPM paint, PPM erase; cube brush radius adjustable; automatic collapse optional.


