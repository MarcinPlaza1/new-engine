import { describe, it, expect, vi } from "vitest";
import { drawCoarse, drawMicro } from "../rendering/renderer";

function makePass() {
  return {
    setPipeline: vi.fn(),
    setBindGroup: vi.fn(),
    setVertexBuffer: vi.fn(),
    setIndexBuffer: vi.fn(),
    drawIndexed: vi.fn(),
  } as any;
}

function makeBindings(): any {
  return {
    basePipeline: {} as GPURenderPipeline,
    baseSceneBindGroup: {} as GPUBindGroup,
    styleBindGroup: {} as GPUBindGroup,
    terrainBindGroup: {} as GPUBindGroup,
    debugBindGroup: {} as GPUBindGroup,
  };
}

describe("renderer helpers", () => {
  it("drawCoarse issues draw calls and writes uniforms when provided", () => {
    const pass = makePass();
    const bindings = makeBindings();
    const objs: any[] = [
      { vertexBuffer: {} as GPUBuffer, indexBuffer: {} as GPUBuffer, indexFormat: "uint16", indexCount: 3, bindGroup: {} as GPUBindGroup, uniformOffset: 16 },
      { vertexBuffer: {} as GPUBuffer, indexBuffer: {} as GPUBuffer, indexFormat: "uint16", indexCount: 6, bindGroup: {} as GPUBindGroup },
    ];
    const wu = vi.fn();
    const calls = drawCoarse(pass, objs, bindings, wu);
    expect(calls).toBe(2);
    expect(pass.drawIndexed).toHaveBeenCalledTimes(2);
    expect(wu).toHaveBeenCalledTimes(1);
  });

  it("drawMicro issues draw calls and writes uniforms with block", () => {
    const pass = makePass();
    const bindings = makeBindings();
    const objs: any[] = [
      { vertexBuffer: {} as GPUBuffer, indexBuffer: {} as GPUBuffer, indexFormat: "uint16", indexCount: 3, bindGroup: {} as GPUBindGroup, uniformOffset: 8, block: [1,2,3] },
    ];
    const wu = vi.fn();
    const calls = drawMicro(pass, objs, bindings, wu);
    expect(calls).toBe(1);
    expect(pass.drawIndexed).toHaveBeenCalledTimes(1);
    expect(wu).toHaveBeenCalledWith(8, [1,2,3]);
  });
});


