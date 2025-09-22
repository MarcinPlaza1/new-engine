import { describe, it, expect, vi } from "vitest";
import { drawOverlayBlock, drawMicroGrid, drawChunkBounds } from "../rendering/overlay";

function makePass() {
  return {
    setPipeline: vi.fn(),
    setBindGroup: vi.fn(),
    setVertexBuffer: vi.fn(),
    setIndexBuffer: vi.fn(),
    drawIndexed: vi.fn(),
    draw: vi.fn(),
  } as any;
}

describe("overlay/grid helpers", () => {
  it("drawOverlayBlock draws once with proper calls", () => {
    const pass = makePass();
    const device = { queue: { writeBuffer: vi.fn() } } as any as GPUDevice;
    const vp = new Float32Array(16);
    const calls = drawOverlayBlock(
      pass,
      device,
      vp,
      [0,0,0],
      1,
      new Float32Array(16),
      {} as any,
      {} as any as GPUBuffer,
      {} as any as GPURenderPipeline,
      {} as any as GPUBuffer,
      {} as any as GPUBuffer,
      {} as any as GPUBindGroup,
      36
    );
    expect(calls).toBe(1);
    expect(pass.drawIndexed).toHaveBeenCalledTimes(1);
  });

  it("drawMicroGrid draws grid lines once", () => {
    const pass = makePass();
    const device = { queue: { writeBuffer: vi.fn() } } as any as GPUDevice;
    const vp = new Float32Array(16);
    const calls = drawMicroGrid(
      pass,
      device,
      vp,
      [1,2,3],
      new Float32Array(16),
      {} as any,
      {} as any as GPUBuffer,
      {} as any as GPURenderPipeline,
      {} as any as GPUBuffer,
      {} as any as GPUBindGroup,
      120
    );
    expect(calls).toBe(1);
    expect(pass.draw).toHaveBeenCalledTimes(1);
  });

  it("drawChunkBounds draws with provided color", () => {
    const pass = makePass();
    const device = { queue: { writeBuffer: vi.fn() } } as any as GPUDevice;
    const vp = new Float32Array(16);
    const calls = drawChunkBounds(
      pass,
      device,
      vp,
      new Float32Array(16),
      {} as any,
      {} as any as GPUBuffer,
      {} as any as GPURenderPipeline,
      {} as any as GPUBuffer,
      {} as any as GPUBindGroup,
      60,
      {} as any as GPUBuffer,
      new Float32Array(4),
      [1,0,0,1]
    );
    expect(calls).toBe(1);
    expect(pass.draw).toHaveBeenCalledTimes(1);
  });
});


