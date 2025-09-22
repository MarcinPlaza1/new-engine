import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/pbr.wgsl?raw", () => ({ default: "" }));
import { Engine } from "../engine";

(globalThis as any).GPUTextureUsage = { RENDER_ATTACHMENT: 1 };

class FakeTexture implements GPUTexture {
  destroyed = false;
  createView(): GPUTextureView { return {} as GPUTextureView; }
  destroy(): void { this.destroyed = true; }
  label = "";
  width = 0; height = 0; depthOrArrayLayers = 0; mipLevelCount = 1; sampleCount = 1; dimension = "2d" as GPUTextureDimension; format = "depth24plus" as GPUTextureFormat;
}

class FakeDevice implements GPUDevice {
  textures: FakeTexture[] = [];
  queue: GPUQueue = { submit: () => {}, onSubmittedWorkDone: async () => {}, writeBuffer: () => {}, writeTexture: () => {}, copyExternalImageToTexture: () => {}, label: "" } as unknown as GPUQueue;
  createTexture(): GPUTexture { const t = new FakeTexture(); this.textures.push(t); return t as unknown as GPUTexture; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createBuffer(): GPUBuffer { return { destroy: () => {}, getMappedRange: () => new ArrayBuffer(0), unmap: () => {}, size: 0, usage: 0 } as unknown as GPUBuffer; }
  createCommandEncoder(): GPUCommandEncoder { return { beginRenderPass: () => ({ setPipeline: () => {}, setBindGroup: () => {}, end: () => {} } as unknown as GPURenderPassEncoder) } as unknown as GPUCommandEncoder; }
  createRenderPipeline(): GPURenderPipeline { return { getBindGroupLayout: () => ({}) as GPUBindGroupLayout } as GPURenderPipeline; }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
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

describe("Depth texture recreation on resize", () => {
  it("recreates depth texture (MSAA-aware) when canvas size changes", () => {
    const device = new FakeDevice();
    const engine: any = new Engine();
    engine.device = device;
    engine.pipeline = { getBindGroupLayout: () => ({}) } as GPURenderPipeline;
    const canvas: any = { clientWidth: 100, clientHeight: 50, width: 100, height: 50, isConnected: true } as HTMLCanvasElement;
    const ctx: any = { canvas, configure: () => {}, getCurrentTexture: () => ({ createView: () => ({}) }) } as GPUCanvasContext;
    (globalThis as any).window = { devicePixelRatio: 1, addEventListener: () => {}, removeEventListener: () => {} } as any;

    engine.context = ctx;
    engine.format = "rgba8unorm";
    engine["sampleCount"] = 4;
    // Seed initial attachments so we can verify resize behavior
    engine["recreateMsaaTargets"](canvas.width, canvas.height);
    // Initial depth via resize is a no-op when size is unchanged
    engine["handleResize"]();
    const before = [...device.textures];
    expect(before.length).toBeGreaterThan(0);

    // Change layout size (client dims). handleResize should update canvas width/height internally
    canvas.clientWidth = 200; canvas.clientHeight = 100;
    engine["handleResize"]();

    // The previous attachments should be destroyed and new ones created
    expect(device.textures.length).toBeGreaterThan(before.length);
    expect(before.some(t => (t as any).destroyed === true)).toBe(true);
  });
});


