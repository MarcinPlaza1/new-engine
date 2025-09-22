import { describe, it, expect } from "vitest";
import { configureCanvasContext } from "../core/gpu-context";

(globalThis as any).GPUTextureUsage = { RENDER_ATTACHMENT: 1 };

class FakeDevice implements GPUDevice {
  label = "";
  queue: GPUQueue = { submit: () => {}, onSubmittedWorkDone: async () => {}, writeBuffer: () => {}, writeTexture: () => {}, copyExternalImageToTexture: () => {}, label: "" } as unknown as GPUQueue;
  createBuffer(): GPUBuffer { return {} as GPUBuffer; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createCommandEncoder(): GPUCommandEncoder { return { beginRenderPass: () => ({ end: () => {} } as unknown as GPURenderPassEncoder), finish: () => ({} as GPUCommandBuffer) } as unknown as GPUCommandEncoder; }
  createRenderPipeline(): GPURenderPipeline { return { getBindGroupLayout: () => ({} as GPUBindGroupLayout) } as unknown as GPURenderPipeline; }
  createRenderPipelineAsync(): Promise<GPURenderPipeline> { return Promise.resolve({ getBindGroupLayout: () => ({} as GPUBindGroupLayout) } as unknown as GPURenderPipeline); }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  createTexture(): GPUTexture { return { createView: () => ({} as GPUTextureView) } as unknown as GPUTexture; }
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

describe("GPU canvas context", () => {
  it("configures context and sets DPR-aware canvas size", () => {
    const device = new FakeDevice();
    const canvas: any = { clientWidth: 320, clientHeight: 200, width: 0, height: 0 } as HTMLCanvasElement;
    let configured: any = null;
    const ctx: any = {
      canvas,
      configure: (opts: any) => { configured = opts; },
    } as GPUCanvasContext;

    // Simulate high-DPI screen
    (globalThis as any).window = { devicePixelRatio: 2 } as any;

    const out = configureCanvasContext(ctx, device, "rgba8unorm", "opaque");

    expect(configured).toBeTruthy();
    expect(configured.device).toBe(device);
    expect(configured.format).toBe("rgba8unorm");
    expect(typeof configured.usage).toBe("number");

    // Dimensions should account for DPR
    expect(canvas.width).toBe(320 * 2);
    expect(canvas.height).toBe(200 * 2);
    expect(out.width).toBe(canvas.width);
    expect(out.height).toBe(canvas.height);
  });
});


