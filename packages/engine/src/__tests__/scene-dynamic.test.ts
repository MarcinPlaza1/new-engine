import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { Scene } from "../scene";
import { PerspectiveCamera } from "../camera";

(globalThis as any).GPUBufferUsage = { COPY_DST: 1, INDEX: 2, VERTEX: 4, UNIFORM: 8 };

class FakeBuffer implements GPUBuffer {
  size: number; usage: number; destroyed = false; constructor(size: number, usage: number) { this.size = size; this.usage = usage; }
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

describe("Scene dynamic APIs and utilities", () => {
  it("adds, updates, removes entities; toggles culling; serializes; computes bounds", async () => {
    const device = new FakeDevice();
    const camera = new PerspectiveCamera();
    camera.aspect = 1;
    const context = { device, bindGroupLayout: {} as GPUBindGroupLayout };
    const scene = new Scene(context as any, camera, undefined);

    await scene.load({
      id: "s1",
      name: "Scene 1",
      assetBaseUrl: undefined,
      entities: [
        { id: "a", name: "A", primitive: "cube", transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] }, script: "" },
      ],
    });

    // Initially one entity visible
    scene.update(0);
    expect(Array.from(scene.getRenderables()).length).toBe(1);

    // Add another dynamically, far away so culling might hide it
    await scene.addEntityDynamic({ id: "b", name: "B", primitive: "cube", transform: { position: [999,0,0], rotation: [0,0,0], scale: [1,1,1] }, script: "" });
    scene.update(0);
    const withCull = scene.getCullingStats();
    expect(withCull.visible + withCull.culled).toBe(2);
    expect(withCull.visible).toBe(1);

    // Disable culling: both visible
    scene.setFrustumCullingEnabled(false);
    scene.update(0);
    const noCull = scene.getCullingStats();
    expect(noCull.visible).toBe(2);
    expect(scene.isFrustumCullingEnabled()).toBe(false);

    // Update entity B to move near origin and change primitive
    await scene.updateEntity("b", { transform: { position: [1,0,0] }, primitive: "sphere" });
    scene.setFrustumCullingEnabled(true);
    scene.update(0);
    const afterUpdate = Array.from(scene.getRenderables()).map((r: any) => r.descriptor.id);
    expect(afterUpdate).toContain("b");

    // Bounds for single entity
    const bBounds = scene.getEntityWorldBounds("b");
    expect(bBounds).not.toBeNull();
    const world = scene.getWorldBounds();
    expect(world).not.toBeNull();
    if (world) {
      expect(world.min[0]).toBeLessThanOrEqual(world.max[0]);
    }

    // Serialize should include 2 entities and metadata
    const s = scene.serialize();
    expect(s.entities.length).toBe(2);
    expect(s.id).toBe("s1");
    expect(s.name).toBe("Scene 1");

    // Remove B
    scene.removeEntity("b");
    scene.update(0);
    const idsAfterRemove = Array.from(scene.getRenderables()).map((r: any) => r.descriptor.id);
    expect(idsAfterRemove).toEqual(["a"]);
  });
});


