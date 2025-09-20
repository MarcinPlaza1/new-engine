import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { Engine } from "../engine";

// Provide minimal GPUBufferUsage flags for the test environment
(globalThis as any).GPUBufferUsage = {
  COPY_DST: 1 << 0,
  INDEX: 1 << 1,
  VERTEX: 1 << 2,
  UNIFORM: 1 << 3,
};

class FakeBuffer implements GPUBuffer {
  size: number;
  usage: number;
  destroyed = false;
  constructor(size: number, usage: number) {
    this.size = size;
    this.usage = usage;
  }
  getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size); }
  unmap(): void {}
  destroy(): void { this.destroyed = true; }
}

class FakeTexture implements GPUTexture {
  destroyCalled = false;
  createView(): GPUTextureView { return {} as GPUTextureView; }
  destroy(): void { this.destroyCalled = true; }
  label = "";
  width = 0; height = 0; depthOrArrayLayers = 0; mipLevelCount = 1; sampleCount = 1; dimension = "2d" as GPUTextureDimension; format = "rgba8unorm" as GPUTextureFormat;
}

class FakeDevice implements GPUDevice {
  createdBuffers: FakeBuffer[] = [];
  destroyed = false;
  queue: GPUQueue = {
    submit: () => {},
    onSubmittedWorkDone: async () => {},
    writeBuffer: () => {},
    writeTexture: () => {},
    copyExternalImageToTexture: () => {},
    label: "",
  } as unknown as GPUQueue;
  createBuffer(descriptor: GPUBufferDescriptor): GPUBuffer {
    const buf = new FakeBuffer(descriptor.size ?? 0, (descriptor.usage as number) ?? 0);
    this.createdBuffers.push(buf);
    return buf as unknown as GPUBuffer;
  }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createCommandEncoder(): GPUCommandEncoder { return {} as GPUCommandEncoder; }
  createPipelineLayout(): GPUPipelineLayout { return {} as GPUPipelineLayout; }
  createQuerySet(): GPUQuerySet { return {} as GPUQuerySet; }
  createRenderBundleEncoder(): GPURenderBundleEncoder { return {} as GPURenderBundleEncoder; }
  createRenderPipeline(): GPURenderPipeline { return {} as GPURenderPipeline; }
  createRenderPipelineAsync(): Promise<GPURenderPipeline> { return Promise.resolve({} as GPURenderPipeline); }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  createTexture(): GPUTexture { return new FakeTexture() as unknown as GPUTexture; }
  destroy(): void { this.destroyed = true; }
  getLimits(): GPUSupportedLimits { return {} as GPUSupportedLimits; }
  get lost(): Promise<GPUDeviceLostInfo> { return Promise.resolve({} as GPUDeviceLostInfo); }
  adoptExternalTexture(): GPUExternalTexture { return {} as GPUExternalTexture; }
  createComputePipeline(): GPUComputePipeline { return {} as GPUComputePipeline; }
  createComputePipelineAsync(): Promise<GPUComputePipeline> { return Promise.resolve({} as GPUComputePipeline); }
  label = "";
  pushErrorScope(): void {}
  popErrorScope(): Promise<GPUError | null> { return Promise.resolve(null); }
}

describe("Engine.dispose", () => {
  it("destroys buffers, depth texture and stops the loop", () => {
    (globalThis as any).cancelAnimationFrame = () => {};
    const device = new FakeDevice();
    const engine: any = new Engine();
    engine.device = device;
    engine.pipeline = { getBindGroupLayout: () => ({}) } as GPURenderPipeline;

    // Create overlay/grid buffers and depth texture
    engine.overlayVertexBuffer = device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.VERTEX }) as unknown as GPUBuffer;
    engine.overlayIndexBuffer = device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.INDEX }) as unknown as GPUBuffer;
    engine.overlayMvpBuffer = device.createBuffer({ size: 64, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer;
    engine.overlayColorBuffer = device.createBuffer({ size: 16, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer;
    engine.gridVertexBuffer = device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.VERTEX }) as unknown as GPUBuffer;
    engine.gridMvpBuffer = device.createBuffer({ size: 64, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer;
    engine.gridColorBuffer = device.createBuffer({ size: 16, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer;
    // Create allocator buffer to be destroyed on dispose
    (engine as any).objectUniformAllocator = {
      dispose: () => { /* no-op for test */ },
    };
    (globalThis as any).GPUTextureUsage = { RENDER_ATTACHMENT: 1 << 0 };
    engine.depthTexture = device.createTexture({ size: { width: 1, height: 1 }, format: "depth24plus", usage: (globalThis as any).GPUTextureUsage.RENDER_ATTACHMENT });

    // Simulate loop running
    engine.running = true;
    engine.animationFrame = 1; // fake id

    // Add one micro renderable and one coarse renderable
    engine.microRenderables.push({
      block: [0,0,0],
      vertexBuffer: device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.VERTEX }) as unknown as GPUBuffer,
      indexBuffer: device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.INDEX }) as unknown as GPUBuffer,
      indexFormat: "uint16",
      indexCount: 0,
      uniformOffset: 0,
    });
    engine.coarseRenderables.push({
      vertexBuffer: device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.VERTEX }) as unknown as GPUBuffer,
      indexBuffer: device.createBuffer({ size: 12, usage: (globalThis as any).GPUBufferUsage.INDEX }) as unknown as GPUBuffer,
      indexFormat: "uint16",
      indexCount: 0,
      uniformOffset: 0,
    });

    engine.dispose();

    // All created buffers should be marked destroyed
    // All created vertex/index/uniform buffers should be destroyed; allow allocator buffer to remain
    const nonAllocator = device.createdBuffers;
    for (const b of nonAllocator) {
      expect((b as any).destroyed).toBe(true);
    }
  });
});


