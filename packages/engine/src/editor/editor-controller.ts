import { mat4, vec3, vec4 } from "gl-matrix";
import type { Engine } from "../engine";
import { ddaCoarse, ddaMicro, type BlockAccessor, type CoarseHit, type Ray } from "@ugc/voxels";

export type EditorMode = "coarse" | "micro";
export type EditorTool = "place" | "erase" | "extrude";

export interface EditorControllerOptions {
  materialId?: number;
}

interface PointerState {
  isDown: boolean;
  button: number; // 0: left, 2: right
  anchorHit: CoarseHit | null;
  didDrag: boolean;
}

export class EditorController {
  private engine: Engine;
  private domElement: HTMLElement | null;
  private mode: EditorMode = "coarse";
  private tool: EditorTool = "place";
  private materialId: number;
  private pointer: PointerState = { isDown: false, button: -1, anchorHit: null, didDrag: false };
  private blockAccessor: BlockAccessor | null = null;
  private microBrushRadius = 0; // 0 = single cell
  private microIsErasing = false;
  private hoveredMicro: { block: [number, number, number]; cell: number } | null = null;

  constructor(engine: Engine, domElement: HTMLElement | null, opts?: EditorControllerOptions) {
    this.engine = engine;
    this.domElement = domElement ?? null;
    this.materialId = opts?.materialId ?? 1;
    this.blockAccessor = engine.blockAccessor;
    if (this.domElement) this.attach(this.domElement);
  }

  setMaterial(materialId: number) {
    this.materialId = materialId;
  }

  setMode(mode: EditorMode) {
    this.mode = mode;
  }

  setTool(tool: EditorTool) {
    this.tool = tool;
  }

  attach(element: HTMLElement) {
    if (this.domElement) this.detach();
    this.domElement = element;

    const onPointerDown = (e: PointerEvent) => {
      if (!this.blockAccessor) return;
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
      this.pointer.isDown = true;
      this.pointer.button = e.button;
      this.pointer.didDrag = false;
      const ray = this.pointerToRay(e);
      const hit = ddaCoarse(ray, this.blockAccessor);
      this.pointer.anchorHit = hit;
      if (hit?.type === "coarse") {
        this.engine.setSelectedBlock(hit.block);
        this.engine.setOverlayAabb(null);
      }
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.blockAccessor) return;
      const ray = this.pointerToRay(e);
      const hit = ddaCoarse(ray, this.blockAccessor);
      if (!this.pointer.isDown) {
        // Hover highlight
        if (this.mode === "coarse") {
          if (hit?.type === "coarse") this.engine.setSelectedBlock(hit.block); else this.engine.setSelectedBlock(null);
          this.engine.setOverlayAabb(null);
          this.engine.setMicroOverlay(null, null);
        } else {
          if (hit?.type === "coarse") {
            // Find micro cell under cursor if exists
            const microHit = this.tryDdaMicro(ray, hit.block);
            if (microHit) {
              this.hoveredMicro = { block: microHit.block, cell: microHit.cell };
              this.engine.setMicroOverlay(microHit.block, microHit.cell);
            } else {
              this.hoveredMicro = null;
              this.engine.setMicroOverlay(hit.block, null);
            }
          } else {
            this.hoveredMicro = null;
            this.engine.setMicroOverlay(null, null);
          }
        }
        return;
      }
      // Dragging: face-normal extrusion preview (AABB)
      this.pointer.didDrag = true;
      if (this.mode === "coarse") {
        const anchor = this.pointer.anchorHit;
        if (!anchor || anchor.type !== "coarse" || !hit || hit.type !== "coarse") return;
        const end = this.computeExtrudeEnd(anchor, hit.block);
        const [min, max] = this.rangeAlongNormal(anchor, end);
        this.engine.setOverlayAabb({ min, max });
      } else {
        // Micro continuous brush paint/erase
        if (hit?.type === "coarse") {
          const microHit = this.tryDdaMicro(ray, hit.block);
          if (microHit) {
            this.hoveredMicro = { block: microHit.block, cell: microHit.cell };
            this.engine.setMicroOverlay(microHit.block, microHit.cell);
            this.applyMicroBrush(microHit.block, microHit.cell, !this.microIsErasing);
          }
        }
      }
      e.preventDefault();
    };

