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
  getMappedRange(): ArrayBuffer {
    return new ArrayBuffer(this.size);
  }
  unmap(): void {}
  destroy(): void {
    this.destroyed = true;
  }
}

class FakeDevice implements GPUDevice {
  createdBuffers: FakeBuffer[] = [];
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
  createBindGroup(): GPUBindGroup {
    return {} as GPUBindGroup;
  }
  // Unused members (stubbed to satisfy type system)
  label = "";
  adoptExternalTexture(): GPUExternalTexture { return {} as GPUExternalTexture; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createBufferMapped(): never { throw new Error("not used"); }
  createCommandEncoder(): GPUCommandEncoder { return {} as GPUCommandEncoder; }
  createComputePipeline(): GPUComputePipeline { return {} as GPUComputePipeline; }
  createComputePipelineAsync(): Promise<GPUComputePipeline> { return Promise.resolve({} as GPUComputePipeline); }
  createPipelineLayout(): GPUPipelineLayout { return {} as GPUPipelineLayout; }
  createQuerySet(): GPUQuerySet { return {} as GPUQuerySet; }
  createRenderBundleEncoder(): GPURenderBundleEncoder { return {} as GPURenderBundleEncoder; }
  createRenderPipeline(): GPURenderPipeline { return {} as GPURenderPipeline; }
  createRenderPipelineAsync(): Promise<GPURenderPipeline> { return Promise.resolve({} as GPURenderPipeline); }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  createTexture(): GPUTexture { return {} as GPUTexture; }
  destroy(): void {}
  getLimits(): GPUSupportedLimits { return {} as GPUSupportedLimits; }
  get lost(): Promise<GPUDeviceLostInfo> { return Promise.resolve({} as GPUDeviceLostInfo); }
  pushErrorScope(): void {}
  popErrorScope(): Promise<GPUError | null> { return Promise.resolve(null); }
}

describe("Engine.upsertMicroFromContainer GPU buffer management", () => {
  it("creates a single vertex buffer per upsert and destroys previous on replace", () => {
    const device = new FakeDevice();
    const engine: any = new Engine();
    engine.device = device;
    engine.pipeline = { getBindGroupLayout: () => ({}) } as GPURenderPipeline;
    engine.objectUniformAllocator = {
      getBuffer: () => device.createBuffer({ size: 256, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer,
      allocateSlot: () => 0,
      getOffsetBytes: () => 0,
    };

    const mc = { getMaterialAt: (i: number) => (i === 0 ? 1 : null) };

    // First upsert
    engine.upsertMicroFromContainer([0, 0, 0], mc);

    const vertexFlag = (globalThis as any).GPUBufferUsage.VERTEX as number;
    const indexFlag = (globalThis as any).GPUBufferUsage.INDEX as number;
    const uniformFlag = (globalThis as any).GPUBufferUsage.UNIFORM as number;

    const firstVertexBuffers = device.createdBuffers.filter(b => (b.usage & vertexFlag) !== 0);
    const firstIndexBuffers = device.createdBuffers.filter(b => (b.usage & indexFlag) !== 0);
    const firstUniformBuffers = device.createdBuffers.filter(b => (b.usage & uniformFlag) !== 0);

    expect(firstVertexBuffers.length).toBe(1);
    expect(firstIndexBuffers.length).toBe(1);
    // With ring allocator there might not be a new UNIFORM buffer per upsert; accept >= 1
    expect(firstUniformBuffers.length).toBeGreaterThan(0);

    const firstVB = firstVertexBuffers[0];
    const firstIB = firstIndexBuffers[0];
    const firstUB = firstUniformBuffers[0];

    // Second upsert to same block should replace and destroy previous buffers
    engine.upsertMicroFromContainer([0, 0, 0], mc);

    const allVertexBuffers = device.createdBuffers.filter(b => (b.usage & vertexFlag) !== 0);
    expect(allVertexBuffers.length).toBe(2);

    expect(firstVB.destroyed).toBe(true);
    expect(firstIB.destroyed).toBe(true);
    // Allocator-managed UBO is shared; do not expect per-object UB destroy
  });
});


