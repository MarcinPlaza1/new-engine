import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { createBasicPipeline } from "../pipelines/basic-pipeline";
import { createOverlayPipeline, createGridPipeline } from "../pipelines/overlay-pipeline";
import { createInstancedPipeline } from "../pipelines/instanced-pipeline";

class FakeDevice implements GPUDevice {
  queue: GPUQueue = { submit: () => {}, onSubmittedWorkDone: async () => {}, writeBuffer: () => {}, writeTexture: () => {}, copyExternalImageToTexture: () => {}, label: "" } as unknown as GPUQueue;
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  createRenderPipeline(descriptor?: GPURenderPipelineDescriptor): GPURenderPipeline {
    // Assert multisample is accepted
    if (descriptor && descriptor.multisample && descriptor.multisample.count !== undefined) {
      expect(typeof descriptor.multisample.count).toBe("number");
    }
    return { getBindGroupLayout: () => ({}) as GPUBindGroupLayout } as GPURenderPipeline;
  }
  createBuffer(): GPUBuffer { return { destroy: () => {}, getMappedRange: () => new ArrayBuffer(0), unmap: () => {}, size: 0, usage: 0 } as unknown as GPUBuffer; }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createTexture(): GPUTexture { return {} as GPUTexture; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createCommandEncoder(): GPUCommandEncoder { return {} as GPUCommandEncoder; }
  createPipelineLayout(): GPUPipelineLayout { return {} as GPUPipelineLayout; }
  createQuerySet(): GPUQuerySet { return {} as GPUQuerySet; }
  createRenderBundleEncoder(): GPURenderBundleEncoder { return {} as GPURenderBundleEncoder; }
  createComputePipeline(): GPUComputePipeline { return {} as GPUComputePipeline; }
  createComputePipelineAsync(): Promise<GPUComputePipeline> { return Promise.resolve({} as GPUComputePipeline); }
  createRenderPipelineAsync(): Promise<GPURenderPipeline> { return Promise.resolve({} as GPURenderPipeline); }
  adoptExternalTexture(): GPUExternalTexture { return {} as GPUExternalTexture; }
  get lost(): Promise<GPUDeviceLostInfo> { return Promise.resolve({} as GPUDeviceLostInfo); }
  getLimits(): GPUSupportedLimits { return {} as GPUSupportedLimits; }
  destroy(): void {}
  label = "";
  pushErrorScope(): void {}
  popErrorScope(): Promise<GPUError | null> { return Promise.resolve(null); }
}

describe("pipelines create without throwing", () => {
  it("basic/overlay/grid/instanced with optional MSAA param", () => {
    const device = new FakeDevice();
    const shader = device.createShaderModule({ code: "" });
    const basic = createBasicPipeline(device, "rgba8unorm", shader, 4);
    const overlay = createOverlayPipeline(device, "rgba8unorm", shader, 4);
    const grid = createGridPipeline(device, "rgba8unorm", shader, 4);
    const instanced = createInstancedPipeline(device, "rgba8unorm", shader, 4);
    expect(basic).toBeTruthy();
    expect(overlay).toBeTruthy();
    expect(grid).toBeTruthy();
    expect(instanced).toBeTruthy();
  });
});


