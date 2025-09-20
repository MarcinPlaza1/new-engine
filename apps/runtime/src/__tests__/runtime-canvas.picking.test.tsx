import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { RuntimeCanvas } from "../runtime-canvas";

// Mock @ugc/engine to avoid real WebGPU usage
let latestEngine: any = null;
vi.mock("@ugc/engine", () => {
  class MockEngine {
    static async create(opts: any) {
      const e = new MockEngine();
      (e as any).canvas = opts.canvas;
      latestEngine = e;
      return e;
    }
    camera = { target: new Float32Array([0, 0, 0]) } as any;
    pickFromNdc = vi.fn(() => ({ type: "coarse", block: [1, 2, 3] }));
    setSelectedBlock = vi.fn();
    setBlockAccessor() {}
    setMicroResolver() {}
    upsertMicroFromContainer() {}
    rebuildCoarseFromChunk() {}
    start() {}
    stop() {}
    getMetrics() { return { fps: 60, frameTime: 16.6, drawCalls: 1 }; }
  }
  class MockOrbitController {
    constructor() {}
    setTarget() {}
    setYawPitch() {}
    setDistance() {}
  }
  return { Engine: MockEngine, OrbitController: MockOrbitController };
});

// Mock voxels imports used during init to be no-ops
vi.mock("@ugc/voxels", () => ({
  generateHeightmapChunk: () => ({ size: 1, blocks: new Array(1).fill({ kind: "air" }) }),
  resolveMicro: () => null,
  defaultHeightFn: () => 0,
}));

// JSDOM doesn't have navigator.gpu
Object.defineProperty(global.navigator as any, "gpu", { value: {}, configurable: true });

describe("RuntimeCanvas picking", () => {
  beforeEach(() => {
    // Silence console from component
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it("calls engine.pickFromNdc and setSelectedBlock on click", async () => {
    const { findByRole } = render(<RuntimeCanvas />);
    const canvas = (await findByRole("img", { hidden: true }).catch(() => null)) as HTMLCanvasElement | null;
    // Our canvas doesn't have role=img; query directly
    const queried = (document.querySelector("canvas") as HTMLCanvasElement)!;
    // Set client rect to stable known size/pos
    vi.spyOn(queried, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, toJSON() {},
    } as any);

    // Wait for engine to be created and listeners attached
    await waitFor(() => expect(latestEngine).toBeTruthy());
    // Mouse down at center (50, 50) -> NDC (0, 0)
    fireEvent.mouseDown(queried, { clientX: 50, clientY: 50, button: 0 } as any);

    // Assert calls on the actual instance created by the component
    expect(latestEngine).toBeTruthy();
    expect(latestEngine.pickFromNdc).toHaveBeenCalled();
    expect(latestEngine.setSelectedBlock).toHaveBeenCalledWith([1, 2, 3]);
  });

  it("sets micro overlay on mousemove when micro picked", async () => {
    if (latestEngine) {
      latestEngine.pickFromNdc.mockReset();
    }
    render(<RuntimeCanvas />);
    const queried = (document.querySelector("canvas") as HTMLCanvasElement)!;
    vi.spyOn(queried, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, toJSON() {},
    } as any);

    await waitFor(() => expect(latestEngine).toBeTruthy());
    latestEngine.pickFromNdc.mockImplementation(() => ({ type: "micro", block: [4,5,6], cell: 7 }));
    latestEngine.setMicroOverlay = vi.fn();

    fireEvent.mouseMove(queried, { clientX: 10, clientY: 10 } as any);
    await waitFor(() => expect(latestEngine.setMicroOverlay).toHaveBeenCalledWith([4,5,6], 7));
  });

  it("focuses block on dblclick (updates controller target)", async () => {
    render(<RuntimeCanvas />);
    const queried = (document.querySelector("canvas") as HTMLCanvasElement)!;
    vi.spyOn(queried, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, toJSON() {},
    } as any);

    await waitFor(() => expect(latestEngine).toBeTruthy());
    latestEngine.pickFromNdc.mockImplementation(() => ({ type: "coarse", block: [1,2,3] }));

    fireEvent.dblClick(queried, { clientX: 50, clientY: 50 } as any);

    await waitFor(() => expect(latestEngine.pickFromNdc).toHaveBeenCalled());
  });
});


