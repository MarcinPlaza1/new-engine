import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/pbr.wgsl?raw", () => ({ default: "" }));
import { Engine } from "../engine";

(globalThis as any).GPUBufferUsage = { VERTEX: 1 << 0, INDEX: 1 << 1, UNIFORM: 1 << 2, COPY_DST: 1 << 3 };

class FakeBuffer implements GPUBuffer { size=0; usage=0; getMappedRange(){return new ArrayBuffer(4)} unmap(){} destroy(){} }
class FakeDevice implements GPUDevice {
  queue: GPUQueue = { submit:()=>{}, onSubmittedWorkDone:async()=>{}, writeBuffer:()=>{}, writeTexture:()=>{}, copyExternalImageToTexture:()=>{}, label:"" } as any;
  createBuffer(desc: GPUBufferDescriptor): GPUBuffer { const b = new FakeBuffer(); (b as any).size = desc.size ?? 0; (b as any).usage = desc.usage as number; return b as unknown as GPUBuffer; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  get lost(): Promise<GPUDeviceLostInfo> { return Promise.resolve({} as GPUDeviceLostInfo); }
  // stubs
  label=""; adoptExternalTexture(): any{} createBindGroupLayout(): any{} createCommandEncoder(): any{} createComputePipeline(): any{}
  createComputePipelineAsync(): any{} createPipelineLayout(): any{} createQuerySet(): any{} createRenderBundleEncoder(): any{}
  createRenderPipeline(): any{} createRenderPipelineAsync(): any{} createSampler(): any{} createTexture(): any{} destroy(){}
  getLimits(): any { return {} }
}

describe("Engine micro uniforms", () => {
  it("uses writeObjectUniformsAt with offset when creating micro renderable", () => {
    const device = new FakeDevice();
    const engine: any = new Engine();
    engine.device = device;
    engine.pipeline = { getBindGroupLayout: () => ({}) } as GPURenderPipeline;
    engine.objectUniformAllocator = {
      getBuffer: () => device.createBuffer({ size: 256, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer,
      allocateSlot: () => 1,
      getOffsetBytes: (slot: number) => slot * 256,
    };
    const spy = vi.spyOn(engine, "writeObjectUniformsAt");
    const mc = { getMaterialAt: (i: number) => (i === 0 ? 1 : null) };
    engine.upsertMicroFromContainer([0,0,0], mc);
    expect(spy).toHaveBeenCalled();
    const args = spy.mock.calls[0];
    // offsetBytes must match allocator
    expect(args[1]).toBe(256);
    spy.mockRestore();
  });
});


