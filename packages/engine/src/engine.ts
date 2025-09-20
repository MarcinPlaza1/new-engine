import type { EngineHooks, EngineMetrics, SceneDescriptor } from "@ugc/types";
import { MICRO_RES } from "@ugc/types";
import { mat3, mat4 } from "gl-matrix";
import { ddaCoarse, ddaMicro, greedyMeshMicro, greedyMeshCoarse, microIndex, type Ray, type BlockAccessor, type Block } from "@ugc/voxels";
import { PerspectiveCamera } from "./camera";
import { Scene } from "./scene";
import { VERTEX_BYTE_STRIDE } from "./geometry";
import shaderSource from "./shaders/basic.wgsl?raw";
import type { EngineContext } from "./context";

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  hooks?: EngineHooks;
  backgroundColor?: [number, number, number, number];
  microMeshingWorker?: Worker | null;
}

export class Engine {
  public device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private pipeline!: GPURenderPipeline;
  private overlayPipeline!: GPURenderPipeline;
  private depthTexture!: GPUTexture;
  private overlayVertexBuffer!: GPUBuffer;
  private overlayIndexBuffer!: GPUBuffer;
  private overlayIndexCount = 0;
  private overlayMvpBuffer!: GPUBuffer;
  private overlayColorBuffer!: GPUBuffer;
  private overlayBindGroup!: GPUBindGroup;
  private overlayBlock: [number, number, number] | null = null;
  private overlayColor: [number, number, number, number] = [0.45, 0.85, 1.0, 0.25];
  private overlayScale = 1.001;
  private microCellOverlayColor: [number, number, number, number] = [0.55, 0.9, 1.0, 0.35];
  private microCellOverlayScale = 1.02;
  public blockAccessor: BlockAccessor | null = null;
  public resolveMicro: ((handle: number) => { getMaterialAt: (idx: number) => number | null } | undefined) | null = null;
  private microRenderables: Array<{
    block: [number, number, number];
    vertexBuffer: GPUBuffer;
    indexBuffer: GPUBuffer;
    indexFormat: GPUIndexFormat;
    indexCount: number;
    uniformBuffer: GPUBuffer;
    bindGroup: GPUBindGroup;
  }> = [];
  private coarseRenderables: Array<{
    vertexBuffer: GPUBuffer;
    indexBuffer: GPUBuffer;
    indexFormat: GPUIndexFormat;
    indexCount: number;
    uniformBuffer: GPUBuffer;
    bindGroup: GPUBindGroup;
  }> = [];
  private gridPipeline!: GPURenderPipeline;
  private gridVertexBuffer!: GPUBuffer;
  private gridVertexCount = 0;
  private gridMvpBuffer!: GPUBuffer;
  private gridColorBuffer!: GPUBuffer;
  private gridBindGroup!: GPUBindGroup;
  private gridColor: [number, number, number, number] = [0.6, 0.9, 1.0, 0.25];
  private microOverlayBlock: [number, number, number] | null = null;
  private microOverlayCell: number | null = null;
  private gridEnabled = true;
  private scene: Scene | null = null;
  public camera = new PerspectiveCamera();
  private instancedPipeline!: GPURenderPipeline;
  private sceneUniformBuffer!: GPUBuffer;
  private sceneBindGroup!: GPUBindGroup;
  private depthWidth = 0;
  private depthHeight = 0;
  private animationFrame: number | null = null;
  private running = false;
  private metrics: EngineMetrics = { fps: 0, frameTime: 0, drawCalls: 0 };
  private hooks?: EngineHooks;
  private lastFrame = performance.now();
  private metricsAccumulator = { frames: 0, time: 0 };
  private lastTimings = { drawMainMs: 0, overlayMs: 0 };
  private backgroundColor: [number, number, number, number] = [0.05, 0.05, 0.07, 1];
  private playbackActive = true;
  private resizeObserver: ResizeObserver | null = null;
  private onWindowResize: (() => void) | null = null;
  private microWorker: Worker | null = null;
  private microBatchQueue: Array<{
    block: [number, number, number];
    materials: Uint16Array;
    neighbors: { nx: Uint16Array; px: Uint16Array; ny: Uint16Array; py: Uint16Array; nz: Uint16Array; pz: Uint16Array };
  }> = [];
  private microBatchScheduled = false;
  private microWorkerBusy = false;
  private useMicroWorker = false;
  private stressTestBlocks: Array<[number, number, number]> = [];

  // Declarations for prototype-augmented methods
  private microQuadsToGeometry!: (quads: Quad[]) => {
    positions: Float32Array;
    normals: Float32Array;
    uvs: Float32Array;
    indices: number[];
  };
  private writeObjectUniforms!: (
    uniformBuffer: GPUBuffer,
    block: [number, number, number],
    baseColor: [number, number, number],
    metallic: number,
    roughness: number,
    ao: number,
    emissive: [number, number, number]
  ) => void;
  private sampleNeighborFilled!: (block: [number, number, number], x: number, y: number, z: number) => boolean;
  public sampleNeighborMaterial!: (block: [number, number, number], x: number, y: number, z: number) => number;
  private coarseQuadsToGeometry!: (quads: any[]) => {
    positions: Float32Array;
    normals: Float32Array;
    uvs: Float32Array;
    indices: number[];
  };
  private buildMicroGridVertices!: () => Float32Array;

  static async create(options: EngineOptions): Promise<Engine> {
    const instance = new Engine();
    await instance.initialize(options);
    return instance;
  }

  private async initialize(options: EngineOptions) {
    this.hooks = options.hooks;
    if (options.backgroundColor) {
      this.backgroundColor = options.backgroundColor;
    }

    if (!navigator.gpu) {
      throw new Error("WebGPU not supported in this browser");
    }

    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error("Unable to acquire GPU adapter");
    }

    this.device = await adapter.requestDevice();
    const context = options.canvas.getContext("webgpu");
    if (!context) {
      throw new Error("Unable to create WebGPU context");
    }
    this.context = context;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.configureContext();