    const onPointerUp = (e: PointerEvent) => {
      (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);
      if (!this.blockAccessor) { this.pointer.isDown = false; return; }
      const ray = this.pointerToRay(e);
      const hit = ddaCoarse(ray, this.blockAccessor);
      const anchor = this.pointer.anchorHit;

      if (this.mode === "coarse") {
        if (anchor && anchor.type === "coarse") {
          if (!this.pointer.didDrag) {
            if (this.pointer.button === 0) this.engine.placeBlockAdjacent(anchor, this.materialId);
            else if (this.pointer.button === 2) this.engine.removeBlockAt(anchor.block);
          } else if (hit && hit.type === "coarse") {
            const end = this.computeExtrudeEnd(anchor, hit.block);
            const [min, max] = this.rangeAlongNormal(anchor, end);
            const place = this.pointer.button === 0;
            this.applyExtrude(min, max, anchor.face, place);
          }
        }
      } else {
        // Micro single-click paint/erase on hovered cell
        if (hit?.type === "coarse") {
          const microHit = this.tryDdaMicro(ray, hit.block);
          if (microHit) {
            this.applyMicroBrush(microHit.block, microHit.cell, this.pointer.button === 0);
            // try collapse for performance/cleanup
            (this.engine as any).collapseMicroIfUniformAt?.(microHit.block);
          }
        }
      }

      // Reset pointer state and overlay
      this.engine.setOverlayAabb(null);
      this.engine.setMicroOverlay(null, null);
      this.pointer.isDown = false;
      this.pointer.button = -1;
      this.pointer.anchorHit = null;
      this.pointer.didDrag = false;
      e.preventDefault();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    this.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    this.domElement.addEventListener("contextmenu", onContextMenu);
    (this as any)._handlers = { onPointerDown, onPointerMove, onPointerUp, onContextMenu };
  }

  detach() {
    if (!this.domElement) return;
    const h = (this as any)._handlers;
    if (h) {
      this.domElement.removeEventListener("pointerdown", h.onPointerDown);
      window.removeEventListener("pointermove", h.onPointerMove);
      window.removeEventListener("pointerup", h.onPointerUp);
      this.domElement.removeEventListener("contextmenu", h.onContextMenu);
      (this as any)._handlers = undefined;
    }
    this.domElement = null;
  }

  dispose() {
    this.detach();
  }

  // Helpers
  pointerToRay(e: PointerEvent): Ray {
    // Convert screen pointer to world ray using the engine camera and canvas
    const canvas = this.domElement as HTMLCanvasElement | null;
    const cam = (this.engine as any).camera;
    const rect = canvas?.getBoundingClientRect();
    const cx = rect ? (e.clientX - rect.left) : e.clientX;
    const cy = rect ? (e.clientY - rect.top) : e.clientY;
    const w = rect?.width ?? 1;
    const h = rect?.height ?? 1;
    const ndcX = (cx / Math.max(1, w)) * 2 - 1;
    const ndcY = 1 - (cy / Math.max(1, h)) * 2;

    const invVP = mat4.invert(mat4.create(), mat4.multiply(mat4.create(), cam.projectionMatrix, cam.viewMatrix));
    // Near point (z=0) and far point (z=1) in clip space → world space
    const p0 = vec4.fromValues(ndcX, ndcY, 0, 1);
    const p1 = vec4.fromValues(ndcX, ndcY, 1, 1);
    vec4.transformMat4(p0, p0, invVP!);
    vec4.transformMat4(p1, p1, invVP!);
    const o = vec3.fromValues(p0[0] / p0[3], p0[1] / p0[3], p0[2] / p0[3]);
    const f = vec3.fromValues(p1[0] / p1[3], p1[1] / p1[3], p1[2] / p1[3]);
    const dir = vec3.create();
    vec3.subtract(dir, f, o);
    vec3.normalize(dir, dir);
    return { origin: [o[0], o[1], o[2]], direction: [dir[0], dir[1], dir[2]] };
  }

  // Compute end block along the anchor face normal based on current hovered block
  private computeExtrudeEnd(anchor: CoarseHit, currentBlock: [number, number, number]): [number, number, number] {
    const [ax, ay, az] = anchor.block;
    const [cx, cy, cz] = currentBlock;
    switch (anchor.face) {
      case "px": return [Math.max(ax, cx), ay, az];
      case "nx": return [Math.min(ax, cx), ay, az];
      case "py": return [ax, Math.max(ay, cy), az];
      case "ny": return [ax, Math.min(ay, cy), az];
      case "pz": return [ax, ay, Math.max(az, cz)];
      case "nz": return [ax, ay, Math.min(az, cz)];
    }
  }

