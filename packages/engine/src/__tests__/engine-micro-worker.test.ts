import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { Engine } from "../engine";

(globalThis as any).GPUBufferUsage = { COPY_DST: 1, INDEX: 2, VERTEX: 4, UNIFORM: 8 };

class FakeBuffer implements GPUBuffer {
  size: number; usage: number; destroyed = false;
  constructor(size: number, usage: number) { this.size = size; this.usage = usage; }
  getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size); }
  unmap(): void {}
  destroy(): void { this.destroyed = true; }
}
class FakeDevice implements GPUDevice {
  created: FakeBuffer[] = [];
  queue: GPUQueue = { submit: () => {}, onSubmittedWorkDone: async () => {}, writeBuffer: () => {}, writeTexture: () => {}, copyExternalImageToTexture: () => {}, label: "" } as unknown as GPUQueue;
  createBuffer(desc: GPUBufferDescriptor): GPUBuffer { const b = new FakeBuffer(desc.size ?? 0, (desc.usage as number) ?? 0); this.created.push(b); return b as unknown as GPUBuffer; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createCommandEncoder(): GPUCommandEncoder { return {} as GPUCommandEncoder; }
  createRenderPipeline(): GPURenderPipeline { return { getBindGroupLayout: () => ({}) as GPUBindGroupLayout } as GPURenderPipeline; }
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

describe("Engine micro meshing worker feature flag + message flow", () => {
  it("queues job and builds GPU buffers upon worker result", async () => {
    const device = new FakeDevice();
    const engine: any = new Engine();
    engine.device = device;
    engine.pipeline = { getBindGroupLayout: () => ({}) } as unknown as GPURenderPipeline;
    engine.objectUniformAllocator = {
      getBuffer: () => device.createBuffer({ size: 256, usage: (globalThis as any).GPUBufferUsage.UNIFORM }) as unknown as GPUBuffer,
      allocateSlot: () => 0,
      getOffsetBytes: () => 0,
    };

    // Inject a fake worker-like object
    const listeners: Array<(e: MessageEvent) => void> = [];
    const fakeWorker: any = {
      addEventListener: (type: string, cb: (e: MessageEvent) => void) => { if (type === "message") listeners.push(cb); },
      postMessage: (msg: any) => {
        if (msg?.type === "meshBatch" && msg.jobs?.length) {
          const job = msg.jobs[0];
          // Minimal triangle for result to exercise upload path
          const positions = new Float32Array([0,0,0, 1,0,0, 0,1,0]);
          const normals = new Float32Array([0,0,1, 0,0,1, 0,0,1]);
          const uvs = new Float32Array([0,0, 1,0, 0,1]);
          const indices = new Uint16Array([0,1,2]);
          const result = { type: "meshBatchResult", results: [{ block: job.block, positions, normals, uvs, indices }] };
          // Call back asynchronously as worker would
          for (const cb of listeners) cb({ data: result } as MessageEvent);
        }
      },
      terminate: () => {},
    };

    engine["setupMicroWorker"](fakeWorker);
    engine.setMicroMeshingEnabled(true);

    const mc = { getMaterialAt: (i: number) => (i === 0 ? 1 : null) };
    engine.upsertMicroFromContainer([0,0,0], mc);
    // Allow scheduled microtask to flush the batch
    await Promise.resolve();

    // After the fake worker responds, the engine should have created buffers (vertex/index/uniform)
    const vbCount = device.created.filter(b => (b.usage & (globalThis as any).GPUBufferUsage.VERTEX) !== 0).length;
    const ibCount = device.created.filter(b => (b.usage & (globalThis as any).GPUBufferUsage.INDEX) !== 0).length;
    const ubCount = device.created.filter(b => (b.usage & (globalThis as any).GPUBufferUsage.UNIFORM) !== 0).length;
    expect(vbCount).toBeGreaterThan(0);
    expect(ibCount).toBeGreaterThan(0);
    expect(ubCount).toBeGreaterThan(0);
  });
});


