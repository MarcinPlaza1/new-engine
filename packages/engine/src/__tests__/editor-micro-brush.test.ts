import { describe, it, expect, vi } from "vitest";
import { EditorController } from "../editor/editor-controller";

// Minimal engine stub to capture micro edits
function makeEngineStub() {
  const edits: Array<{ type: "paint"|"erase"; block: [number, number, number]; cell: number; mat?: number }> = [];
  const engine: any = {
    blockAccessor: (x: number, y: number, z: number) => ({ kind: "micro", handle: 0 }),
    resolveMicro: (_handle: number) => ({ getMaterialAt: (_i: number) => null }),
    paintMicroCell: (block: [number, number, number], cell: number, materialId: number) => { edits.push({ type: "paint", block, cell, mat: materialId }); },
    eraseMicroCell: (block: [number, number, number], cell: number) => { edits.push({ type: "erase", block, cell }); },
    setMicroOverlay: vi.fn(),
    setSelectedBlock: vi.fn(),
    setOverlayAabb: vi.fn(),
    camera: {
      viewMatrix: new Float32Array(16),
      projectionMatrix: new Float32Array(16),
    },
  };
  return { engine, edits } as const;
}

describe("EditorController micro brush", () => {
  it("applies cube brush around cell when dragging", () => {
    const { engine, edits } = makeEngineStub();
    const editor = new EditorController(engine as any, null, { materialId: 7 }) as any;
    // Call private method via any
    editor.microBrushRadius = 1;
    editor.applyMicroBrush([0, 0, 0], (4) + (4 * 8) + (4 * 64), true);
    // Expect a (2r+1)^3 = 27 cells painted
    expect(edits.filter(e => e.type === "paint").length).toBe(27);
    // One of them is the center cell index
    expect(edits.some(e => e.type === "paint" && e.cell === (4) + (4 * 8) + (4 * 64) && e.mat === 7)).toBe(true);
  });
});