  // Build inclusive [min,max] AABB along the normal starting one cell beyond the anchor face
  private rangeAlongNormal(anchor: CoarseHit, end: [number, number, number]): [[number, number, number], [number, number, number]] {
    const n = this.faceNormal(anchor.face);
    const start: [number, number, number] = [anchor.block[0] + n[0], anchor.block[1] + n[1], anchor.block[2] + n[2]];
    const min: [number, number, number] = [
      Math.min(start[0], end[0]),
      Math.min(start[1], end[1]),
      Math.min(start[2], end[2])
    ];
    const max: [number, number, number] = [
      Math.max(start[0], end[0]),
      Math.max(start[1], end[1]),
      Math.max(start[2], end[2])
    ];
    return [min, max];
  }

  private faceNormal(face: CoarseHit["face"]): [number, number, number] {
    switch (face) {
      case "px": return [1, 0, 0];
      case "nx": return [-1, 0, 0];
      case "py": return [0, 1, 0];
      case "ny": return [0, -1, 0];
      case "pz": return [0, 0, 1];
      case "nz": return [0, 0, -1];
    }
  }

  private applyExtrude(min: [number, number, number], max: [number, number, number], face: CoarseHit["face"], place: boolean) {
    // Iterate inclusive range
    for (let z = min[2]; z <= max[2]; z++) {
      for (let y = min[1]; y <= max[1]; y++) {
        for (let x = min[0]; x <= max[0]; x++) {
          if (place) this.engine["editCallbacks"].setSolid?.(x, y, z, this.materialId);
          else this.engine["editCallbacks"].setAir?.(x, y, z);
        }
      }
    }
    // Request a coarse rebuild around the anchor area (host typically rebuilds chunk; we hint by pinging a few spots)
    this.engine["requestVoxelRebuildAround"]?.([min[0], min[1], min[2]] as any);
    this.engine["requestVoxelRebuildAround"]?.([max[0], max[1], max[2]] as any);
  }

  private tryDdaMicro(ray: Ray, block: [number, number, number]) {
    if (!this.engine.blockAccessor) return null;
    const b = this.engine.blockAccessor(block[0], block[1], block[2]);
    if (!b || b.kind !== "micro") return null;
    const resolver = (this.engine.resolveMicro as any);
    const mc = resolver?.(b.handle);
    if (!mc) return null;
    const hit = ddaMicro(ray, block, (idx) => mc.getMaterialAt(idx) != null);
    return hit;
  }

  private applyMicroBrush(block: [number, number, number], cell: number, place: boolean) {
    const res = 8; // MICRO_RES
    const cx = cell % res;
    const cy = Math.floor(cell / res) % res;
    const cz = Math.floor(cell / (res * res));
    const r = Math.max(0, Math.min(3, this.microBrushRadius));
    for (let z = Math.max(0, cz - r); z <= Math.min(res - 1, cz + r); z++) {
      for (let y = Math.max(0, cy - r); y <= Math.min(res - 1, cy + r); y++) {
        for (let x = Math.max(0, cx - r); x <= Math.min(res - 1, cx + r); x++) {
          const inside = true; // cube brush; future: sphere distance check
          if (!inside) continue;
          if (place) (this.engine as any).paintMicroCell(block, x + y * res + z * res * res, this.materialId);
          else (this.engine as any).eraseMicroCell(block, x + y * res + z * res * res);
        }
      }
    }
  }
}

// Pure helper for tests
export function computeExtrudeRangeForTest(anchor: CoarseHit, currentBlock: [number, number, number]): [[number, number, number], [number, number, number]] {
  const ctrl = new (class extends EditorController {
    constructor() { super(({} as any), null); }
    public _computeExtrudeEnd(a: CoarseHit, b: [number, number, number]) { return (this as any).computeExtrudeEnd(a, b); }
    public _rangeAlongNormal(a: CoarseHit, e: [number, number, number]) { return (this as any).rangeAlongNormal(a, e); }
  })();
  const end = (ctrl as any)._computeExtrudeEnd(anchor, currentBlock) as [number, number, number];
  return (ctrl as any)._rangeAlongNormal(anchor, end) as [[number, number, number], [number, number, number]];
}


