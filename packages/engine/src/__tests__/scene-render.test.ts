import { describe, it, expect, vi } from "vitest";

// Minimal GPU constants used by the engine
(globalThis as any).GPUBufferUsage = { COPY_DST: 1 << 0, INDEX: 1 << 1, VERTEX: 1 << 2, UNIFORM: 1 << 3 };
(globalThis as any).GPUTextureUsage = { RENDER_ATTACHMENT: 1 << 4, TEXTURE_BINDING: 1 << 5 };

// Stub raw shader imports used by the engine/shader loaders
vi.mock("../shaders/pbr.wgsl?raw", () => ({ default: "" }));
vi.mock("../shaders/overlay.wgsl?raw", () => ({ default: "" }));
vi.mock("../shaders/instanced.wgsl?raw", () => ({ default: "" }));
vi.mock("../shaders/grid.wgsl?raw", () => ({ default: "" }));

import { Engine } from "../engine";
import { Scene } from "../scene";

class FakeBuffer implements GPUBuffer { size: number; usage: number; destroyed = false; constructor(size: number, usage: number) { this.size = size; this.usage = usage; } getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size || 4); } unmap(): void {} destroy(): void { this.destroyed = true; } label = ""; mapAsync(): Promise<void> { return Promise.resolve(); } getState(): GPUBufferState { return "unmapped" as any; } }

class FakeTexture implements GPUTexture { createView(): GPUTextureView { return {} as GPUTextureView; } destroy(): void {} label = ""; width = 0; height = 0; depthOrArrayLayers = 1; dimension = "2d" as any; format = "rgba8unorm" as any; mipLevelCount = 1; sampleCount = 1; }

class FakeQueue implements GPUQueue {
  label = "";
  submit(): void {}
  onSubmittedWorkDone(): Promise<void> { return Promise.resolve(); }
  writeBuffer(): void {}
  writeTexture(): void {}
  copyExternalImageToTexture(): void {}
}

class FakePass implements GPURenderPassEncoder {
  label = "";
  drawCalls = 0;
  setPipeline(): void {}
  setBindGroup(): void {}
  setVertexBuffer(): void {}
  setIndexBuffer(): void {}
  drawIndexed(): void { this.drawCalls += 1; }
  end(): void {}
  // Unused in this test but required by interface
  pushDebugGroup(): void {}
  popDebugGroup(): void {}
  insertDebugMarker(): void {}
  beginOcclusionQuery(): void {}
  endOcclusionQuery(): void {}
  setViewport(): void {}
  setScissorRect(): void {}
  setBlendConstant(): void {}
  setStencilReference(): void {}
  setBindGroup0?(): void {}
}

class FakeEncoder implements GPUCommandEncoder {
  label = "";
  lastPass: FakePass | null = null;
  beginRenderPass(): GPURenderPassEncoder { this.lastPass = new FakePass(); return this.lastPass as unknown as GPURenderPassEncoder; }
  finish(): GPUCommandBuffer { return {} as GPUCommandBuffer; }
  // Unused but part of interface
  copyBufferToBuffer(): void {}
  copyBufferToTexture(): void {}
  copyTextureToBuffer(): void {}
  copyTextureToTexture(): void {}
  clearBuffer(): void {}
  resolveQuerySet(): void {}
  writeTimestamp(): void {}
  beginComputePass(): GPUComputePassEncoder { return {} as GPUComputePassEncoder; }
  insertDebugMarker(): void {}
  popDebugGroup(): void {}
  pushDebugGroup(): void {}
}

