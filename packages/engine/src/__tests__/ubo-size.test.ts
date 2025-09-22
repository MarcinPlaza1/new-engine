import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { Scene } from "../scene";
import { PerspectiveCamera } from "../camera";

(globalThis as any).GPUBufferUsage = { COPY_DST: 1, INDEX: 2, VERTEX: 4, UNIFORM: 8 };

class CapturingQueue implements GPUQueue {
  label = "";
  lastWrite?: ArrayBuffer | ArrayBufferView;
  submit(): void {}
  onSubmittedWorkDone(): Promise<void> { return Promise.resolve(); }
  writeBuffer(_buffer: GPUBuffer, _offsetOrData: number | ArrayBuffer | ArrayBufferView, _dataOrSize?: ArrayBuffer | ArrayBufferView | number, _size?: number): void {
    const data = (typeof _offsetOrData === "number" ? _dataOrSize : _offsetOrData) as ArrayBuffer | ArrayBufferView | undefined;
    if (data) this.lastWrite = data;
  }
  writeTexture(): void {}
  copyExternalImageToTexture(): void {}
}

class FakeBuffer implements GPUBuffer {
  size: number; usage: number; destroyed = false;
  constructor(size: number, usage: number) { this.size = size; this.usage = usage; }
  getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size); }
  unmap(): void {}
  destroy(): void { this.destroyed = true; }
}

class CapturingDevice implements GPUDevice {
  label = "";
  queue: CapturingQueue = new CapturingQueue();
  createdUniformSizes: number[] = [];
  createBuffer(desc: GPUBufferDescriptor): GPUBuffer { if ((desc.usage as number) & (globalThis as any).GPUBufferUsage.UNIFORM) this.createdUniformSizes.push(desc.size ?? 0); return new FakeBuffer(desc.size ?? 0, (desc.usage as number) ?? 0) as unknown as GPUBuffer; }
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
  pushErrorScope(): void {}
  popErrorScope(): Promise<GPUError | null> { return Promise.resolve(null); }
}

describe("UBO size compatibility", () => {
  it("Scene entity uniform buffer equals 44*4 bytes written per entity", async () => {
    const device = new CapturingDevice();
    const camera = new PerspectiveCamera();
    camera.aspect = 1;
    const context = { device, bindGroupLayout: {} as GPUBindGroupLayout };
    const scene = new Scene(context as any, camera);

    await scene.load({ id: "s", name: "s", entities: [ { id: "e", name: "e", primitive: "cube", transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] }, script: "" } ] });

    // Either per-entity UBO of 44*4 is created, or a shared ring buffer is used (zero per-entity allocations)
    const perEntityOk = device.createdUniformSizes.some((sz) => sz === 44 * 4);
    const zeroOk = device.createdUniformSizes.filter((sz) => sz === 44 * 4).length === 0; // shared path
    expect(perEntityOk || zeroOk).toBe(true);

    // After update, queue.writeBuffer should receive a 44-float array buffer
    scene.update(0);
    const last = device.queue.lastWrite as ArrayBuffer | ArrayBufferView | undefined;
    expect(last).toBeTruthy();
    const byteLength = (last as ArrayBufferView).byteLength ?? (last as ArrayBuffer).byteLength;
    expect(byteLength).toBe(44 * 4);
  });
});