    const basicModule = this.device.createShaderModule({ code: shaderSource });
    this.pipeline = this.device.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: basicModule,
        entryPoint: "vs_main",
        buffers: [
          {
            arrayStride: VERTEX_BYTE_STRIDE,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "float32x3" },
              { shaderLocation: 2, offset: 24, format: "float32x2" },
            ],
          },
        ],
      },
      fragment: {
        module: basicModule,
        entryPoint: "fs_main",
        targets: [{ format: this.format }],
      },
      primitive: {
        topology: "triangle-list",
        cullMode: "back",
      },
      depthStencil: {
        depthWriteEnabled: true,
        depthCompare: "less",
        format: "depth24plus",
      },
    });

    const overlaySrc = await import("./shaders/overlay.wgsl?raw").then(m => m.default);
    const overlayModule = this.device.createShaderModule({ code: overlaySrc });
    this.overlayPipeline = this.device.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: overlayModule,
        entryPoint: "vs_main",
        buffers: [
          { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] },
        ],
      },
      fragment: {
        module: overlayModule,
        entryPoint: "fs_main",
        targets: [{ format: this.format, blend: { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } } }],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { depthWriteEnabled: false, depthCompare: "less", format: "depth24plus" },
    });

    // Overlay resources: unit cube buffers and uniforms
    {
      const positions = new Float32Array([
        -0.5, -0.5,  0.5,  0.5, -0.5,  0.5,  0.5,  0.5,  0.5, -0.5,  0.5,  0.5,
        -0.5, -0.5, -0.5,  0.5, -0.5, -0.5,  0.5,  0.5, -0.5, -0.5,  0.5, -0.5,
      ]);
      const indices = new Uint16Array([
        0, 1, 2, 0, 2, 3,
        1, 5, 6, 1, 6, 2,
        5, 4, 7, 5, 7, 6,
        4, 0, 3, 4, 3, 7,
        3, 2, 6, 3, 6, 7,
        4, 5, 1, 4, 1, 0,
      ]);
      this.overlayVertexBuffer = this.device.createBuffer({
        size: positions.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true,
      });
      new Float32Array(this.overlayVertexBuffer.getMappedRange()).set(positions);
      this.overlayVertexBuffer.unmap();
      this.overlayIndexBuffer = this.device.createBuffer({
        size: indices.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true,
      });
      new Uint16Array(this.overlayIndexBuffer.getMappedRange()).set(indices);
      this.overlayIndexBuffer.unmap();
      this.overlayIndexCount = indices.length;

      this.overlayMvpBuffer = this.device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.overlayColorBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.overlayBindGroup = this.device.createBindGroup({
        layout: this.overlayPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.overlayMvpBuffer } },
          { binding: 1, resource: { buffer: this.overlayColorBuffer } },
        ],
      });
      this.device.queue.writeBuffer(this.overlayColorBuffer, 0, new Float32Array(this.overlayColor));
    }

    // Micro grid (lines) pipeline and resources
    {
      this.gridPipeline = this.device.createRenderPipeline({
        layout: "auto",
        vertex: {
          module: overlayModule,
          entryPoint: "vs_main",
          buffers: [ { arrayStride: 12, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x3" } ] } ],
        },
        fragment: {
          module: overlayModule,
          entryPoint: "fs_main",
          targets: [ { format: this.format, blend: { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } } } ],
        },
        primitive: { topology: "line-list", cullMode: "none" },
        depthStencil: { depthWriteEnabled: false, depthCompare: "always", format: "depth24plus" },
      });
      const gridVertices = this.buildMicroGridVertices();
      this.gridVertexBuffer = this.device.createBuffer({ size: gridVertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
      new Float32Array(this.gridVertexBuffer.getMappedRange()).set(gridVertices);
      this.gridVertexBuffer.unmap();
      this.gridVertexCount = gridVertices.length / 3;
      this.gridMvpBuffer = this.device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.gridColorBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.gridBindGroup = this.device.createBindGroup({ layout: this.gridPipeline.getBindGroupLayout(0), entries: [ { binding: 0, resource: { buffer: this.gridMvpBuffer } }, { binding: 1, resource: { buffer: this.gridColorBuffer } } ] });
      // Brighter grid with higher alpha to be easily visible
      this.device.queue.writeBuffer(this.gridColorBuffer, 0, new Float32Array(this.gridColor));
    }

    // Instanced pipeline and scene uniforms
    {
      const instancedSrc = await import("./shaders/instanced.wgsl?raw").then(m => m.default);
      const instancedModule = this.device.createShaderModule({ code: instancedSrc });
      this.sceneUniformBuffer = this.device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const instancedLayout = this.device.createBindGroupLayout({
        entries: [ { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } } ]
      });
      this.sceneBindGroup = this.device.createBindGroup({ layout: instancedLayout, entries: [ { binding: 0, resource: { buffer: this.sceneUniformBuffer } } ] });
      this.instancedPipeline = this.device.createRenderPipeline({
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [instancedLayout] }),
        vertex: {
          module: instancedModule,
          entryPoint: "vs_main_instanced",
          buffers: [
            // mesh vertex buffer
            { arrayStride: VERTEX_BYTE_STRIDE, attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "float32x3" },
              { shaderLocation: 2, offset: 24, format: "float32x2" },
            ]},
            // instance buffer: model(4xvec4) + normal(4xvec4) + baseColor + materialParams + emissive = 11 vec4s = 176 bytes
            { arrayStride: 176, stepMode: "instance", attributes: [
              { shaderLocation: 3, offset: 0, format: "float32x4" },
              { shaderLocation: 4, offset: 16, format: "float32x4" },
              { shaderLocation: 5, offset: 32, format: "float32x4" },
              { shaderLocation: 6, offset: 48, format: "float32x4" },
              { shaderLocation: 7, offset: 64, format: "float32x4" },
              { shaderLocation: 8, offset: 80, format: "float32x4" },
              { shaderLocation: 9, offset: 96, format: "float32x4" },
              { shaderLocation: 10, offset: 112, format: "float32x4" },
              { shaderLocation: 11, offset: 128, format: "float32x4" },
              { shaderLocation: 12, offset: 144, format: "float32x4" },
              { shaderLocation: 13, offset: 160, format: "float32x4" },
            ]}
          ]
        },
        fragment: { module: instancedModule, entryPoint: "fs_main_instanced", targets: [{ format: this.format }] },
        primitive: { topology: "triangle-list", cullMode: "back" },
        depthStencil: { depthWriteEnabled: true, depthCompare: "less", format: "depth24plus" }
      });
    }

    // Depth texture must match the configured canvas size (in device pixels)
    const c = this.context.canvas as HTMLCanvasElement;
    this.resizeDepthTexture(c.width, c.height);

    this.camera.aspect = options.canvas.clientWidth / options.canvas.clientHeight;

    // Use ResizeObserver for canvas size changes and window resize as a fallback
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(options.canvas);
    }
    this.onWindowResize = () => this.handleResize();
    window.addEventListener("resize", this.onWindowResize);

    this.hooks?.onInitialized?.({ device: this.device, format: this.format });

    // Setup micro-meshing worker (optional)
    this.setupMicroWorker(options.microMeshingWorker ?? null);
  }

  private configureContext() {
    const canvas = this.context.canvas as HTMLCanvasElement;
    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: "opaque",
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    canvas.width = canvas.clientWidth * window.devicePixelRatio;
    canvas.height = canvas.clientHeight * window.devicePixelRatio;
    // Ensure depth texture is allocated to match current canvas size
    this.resizeDepthTexture(canvas.width, canvas.height);
  }

  private resizeDepthTexture(width: number, height: number) {
    if (this.depthTexture) {
      this.depthTexture.destroy();
    }
    this.depthTexture = this.device.createTexture({
      size: { width: Math.max(1, width), height: Math.max(1, height) },
      format: "depth24plus",
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.depthWidth = Math.max(1, width);
    this.depthHeight = Math.max(1, height);
  }

  private handleResize() {
    const canvas = this.context.canvas as HTMLCanvasElement;
    if (!canvas.isConnected) {
      return;
    }
    canvas.width = canvas.clientWidth * window.devicePixelRatio;
    canvas.height = canvas.clientHeight * window.devicePixelRatio;
    this.resizeDepthTexture(canvas.width, canvas.height);
    this.camera.aspect = canvas.width / canvas.height;
    this.hooks?.onResize?.({ width: canvas.width, height: canvas.height });
  }

  async loadScene(descriptor: SceneDescriptor) {
    const context: EngineContext = {
      device: this.device,
      bindGroupLayout: this.pipeline.getBindGroupLayout(0),
    };
    this.scene?.dispose();
    this.scene = new Scene(context, this.camera, this.hooks);
    this.scene.setPlaybackActive(this.playbackActive);
    await this.scene.load(descriptor);
  }

  start() {
    if (this.running) {
      return;
    }
    this.running = true;
    // Ensure canvas/depth sizes match the current layout before first frame
    this.handleResize();
    const fixedDt = 1 / 60; // 60 Hz fixed update
    const maxDt = fixedDt * 3; // clamp to avoid spiral of death
    let accumulator = 0;
    let last = performance.now();
    const loop = (timestamp: number) => {
      if (!this.running) {
        return;
      }
      const rawDeltaSec = (timestamp - last) / 1000;
      const deltaSec = Math.min(rawDeltaSec, maxDt);
      last = timestamp;
      accumulator += deltaSec;

      while (accumulator >= fixedDt) {
        this.scene?.update(fixedDt);
        this.hooks?.onFrame?.(fixedDt);
        accumulator -= fixedDt;
      }

      this.drawFrame();
      this.animationFrame = requestAnimationFrame(loop);
    };
    this.animationFrame = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  setPlaybackActive(active: boolean) {
    this.playbackActive = active;
    this.scene?.setPlaybackActive(active);
  }

  // New: overlay selection API
  setSelectedBlock(block: [number, number, number] | null) {
    this.overlayBlock = block;
  }

  setOverlayColor(color: [number, number, number, number]) {
    this.overlayColor = color;
    if (this.overlayColorBuffer) {
      this.device.queue.writeBuffer(this.overlayColorBuffer, 0, new Float32Array(color));
    }
  }

  setOverlayThickness(scale: number) {
    // Slightly above 1 to avoid z-fighting, clamp to reasonable range
    const s = Math.max(1.0001, Math.min(scale, 1.1));
    this.overlayScale = s;
  }

  setMicroOverlay(block: [number, number, number] | null, cell: number | null) {
    this.microOverlayBlock = block;
    this.microOverlayCell = cell;
  }

  setGridEnabled(enabled: boolean) {
    this.gridEnabled = enabled;
  }

  setGridColor(color: [number, number, number, number]) {
    this.gridColor = color;
    if (this.gridColorBuffer) {
      this.device.queue.writeBuffer(this.gridColorBuffer, 0, new Float32Array(this.gridColor));
    }
  }

  setMicroCellOverlayColor(color: [number, number, number, number]) {
    this.microCellOverlayColor = color;
  }

  setMicroCellOverlayThickness(scale: number) {
    const s = Math.max(1.0, Math.min(scale, 1.2));
    this.microCellOverlayScale = s;
  }

  setBlockAccessor(accessor: BlockAccessor | null) {
    this.blockAccessor = accessor;
  }

  setMicroResolver(resolver: ((handle: number) => { getMaterialAt: (idx: number) => number | null } | undefined) | null) {
    this.resolveMicro = resolver;
  }

  rebuildCoarseFromChunk(chunk: { size: number; blocks: any[] }) {
    // Build coarse quads, convert to geometry (block world space)
    const quads = greedyMeshCoarse({ size: chunk.size, blocks: chunk.blocks.map((b: any) => (b.kind === "micro" && b.uniformMaterialId == null ? { kind: "air" } : (b.kind === "micro" ? { kind: "micro", uniformMaterialId: b.uniformMaterialId } : b))) });
    const { positions, normals, uvs, indices } = this.coarseQuadsToGeometry(quads);
    const vertexCount = positions.length / 3;
    const interleaved = new Float32Array(vertexCount * 8);
    for (let i = 0; i < vertexCount; i++) {
      const b = i * 8;
      interleaved[b + 0] = positions[i * 3 + 0];
      interleaved[b + 1] = positions[i * 3 + 1];
      interleaved[b + 2] = positions[i * 3 + 2];
      interleaved[b + 3] = normals[i * 3 + 0];
      interleaved[b + 4] = normals[i * 3 + 1];
      interleaved[b + 5] = normals[i * 3 + 2];
      interleaved[b + 6] = uvs[i * 2 + 0];
      interleaved[b + 7] = uvs[i * 2 + 1];
    }
    const vb = this.device.createBuffer({ size: interleaved.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    new Float32Array(vb.getMappedRange()).set(interleaved);
    vb.unmap();
    const idxArray = indices.some(i => i > 65535) ? new Uint32Array(indices) : new Uint16Array(indices);
    const indexBuffer = this.device.createBuffer({ size: idxArray.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    if (idxArray instanceof Uint32Array) new Uint32Array(indexBuffer.getMappedRange()).set(idxArray); else new Uint16Array(indexBuffer.getMappedRange()).set(idxArray);
    indexBuffer.unmap();
    const uniformBuffer = this.device.createBuffer({ size: 64 * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });
    // Write identity model (chunk at origin)
    const baseColor: [number, number, number] = [1, 1, 1];
    this.writeObjectUniforms(uniformBuffer, [0, 0, 0], baseColor, 0.0, 0.7, 1.0, [0, 0, 0]);
    // Replace single coarse renderable (for demo)
    for (const r of this.coarseRenderables) { r.vertexBuffer.destroy(); r.indexBuffer.destroy(); r.uniformBuffer.destroy(); }
    this.coarseRenderables = [{ vertexBuffer: vb, indexBuffer, indexFormat: idxArray instanceof Uint32Array ? "uint32" : "uint16", indexCount: idxArray.length, uniformBuffer, bindGroup }];
  }

  upsertMicroFromContainer(block: [number, number, number], mc: { getMaterialAt: (i: number) => number | null }) {
    // If worker available, enqueue job for batch processing
    if (this.microWorker && this.useMicroWorker) {
      const materials = new Uint16Array(MICRO_RES * MICRO_RES * MICRO_RES);
      for (let z = 0; z < MICRO_RES; z++) {
        for (let y = 0; y < MICRO_RES; y++) {
          for (let x = 0; x < MICRO_RES; x++) {
            const idx = microIndex(x, y, z);
            materials[idx] = mc.getMaterialAt(idx) ?? 0;
          }
        }
      }
      const neighbors = this.buildMicroNeighborPlanes(block);
      this.enqueueMicroJob({ block, materials, neighbors });
      return;
    }

    const t0 = performance.now();
    // Build micro geometry via greedy quads then convert to triangles
    const sampler = {
      isFilled: (x: number, y: number, z: number) => mc.getMaterialAt(microIndex(x, y, z)) != null,
      materialOf: (x: number, y: number, z: number) => mc.getMaterialAt(microIndex(x, y, z)) ?? 0,
    } as const;
    const neighbors = {
      isNeighborFilled: (x: number, y: number, z: number) => this.sampleNeighborFilled(block, x, y, z),
      neighborMaterialOf: (x: number, y: number, z: number) => this.sampleNeighborMaterial(block, x, y, z),
    } as const;
    const quads = greedyMeshMicro(sampler, neighbors);
    const { positions, normals, uvs, indices } = this.microQuadsToGeometry(quads);

    // Create GPU buffers
    // Interleave into one Float32Array matching VERTEX_BYTE_STRIDE (pos, normal, uv)
    const vertexCount = positions.length / 3;
    const interleaved = new Float32Array(vertexCount * 8);
    for (let i = 0; i < vertexCount; i++) {
      const b = i * 8;
      interleaved[b + 0] = positions[i * 3 + 0];
      interleaved[b + 1] = positions[i * 3 + 1];
      interleaved[b + 2] = positions[i * 3 + 2];
      interleaved[b + 3] = normals[i * 3 + 0];
      interleaved[b + 4] = normals[i * 3 + 1];
      interleaved[b + 5] = normals[i * 3 + 2];
      interleaved[b + 6] = uvs[i * 2 + 0];
      interleaved[b + 7] = uvs[i * 2 + 1];
    }
    const vb = this.device.createBuffer({ size: interleaved.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    new Float32Array(vb.getMappedRange()).set(interleaved);
    vb.unmap();

    const idxArray = indices.some(i => i > 65535) ? new Uint32Array(indices) : new Uint16Array(indices);
    const indexBuffer = this.device.createBuffer({ size: idxArray.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    if (idxArray instanceof Uint32Array) {
      new Uint32Array(indexBuffer.getMappedRange()).set(idxArray);
    } else {
      new Uint16Array(indexBuffer.getMappedRange()).set(idxArray);
    }
    indexBuffer.unmap();
    const buildMs = performance.now() - t0;

    const uniformBuffer = this.device.createBuffer({ size: 64 * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });

    // Write initial uniforms
    this.writeObjectUniforms(uniformBuffer, block, [1, 1, 1], 0.0, 0.7, 1.0, [0, 0, 0]);

    // Replace any existing micro renderable for this block
    const existingIndex = this.microRenderables.findIndex((r) => r.block[0] === block[0] && r.block[1] === block[1] && r.block[2] === block[2]);
    const entry = {
      block,
      vertexBuffer: vb,
      indexBuffer,
      indexFormat: idxArray instanceof Uint32Array ? "uint32" as const : "uint16" as const,
      indexCount: idxArray.length,
      uniformBuffer,
      bindGroup,
    };
    if (existingIndex >= 0) {
      const old = this.microRenderables[existingIndex];
      old.vertexBuffer.destroy();
      old.indexBuffer.destroy();
      old.uniformBuffer.destroy();
      this.microRenderables[existingIndex] = entry;
    } else {
      this.microRenderables.push(entry);
    }

    const t1 = performance.now();
    const uploadMs = t1 - (t0 + buildMs);
    // Store last timings to publish via metrics
    (this.metrics as any).microMeshBuildMs = buildMs;
    (this.metrics as any).microUploadMs = uploadMs;
  }

  removeMicroRenderable(block: [number, number, number]) {
    const idx = this.microRenderables.findIndex((r) => r.block[0] === block[0] && r.block[1] === block[1] && r.block[2] === block[2]);
    if (idx >= 0) {
      const old = this.microRenderables[idx];
      old.vertexBuffer.destroy();
      old.indexBuffer.destroy();
      old.uniformBuffer.destroy();
      this.microRenderables.splice(idx, 1);
    }
  }

  getMetrics(): EngineMetrics {
    return this.metrics;
  }

  private setupMicroWorker(customWorker: Worker | null) {
    try {
      this.microWorker = customWorker ?? new Worker(new URL("./workers/micro-mesh.worker.ts", import.meta.url), { type: "module" });
    } catch {
      this.microWorker = customWorker ?? null;
    }
    if (!this.microWorker) return;
    this.useMicroWorker = true;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as any;
      if (!data || data.type !== "meshBatchResult") return;
      this.microWorkerBusy = false;
      const tStartUpload = performance.now();
      for (const res of data.results as Array<{ block: [number, number, number]; positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint16Array }>) {
        this.buildMicroRenderableFromGeometry(res.block, res.positions, res.normals, res.uvs, Array.from(res.indices));
      }
      const tEndUpload = performance.now();
      (this.metrics as any).microUploadMs = tEndUpload - tStartUpload;
      // If more queued, flush next
      if (this.microBatchQueue.length) {
        this.flushMicroBatch();
      }
    };
    this.microWorker.addEventListener("message", onMessage);
  }

  private enqueueMicroJob(job: { block: [number, number, number]; materials: Uint16Array; neighbors: { nx: Uint16Array; px: Uint16Array; ny: Uint16Array; py: Uint16Array; nz: Uint16Array; pz: Uint16Array } }) {
    this.microBatchQueue.push(job);
    if (!this.microBatchScheduled) {
      this.microBatchScheduled = true;
      Promise.resolve().then(() => {
        this.microBatchScheduled = false;
        this.flushMicroBatch();
      });
    }
  }

  // Perf harness: schedule N micro meshing jobs around camera and snapshot FPS metrics
  async runMicroMeshingStressTest(numJobs = 1000): Promise<{ beforeFps: number; afterFps: number; buildMs?: number; uploadMs?: number }> {
    // Ensure worker is enabled
    this.setMicroMeshingEnabled(true);
    if (!this.microWorker) {
      return { beforeFps: this.metrics.fps, afterFps: this.metrics.fps };
    }

    // Create or reuse a ring of blocks near camera
    const cam = this.camera.position;
    const cx = Math.round(cam[0]);
    const cy = Math.round(cam[1]);
    const cz = Math.round(cam[2]);
    const blocks: Array<[number, number, number]> = [];
    const radius = Math.ceil(Math.cbrt(numJobs));
    for (let dz = -radius; dz <= radius && blocks.length < numJobs; dz++) {
      for (let dy = -radius; dy <= radius && blocks.length < numJobs; dy++) {
        for (let dx = -radius; dx <= radius && blocks.length < numJobs; dx++) {
          blocks.push([cx + dx, cy + dy, cz + dz]);
        }
      }
    }
    this.stressTestBlocks = blocks;

    const mkMaterials = () => {
      const arr = new Uint16Array(MICRO_RES * MICRO_RES * MICRO_RES);
      for (let z = 0; z < MICRO_RES; z++) {
        for (let y = 0; y < MICRO_RES; y++) {
          for (let x = 0; x < MICRO_RES; x++) {
            // Simple pattern: fill shell to create quads
            const isShell = (x === 0 || y === 0 || z === 0 || x === MICRO_RES - 1 || y === MICRO_RES - 1 || z === MICRO_RES - 1);
            arr[x + y * MICRO_RES + z * MICRO_RES * MICRO_RES] = isShell ? 1 : 0;
          }
        }
      }
      return arr;
    };
    const neighbors = { nx: new Uint16Array(MICRO_RES * MICRO_RES), px: new Uint16Array(MICRO_RES * MICRO_RES), ny: new Uint16Array(MICRO_RES * MICRO_RES), py: new Uint16Array(MICRO_RES * MICRO_RES), nz: new Uint16Array(MICRO_RES * MICRO_RES), pz: new Uint16Array(MICRO_RES * MICRO_RES) };

    const beforeFps = this.metrics.fps;
    const tStart = performance.now();
    for (let i = 0; i < blocks.length; i++) {
      this.enqueueMicroJob({ block: blocks[i], materials: mkMaterials(), neighbors });
    }
    // Wait until queue drains
    await new Promise<void>((resolve) => {
      const check = () => {
        if (!this.microWorkerBusy && this.microBatchQueue.length === 0) resolve();
        else setTimeout(check, 10);
      };
      check();
    });
    const tEnd = performance.now();
    const afterFps = this.metrics.fps;
    const buildMs = (this.metrics as any).microMeshBuildMs as number | undefined;
    const uploadMs = (this.metrics as any).microUploadMs as number | undefined;
    // Return snapshot including wall time to enqueue+process
    return { beforeFps, afterFps, buildMs: buildMs ?? (tEnd - tStart), uploadMs };
  }

  private flushMicroBatch() {
    if (!this.microWorker || this.microWorkerBusy || this.microBatchQueue.length === 0) return;
    this.microWorkerBusy = true;
    const jobs = this.microBatchQueue.splice(0, this.microBatchQueue.length);
    const transferables: Array<Transferable> = [];
    const payloadJobs = jobs.map(j => {
      transferables.push(
        j.materials.buffer as ArrayBuffer,
        j.neighbors.nx.buffer as ArrayBuffer,
        j.neighbors.px.buffer as ArrayBuffer,
        j.neighbors.ny.buffer as ArrayBuffer,
        j.neighbors.py.buffer as ArrayBuffer,
        j.neighbors.nz.buffer as ArrayBuffer,
        j.neighbors.pz.buffer as ArrayBuffer,
      );
      return { block: j.block, materials: j.materials, neighbors: j.neighbors };
    });
    this.microWorker.postMessage({ type: "meshBatch", jobs: payloadJobs }, transferables);
  }

  private buildMicroNeighborPlanes(block: [number, number, number]) {
    const mk = () => new Uint16Array(MICRO_RES * MICRO_RES);
    const nx = mk(), px = mk(), ny = mk(), py = mk(), nz = mk(), pz = mk();
    for (let y = 0; y < MICRO_RES; y++) {
      for (let z = 0; z < MICRO_RES; z++) {
        nx[y * MICRO_RES + z] = this.sampleNeighborMaterial(block, -1, y, z) ?? 0 as unknown as number;
        px[y * MICRO_RES + z] = this.sampleNeighborMaterial(block, MICRO_RES, y, z) ?? 0 as unknown as number;
      }
    }
    for (let x = 0; x < MICRO_RES; x++) {
      for (let z = 0; z < MICRO_RES; z++) {
        ny[x * MICRO_RES + z] = this.sampleNeighborMaterial(block, x, -1, z) ?? 0 as unknown as number;
        py[x * MICRO_RES + z] = this.sampleNeighborMaterial(block, x, MICRO_RES, z) ?? 0 as unknown as number;
      }
    }
    for (let x = 0; x < MICRO_RES; x++) {
      for (let y = 0; y < MICRO_RES; y++) {
        nz[x * MICRO_RES + y] = this.sampleNeighborMaterial(block, x, y, -1) ?? 0 as unknown as number;
        pz[x * MICRO_RES + y] = this.sampleNeighborMaterial(block, x, y, MICRO_RES) ?? 0 as unknown as number;
      }
    }
    return { nx, px, ny, py, nz, pz };
  }

  private buildMicroRenderableFromGeometry(block: [number, number, number], positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: number[]) {
    const vertexCount = positions.length / 3;
    const interleaved = new Float32Array(vertexCount * 8);
    for (let i = 0; i < vertexCount; i++) {
      const b = i * 8;
      interleaved[b + 0] = positions[i * 3 + 0];
      interleaved[b + 1] = positions[i * 3 + 1];
      interleaved[b + 2] = positions[i * 3 + 2];
      interleaved[b + 3] = normals[i * 3 + 0];
      interleaved[b + 4] = normals[i * 3 + 1];
      interleaved[b + 5] = normals[i * 3 + 2];
      interleaved[b + 6] = uvs[i * 2 + 0];
      interleaved[b + 7] = uvs[i * 2 + 1];
    }
    const vb = this.device.createBuffer({ size: interleaved.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    new Float32Array(vb.getMappedRange()).set(interleaved);
    vb.unmap();
    const idxArray = indices.some(i => i > 65535) ? new Uint32Array(indices) : new Uint16Array(indices);
    const indexBuffer = this.device.createBuffer({ size: idxArray.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    if (idxArray instanceof Uint32Array) new Uint32Array(indexBuffer.getMappedRange()).set(idxArray); else new Uint16Array(indexBuffer.getMappedRange()).set(idxArray);
    indexBuffer.unmap();
    const uniformBuffer = this.device.createBuffer({ size: 64 * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });
    this.writeObjectUniforms(uniformBuffer, block, [1, 1, 1], 0.0, 0.7, 1.0, [0, 0, 0]);
    const existingIndex = this.microRenderables.findIndex((r) => r.block[0] === block[0] && r.block[1] === block[1] && r.block[2] === block[2]);
    const entry = { block, vertexBuffer: vb, indexBuffer, indexFormat: idxArray instanceof Uint32Array ? "uint32" as const : "uint16" as const, indexCount: idxArray.length, uniformBuffer, bindGroup };
    if (existingIndex >= 0) {
      const old = this.microRenderables[existingIndex];
      old.vertexBuffer.destroy();
      old.indexBuffer.destroy();
      old.uniformBuffer.destroy();
      this.microRenderables[existingIndex] = entry;
    } else {
      this.microRenderables.push(entry);
    }
  }

  dispose() {
    // Stop render loop
    this.stop();

    // Dispose scene entities
    this.scene?.dispose();
    this.scene = null;

    // Destroy coarse renderables
    for (const r of this.coarseRenderables) {
      r.vertexBuffer.destroy();
      r.indexBuffer.destroy();
      r.uniformBuffer.destroy();
    }
    this.coarseRenderables = [];

    // Destroy micro renderables
    for (const r of this.microRenderables) {
      r.vertexBuffer.destroy();
      r.indexBuffer.destroy();
      r.uniformBuffer.destroy();
    }
    this.microRenderables = [];

    // Destroy overlay resources
    if (this.overlayVertexBuffer) this.overlayVertexBuffer.destroy();
    if (this.overlayIndexBuffer) this.overlayIndexBuffer.destroy();
    if (this.overlayMvpBuffer) this.overlayMvpBuffer.destroy();
    if (this.overlayColorBuffer) this.overlayColorBuffer.destroy();

    // Destroy grid resources
    if (this.gridVertexBuffer) this.gridVertexBuffer.destroy();
    if (this.gridMvpBuffer) this.gridMvpBuffer.destroy();
    if (this.gridColorBuffer) this.gridColorBuffer.destroy();

    // Destroy depth texture
    if (this.depthTexture) this.depthTexture.destroy();

    // Optionally release device
    if (this.device && typeof (this.device as any).destroy === "function") {
      try { (this.device as any).destroy(); } catch {}
    }

    // Cleanup resize observers/listeners
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.onWindowResize) {
      window.removeEventListener("resize", this.onWindowResize);
      this.onWindowResize = null;
    }

    // Terminate worker if present
    if (this.microWorker && typeof (this.microWorker as any).terminate === "function") {
      try { (this.microWorker as any).terminate(); } catch {}
    }
    this.microWorker = null;
    this.useMicroWorker = false;
    this.microBatchQueue = [];
    this.microWorkerBusy = false;
  }

  setMicroMeshingEnabled(enabled: boolean) {
    if (enabled) {
      if (!this.microWorker) {
        this.setupMicroWorker(null);
      }
      this.useMicroWorker = !!this.microWorker;
    } else {
      this.useMicroWorker = false;
    }
  }

  isMicroMeshingEnabled(): boolean {
    return this.useMicroWorker && !!this.microWorker;
  }

  // Picking using coarse DDA + optional micro DDA when world data is provided
  pickFromNdc(ndcX: number, ndcY: number): PickResult {
    // Build a ray in world space from camera through NDC
    const invVP = mat4.invert(mat4.create(), mat4.multiply(mat4.create(), this.camera.projectionMatrix, this.camera.viewMatrix));
    if (!invVP) return null;
    const near = this.unproject(ndcX, ndcY, -1, invVP);
    const far = this.unproject(ndcX, ndcY, 1, invVP);
    const dir = [far[0] - near[0], far[1] - near[1], far[2] - near[2]] as [number, number, number];
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const ray: Ray = { origin: [near[0], near[1], near[2]], direction: [dir[0] / len, dir[1] / len, dir[2] / len] };
    if (!this.blockAccessor) {
      return null;
    }
    const hit = ddaCoarse(ray, this.blockAccessor);
    if (!hit) return null;
    const blockCoords = hit.block;
    const block = this.blockAccessor(blockCoords[0], blockCoords[1], blockCoords[2]) as Block;
    if (block && block.kind === "micro" && this.resolveMicro) {
      const mc = this.resolveMicro(block.handle);
      if (mc) {
        const microHit = ddaMicro(ray, blockCoords, (i) => mc.getMaterialAt(i) != null);
        if (microHit) {
          return { type: "micro", block: blockCoords, cell: microHit.cell };
        }
      }
    }
    return { type: "coarse", block: blockCoords };
  }

  private unproject(x: number, y: number, z: number, invVP: mat4): [number, number, number] {
    const v = [x, y, z, 1] as const;
    const out = [
      invVP[0] * v[0] + invVP[4] * v[1] + invVP[8] * v[2] + invVP[12] * v[3],
      invVP[1] * v[0] + invVP[5] * v[1] + invVP[9] * v[2] + invVP[13] * v[3],
      invVP[2] * v[0] + invVP[6] * v[1] + invVP[10] * v[2] + invVP[14] * v[3],
      invVP[3] * v[0] + invVP[7] * v[1] + invVP[11] * v[2] + invVP[15] * v[3],
    ] as unknown as Float32Array;
    const w = out[3] || 1;
    return [out[0] / w, out[1] / w, out[2] / w];
  }

  private drawFrame() {
    if (!this.scene) {
      return;
    }
    // Keep depth attachment in sync with current canvas backbuffer size
    const canvas = this.context.canvas as HTMLCanvasElement;
    const expectedW = canvas.width;
    const expectedH = canvas.height;
    if (this.depthWidth !== expectedW || this.depthHeight !== expectedH) {
      this.resizeDepthTexture(expectedW, expectedH);
    }
    const canvasTexture = this.context.getCurrentTexture();
    const commandEncoder = this.device.createCommandEncoder();
    const tDrawStart = performance.now();
    const renderPass = commandEncoder.beginRenderPass({
      colorAttachments: [
        {
          view: canvasTexture.createView(),
          clearValue: {
            r: this.backgroundColor[0],
            g: this.backgroundColor[1],
            b: this.backgroundColor[2],
            a: this.backgroundColor[3],
          },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      depthStencilAttachment: {
        view: this.depthTexture.createView(),
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });

    renderPass.setPipeline(this.pipeline);
    let drawCalls = 0;

    for (const entity of this.scene.getRenderables()) {
      // If instanced data present, use instanced pipeline
      if ((entity as any).instanceBuffer && (entity as any).instanceCount && (entity as any).instanceCount > 1) {
        const view = this.camera.viewMatrix;
        const proj = this.camera.projectionMatrix;
        const vp = mat4.multiply(mat4.create(), proj, view) as unknown as Float32Array;
        const cam = this.camera.position;
        const sceneData = new Float32Array(20);
        sceneData.set(vp, 0);
        sceneData.set([cam[0], cam[1], cam[2], 1], 16);
        this.device.queue.writeBuffer(this.sceneUniformBuffer, 0, sceneData);
        renderPass.setPipeline(this.instancedPipeline);
        renderPass.setBindGroup(0, this.sceneBindGroup);
        renderPass.setVertexBuffer(0, entity.vertexBuffer);
        renderPass.setVertexBuffer(1, (entity as any).instanceBuffer);
        renderPass.setIndexBuffer(entity.indexBuffer, entity.indexFormat);
        renderPass.drawIndexed(entity.indexCount, (entity as any).instanceCount, 0, 0, 0);
        drawCalls += 1;
      } else {
        renderPass.setVertexBuffer(0, entity.vertexBuffer);
        renderPass.setIndexBuffer(entity.indexBuffer, entity.indexFormat);
        renderPass.setBindGroup(0, entity.bindGroup);
        renderPass.drawIndexed(entity.indexCount, 1, 0, 0, 0);
        drawCalls += 1;
      }
    }

    // Draw coarse renderables
    for (const r of this.coarseRenderables) {
      this.writeObjectUniforms(r.uniformBuffer, [0, 0, 0], [1, 1, 1], 0.0, 0.7, 1.0, [0, 0, 0]);
      renderPass.setPipeline(this.pipeline);
      renderPass.setVertexBuffer(0, r.vertexBuffer);
      renderPass.setIndexBuffer(r.indexBuffer, r.indexFormat);
      renderPass.setBindGroup(0, r.bindGroup);
      renderPass.drawIndexed(r.indexCount, 1, 0, 0, 0);
      drawCalls += 1;
    }

    // Draw micro renderables
    for (const r of this.microRenderables) {
      // Update uniforms per frame (view/projection and camera)
      this.writeObjectUniforms(r.uniformBuffer, r.block, [1, 1, 1], 0.0, 0.7, 1.0, [0, 0, 0]);
      renderPass.setPipeline(this.pipeline);
      renderPass.setVertexBuffer(0, r.vertexBuffer);
      renderPass.setIndexBuffer(r.indexBuffer, r.indexFormat);
      renderPass.setBindGroup(0, r.bindGroup);
      renderPass.drawIndexed(r.indexCount, 1, 0, 0, 0);
      drawCalls += 1;
    }

    // Overlay
    const tMainEnd = performance.now();
    this.lastTimings.drawMainMs = tMainEnd - tDrawStart;
    if (this.overlayBlock) {
      const tOverlayStart = performance.now();
      const view = this.camera.viewMatrix;
      const proj = this.camera.projectionMatrix;
      const vp = mat4.multiply(mat4.create(), proj, view);
      const model = mat4.create();
      const block = this.overlayBlock as [number, number, number];
      mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
      mat4.scale(model, model, [this.overlayScale, this.overlayScale, this.overlayScale]);
      const mvp = mat4.multiply(mat4.create(), vp, model) as unknown as Float32Array;
      this.device.queue.writeBuffer(this.overlayMvpBuffer, 0, new Float32Array(mvp));

      renderPass.setPipeline(this.overlayPipeline);
      renderPass.setVertexBuffer(0, this.overlayVertexBuffer);
      renderPass.setIndexBuffer(this.overlayIndexBuffer, "uint16");
      renderPass.setBindGroup(0, this.overlayBindGroup);
      renderPass.drawIndexed(this.overlayIndexCount, 1, 0, 0, 0);
      drawCalls += 1;
      const tOverlayEnd = performance.now();
      this.lastTimings.overlayMs = tOverlayEnd - tOverlayStart;
    }

    // Micro grid + hovered cell highlight
    if (this.microOverlayBlock && this.gridEnabled) {
      const view = this.camera.viewMatrix;
      const proj = this.camera.projectionMatrix;
      const vp = mat4.multiply(mat4.create(), proj, view);
      const model = mat4.create();
      mat4.translate(model, model, [this.microOverlayBlock[0] + 0.5, this.microOverlayBlock[1] + 0.5, this.microOverlayBlock[2] + 0.5]);
      const mvp = mat4.multiply(mat4.create(), vp, model) as unknown as Float32Array;
      this.device.queue.writeBuffer(this.gridMvpBuffer, 0, new Float32Array(mvp));
      renderPass.setPipeline(this.gridPipeline);
      renderPass.setVertexBuffer(0, this.gridVertexBuffer);
      renderPass.setBindGroup(0, this.gridBindGroup);
      renderPass.draw(this.gridVertexCount, 1, 0, 0);
      drawCalls += 1;

      if (this.microOverlayCell != null && this.gridEnabled) {
        // Draw a small translucent box around hovered cell	reuse overlay pipeline with scaled/offset model
        const cx = this.microOverlayCell % MICRO_RES;
        const cy = Math.floor(this.microOverlayCell / MICRO_RES) % MICRO_RES;
        const cz = Math.floor(this.microOverlayCell / (MICRO_RES * MICRO_RES));
        const modelCell = mat4.create();
        const s = 1 / MICRO_RES;
        mat4.translate(modelCell, modelCell, [this.microOverlayBlock[0] + (cx + 0.5) * s, this.microOverlayBlock[1] + (cy + 0.5) * s, this.microOverlayBlock[2] + (cz + 0.5) * s]);
        mat4.scale(modelCell, modelCell, [s * this.microCellOverlayScale, s * this.microCellOverlayScale, s * this.microCellOverlayScale]);
        const mvpCell = mat4.multiply(mat4.create(), vp, modelCell) as unknown as Float32Array;
        this.device.queue.writeBuffer(this.overlayMvpBuffer, 0, new Float32Array(mvpCell));
        // Use lighter color for cell highlight; slightly higher alpha
        this.device.queue.writeBuffer(this.overlayColorBuffer, 0, new Float32Array(this.microCellOverlayColor));
        renderPass.setPipeline(this.overlayPipeline);
        renderPass.setVertexBuffer(0, this.overlayVertexBuffer);
        renderPass.setIndexBuffer(this.overlayIndexBuffer, "uint16");
        renderPass.setBindGroup(0, this.overlayBindGroup);
        renderPass.drawIndexed(this.overlayIndexCount, 1, 0, 0, 0);
        drawCalls += 1;
        // Restore overlay color
        this.device.queue.writeBuffer(this.overlayColorBuffer, 0, new Float32Array(this.overlayColor));
      }
    }

    renderPass.end();
    this.device.queue.submit([commandEncoder.finish()]);

    const now = performance.now();
    const deltaTime = (now - this.lastFrame);
    this.metricsAccumulator.frames += 1;
    this.metricsAccumulator.time += deltaTime;
    if (this.metricsAccumulator.time >= 1000) {
      this.metrics = {
        fps: (this.metricsAccumulator.frames * 1000) / this.metricsAccumulator.time,
        frameTime: this.metricsAccumulator.time / this.metricsAccumulator.frames,
        drawCalls,
        drawMainMs: this.lastTimings.drawMainMs,
        overlayMs: this.lastTimings.overlayMs,
        microMeshBuildMs: (this.metrics as any).microMeshBuildMs,
        microUploadMs: (this.metrics as any).microUploadMs,
        cullingVisible: this.scene ? (this.scene as any).getCullingStats().visible : undefined,
        cullingCulled: this.scene ? (this.scene as any).getCullingStats().culled : undefined,
      };
      this.metricsAccumulator.frames = 0;
      this.metricsAccumulator.time = 0;
    } else {
      this.metrics = { ...this.metrics, drawCalls };
    }
    this.lastFrame = now;
  }
}

export type PickResult =
  | { type: "coarse"; block: [number, number, number] }
  | { type: "micro"; block: [number, number, number]; cell: number }
  | null;

export type { BlockAccessor };

// Helpers

type Quad = { x0: number; y0: number; x1: number; y1: number; d: number; axis: 0 | 1 | 2; material: number; flip: boolean };

// Convert micro quads into interleaved vertex attributes
// Positions are in block-local space [-0.5, 0.5]
Engine.prototype["microQuadsToGeometry"] = function (this: Engine, quads: Quad[]) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let baseIndex = 0;
  for (const q of quads) {
    const normal = [0, 0, 0] as [number, number, number];
    normal[q.axis] = q.flip ? 1 : -1;

    const plane = q.d / MICRO_RES - 0.5;
    const u0 = q.x0 / MICRO_RES, v0 = q.y0 / MICRO_RES;
    const u1 = q.x1 / MICRO_RES, v1 = q.y1 / MICRO_RES;

    // Four corners in (u,v) space
    const corners: Array<[number, number]> = [
      [u0, v0], [u1, v0], [u1, v1], [u0, v1]
    ];

    const verts: Array<[number, number, number]> = [];
    for (const [u, v] of corners) {
      const p: [number, number, number] = [0, 0, 0];
      if (q.axis === 0) { // X
        p[0] = plane;
        p[1] = u - 0.5; // map u->Y
        p[2] = v - 0.5; // map v->Z
      } else if (q.axis === 1) { // Y
        p[1] = plane;
        p[0] = u - 0.5; // map u->X
        p[2] = v - 0.5; // map v->Z
      } else { // Z
        p[2] = plane;
        p[0] = u - 0.5; // map u->X
        p[1] = v - 0.5; // map v->Y
      }
      verts.push(p);
    }

    // Push vertices
    for (const p of verts) {
      positions.push(p[0], p[1], p[2]);
      normals.push(normal[0], normal[1], normal[2]);
    }
    // UVs: 0..1 across quad
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);

    // Indices with winding based on normal direction
    if (q.flip) {
      indices.push(baseIndex + 0, baseIndex + 1, baseIndex + 2, baseIndex + 0, baseIndex + 2, baseIndex + 3);
    } else {
      indices.push(baseIndex + 0, baseIndex + 2, baseIndex + 1, baseIndex + 0, baseIndex + 3, baseIndex + 2);
    }
    baseIndex += 4;
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices };
};

Engine.prototype["writeObjectUniforms"] = function (
  this: Engine,
  uniformBuffer: GPUBuffer,
  block: [number, number, number],
  baseColor: [number, number, number],
  metallic: number,
  roughness: number,
  ao: number,
  emissive: [number, number, number]
) {
  const model = mat4.create();
  mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
  const view = this.camera.viewMatrix;
  const proj = this.camera.projectionMatrix;
  const viewProjection = mat4.multiply(mat4.create(), proj, view);
  const normal3 = mat3.create();
  mat3.normalFromMat4(normal3, model);
  const normal4 = new Float32Array([
    normal3[0], normal3[1], normal3[2], 0,
    normal3[3], normal3[4], normal3[5], 0,
    normal3[6], normal3[7], normal3[8], 0,
    0, 0, 0, 1,
  ]);
  const cam = this.camera.position;
  const data = new Float32Array(64);
  data.set(model, 0);
  data.set(viewProjection, 16);
  data.set(normal4, 32);
  data.set([cam[0], cam[1], cam[2], 1], 48);
  data.set([baseColor[0], baseColor[1], baseColor[2], 1], 52);
  data.set([metallic, roughness, ao, 0], 56);
  data.set([emissive[0], emissive[1], emissive[2], 0], 60);
  this.device.queue.writeBuffer(uniformBuffer, 0, data);
};

Engine.prototype["sampleNeighborFilled"] = function (this: Engine, block: [number, number, number], x: number, y: number, z: number): boolean {
  return this.sampleNeighborMaterial(block, x, y, z) !== 0;
};

Engine.prototype["sampleNeighborMaterial"] = function (this: Engine, block: [number, number, number], x: number, y: number, z: number): number {
  if (!this.blockAccessor) return 0;
  let bx = block[0], by = block[1], bz = block[2];
  let lx = x, ly = y, lz = z;
  if (x < 0) { bx -= 1; lx = MICRO_RES - 1; }
  else if (x >= MICRO_RES) { bx += 1; lx = 0; }
  if (y < 0) { by -= 1; ly = MICRO_RES - 1; }
  else if (y >= MICRO_RES) { by += 1; ly = 0; }
  if (z < 0) { bz -= 1; lz = MICRO_RES - 1; }
  else if (z >= MICRO_RES) { bz += 1; lz = 0; }

  const neighbor = this.blockAccessor(bx, by, bz) as Block;
  if (!neighbor) return 0;
  if (neighbor.kind === "solid") return neighbor.materialId;
  if (neighbor.kind === "micro" && this.resolveMicro) {
    const mc = this.resolveMicro(neighbor.handle);
    if (mc) {
      return mc.getMaterialAt(microIndex(lx, ly, lz)) ?? 0;
    }
  }
  return 0;
};

Engine.prototype["coarseQuadsToGeometry"] = function (this: Engine, quads: any[]) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let base = 0;
  for (const q of quads) {
    const normal = [0, 0, 0] as [number, number, number];
    normal[q.axis] = q.flip ? 1 : -1;
    const plane = q.d - 0.0; // coarse grid in world space units
    const corners: Array<[number, number]> = [ [q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1] ];
    const verts: Array<[number, number, number]> = [];
    for (const [u, v] of corners) {
      const p: [number, number, number] = [0, 0, 0];
      if (q.axis === 0) { p[0] = plane; p[1] = u; p[2] = v; }
      else if (q.axis === 1) { p[1] = plane; p[0] = u; p[2] = v; }
      else { p[2] = plane; p[0] = u; p[1] = v; }
      verts.push([p[0] - 0.5, p[1] - 0.5, p[2] - 0.5]);
    }
    for (const p of verts) { positions.push(p[0], p[1], p[2]); normals.push(normal[0], normal[1], normal[2]); }
    uvs.push(0,0, 1,0, 1,1, 0,1);
    if (q.flip) indices.push(base+0, base+1, base+2, base+0, base+2, base+3);
    else indices.push(base+0, base+2, base+1, base+0, base+3, base+2);
    base += 4;
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices };
};

Engine.prototype["buildMicroGridVertices"] = function (this: Engine): Float32Array {
  const s = 1 / MICRO_RES;
  const lines: number[] = [];
  // Lines parallel to X at each Y,Z grid line
  for (let y = 0; y <= MICRO_RES; y++) {
    for (let z = 0; z <= MICRO_RES; z++) {
      const yy = y * s - 0.5;
      const zz = z * s - 0.5;
      lines.push(-0.5, yy, zz, 0.5, yy, zz);
    }
  }
  // Lines parallel to Y at each X,Z
  for (let x = 0; x <= MICRO_RES; x++) {
    for (let z = 0; z <= MICRO_RES; z++) {
      const xx = x * s - 0.5;
      const zz = z * s - 0.5;
      lines.push(xx, -0.5, zz, xx, 0.5, zz);
    }
  }
  // Lines parallel to Z at each X,Y
  for (let x = 0; x <= MICRO_RES; x++) {
    for (let y = 0; y <= MICRO_RES; y++) {
      const xx = x * s - 0.5;
      const yy = y * s - 0.5;
      lines.push(xx, yy, -0.5, xx, yy, 0.5);
    }
  }
  return new Float32Array(lines);
};