class FakeDevice implements GPUDevice {
  label = "";
  queue: GPUQueue = new FakeQueue();
  created: Array<GPUBuffer> = [];
  createBuffer(desc: GPUBufferDescriptor): GPUBuffer { const b = new FakeBuffer((desc.size as number) ?? 0, (desc.usage as number) ?? 0); this.created.push(b as unknown as GPUBuffer); return b as unknown as GPUBuffer; }
  createBindGroup(): GPUBindGroup { return {} as GPUBindGroup; }
  createBindGroupLayout(): GPUBindGroupLayout { return {} as GPUBindGroupLayout; }
  createCommandEncoder(): GPUCommandEncoder { return new FakeEncoder() as unknown as GPUCommandEncoder; }
  createRenderPipeline(): GPURenderPipeline { return { getBindGroupLayout: () => ({} as GPUBindGroupLayout) } as unknown as GPURenderPipeline; }
  createRenderPipelineAsync(): Promise<GPURenderPipeline> { return Promise.resolve({ getBindGroupLayout: () => ({} as GPUBindGroupLayout) } as unknown as GPURenderPipeline); }
  createSampler(): GPUSampler { return {} as GPUSampler; }
  createShaderModule(): GPUShaderModule { return {} as GPUShaderModule; }
  createTexture(): GPUTexture { return new FakeTexture() as unknown as GPUTexture; }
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

describe("Scene rendering", () => {
  it("issues draw calls for a simple scene on frame render", async () => {
    const device = new FakeDevice();
    const engine: any = new Engine();

    // Minimal GPU canvas context
    const canvas: any = { width: 256, height: 256, clientWidth: 256, clientHeight: 256 };
    const context: any = { canvas, configure: () => {}, getCurrentTexture: () => ({ createView: () => ({}) }) };

    // Wire minimal engine state (skip full initialize())
    engine.device = device;
    engine.context = context;
    engine.format = "rgba8unorm";
    engine.sceneUniformBuffer = device.createBuffer({ size: 80, usage: (globalThis as any).GPUBufferUsage.UNIFORM });
    engine.baseSceneBindGroup = {} as GPUBindGroup;
    engine.sceneBindGroupInstanced = {} as GPUBindGroup;
    engine.styleBindGroup = {} as GPUBindGroup;
    engine.debugBindGroup = {} as GPUBindGroup;
    engine.terrainBindGroup = {} as GPUBindGroup;
    engine.pipeline = device.createRenderPipeline({} as any);
    engine.instancedPipeline = device.createRenderPipeline({} as any);

    // Real TerrainRenderer path: create a scene with one cube entity
    const engineContext: any = {
      device,
      bindGroupLayout: engine.pipeline.getBindGroupLayout(1),
      objectUniformAllocator: {
        getBuffer: () => device.createBuffer({ size: 256, usage: (globalThis as any).GPUBufferUsage.UNIFORM }),
        allocateSlot: () => 0,
        getOffsetBytes: () => 0,
      },
    };
    engine.scene = new Scene(engineContext, engine.camera, undefined);
    await engine.scene.load({
      id: "s1",
      name: "Test",
      assetBaseUrl: "",
      entities: [
        { id: "e1", primitive: "cube", transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] } } as any,
      ],
    } as any);

    // Inject a lightweight terrain renderer that executes drawIndexed
    const { TerrainRenderer } = await import("../rendering/passes/terrain-renderer");
    engine["terrainRendererHelper"] = new TerrainRenderer({
      device,
      basePipeline: engine.pipeline,
      instancedPipeline: engine.instancedPipeline,
      baseSceneBindGroup: engine.baseSceneBindGroup,
      instancedSceneBindGroup: engine.sceneBindGroupInstanced,
      styleBindGroup: engine.styleBindGroup,
      terrainBindGroup: engine.terrainBindGroup,
      debugBindGroup: engine.debugBindGroup,
    });

    // Disable coarse/micro helper paths to isolate scene drawing
    engine["drawCoarseFn"] = () => 0;
    engine["drawMicroFn"] = () => 0;

    // Render a single frame
    (engine as any)["drawFrame"]();

    const metrics = engine.getMetrics();
    expect(metrics.drawCalls).toBeGreaterThan(0);
  });
});


