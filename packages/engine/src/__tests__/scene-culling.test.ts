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
  createBuffer(desc: GPUBufferDescriptor): GPUBuffer { return new FakeBuffer(desc.size ?? 0, (desc.usage as number) ?? 0) as unknown as GPUBuffer; }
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

describe("Scene frustum culling", () => {
  it("culls entity outside frustum and keeps one inside", async () => {
    const device = new FakeDevice();
    const camera = new PerspectiveCamera();
    camera.aspect = 1;
    const context = { device, bindGroupLayout: {} as GPUBindGroupLayout };
    const scene = new Scene(context as any, camera, undefined);

    await scene.load({
      id: "test",
      name: "test",
      entities: [
        {
          id: "inside",
          name: "inside",
          primitive: "cube",
          transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
          script: "",
        },
        {
          id: "outside",
          name: "outside",
          primitive: "cube",
          transform: { position: [200,0,0], rotation: [0,0,0], scale: [1,1,1] },
          script: "",
        },
      ],
    });

    // Run update to compute visibility flags (sphere + AABB culling)
    scene.update(0);

    const renderables = Array.from(scene.getRenderables());
    const ids = renderables.map((r: any) => r.descriptor.id);
    expect(ids).toContain("inside");
    expect(ids).not.toContain("outside");
    expect(renderables.length).toBe(1);
  });
});


