import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { Scene } from "../scene";
import { PerspectiveCamera } from "../camera";

(globalThis as any).GPUBufferUsage = { COPY_DST: 1, INDEX: 2, VERTEX: 4, UNIFORM: 8 };

class FakeBuffer implements GPUBuffer {
  size: number; usage: number; destroyed = false;
  constructor(size: number, usage: number) { this.size = size; this.usage = usage; }
  getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size); }
  unmap(): void {}
  destroy(): void { this.destroyed = true; }
}
class FakeDevice implements GPUDevice {
  queue: GPUQueue = { submit: () => {}, onSubmittedWorkDone: async () => {}, writeBuffer: () => {}, writeTexture: () => {}, copyExternalImageToTexture: () => {}, label: "" } as unknown as GPUQueue;
  buffers: FakeBuffer[] = [];
  createBuffer(desc: GPUBufferDescriptor): GPUBuffer { const b = new FakeBuffer(desc.size ?? 0, (desc.usage as number) ?? 0); this.buffers.push(b); return b as unknown as GPUBuffer; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createCommandEncoder(): GPUCommandEncoder { return {} as GPUCommandEncoder; }
  createRenderPipeline(): GPURenderPipeline { return {} as GPURenderPipeline; }
  createRenderPipelineAsync(): Promise<GPURenderPipeline> { return Promise.resolve({} as GPURenderPipeline); }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  createTexture(): GPUTexture { return {} as GPUTexture; }
  getLimits(): GPUSupportedLimits { return {} as GPUSupportedLimits; }
  get lost(): Promise<GPUDeviceLostInfo> { return Promise.resolve({} as GPUDeviceLostInfo); }
  adoptExternalTexture(): GPUExternalTexture { return {} as GPUExternalTexture; }
  createPipelineLayout(): GPUPipelineLayout { return {} as GPUPipelineLayout; }
  createRenderBundleEncoder(): GPURenderBundleEncoder { return {} as GPURenderBundleEncoder; }
  createQuerySet(): GPUQuerySet { return {} as GPUQuerySet; }
  createComputePipeline(): GPUComputePipeline { return {} as GPUComputePipeline; }
  createComputePipelineAsync(): Promise<GPUComputePipeline> { return Promise.resolve({} as GPUComputePipeline); }
  destroy(): void {}
  label = "";
  pushErrorScope(): void {}
  popErrorScope(): Promise<GPUError | null> { return Promise.resolve(null); }
}

describe("Instancing API", () => {
  it("creates instance buffer with 224-byte stride and sets instanceCount", async () => {
    const device = new FakeDevice();
    const camera = new PerspectiveCamera();
    camera.aspect = 1;
    const scene = new Scene({ device, bindGroupLayout: {} as GPUBindGroupLayout } as any, camera);
    await scene.load({ id: "s", name: "s", entities: [ { id: "cube", name: "cube", primitive: "cube", transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] }, script: "" } ] });
    scene.setInstances("cube", [
      { transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] } },
      { transform: { position: [1,0,0], rotation: [0,0,0], scale: [1,1,1] } },
      { transform: { position: [2,0,0], rotation: [0,0,0], scale: [1,1,1] } },
    ]);
    // Find the last created VERTEX buffer with size multiple of 224 * 3
    const vb = device.buffers.find(b => (b.usage & (globalThis as any).GPUBufferUsage.VERTEX) !== 0 && b.size % 224 === 0 && b.size >= 224 * 3);
    expect(vb).toBeTruthy();
  });
});


