import type { EngineHooks, EngineMetrics, SceneDescriptor, SceneEntityDescriptor, Vec3 } from "@ugc/types";
import { MICRO_RES } from "@ugc/types";
import { mat3, mat4 } from "gl-matrix";
import { ddaCoarse, ddaMicro, greedyMeshMicro, greedyMeshCoarse, microIndex, type Ray, type BlockAccessor, type Block } from "@ugc/voxels";
import { PerspectiveCamera } from "./camera";
import { Scene, type RenderEntity } from "./scene";
import shaderSource from "./shaders/basic.wgsl?raw";
import type { EngineContext } from "./context";
import { configureCanvasContext } from "./core/gpu-context";
import { recreateDepthTexture } from "./core/depth-texture";
import { createBasicPipeline } from "./pipelines/basic-pipeline";
import { createOverlayPipeline, createGridPipeline } from "./pipelines/overlay-pipeline";
import { createInstancedPipeline } from "./pipelines/instanced-pipeline";
import { loadInstancedShaderSource, loadOverlayShaderSource } from "./pipelines/shaders";
import { defaultStyleConfig, writeStyleBuffer as writeStyleConfigBuffer } from "./scene/style-config";
import { writeSceneUniforms, computeVpMatrix } from "./scene/scene-uniforms";
import { TerrainRenderer } from "./renderers/terrain-renderer";
import { MicroWorkerManager, type MicroNeighborPlanes } from "./meshing/worker-manager";
import { sampleNeighborFilled as sampleFilledExt, sampleNeighborMaterial as sampleMaterialExt } from "./blocks/neighbor-sampling";
import { ObjectUniformAllocator } from "./core/object-uniform-allocator";
import { Physics, type RigidBodyOptions, type PhysicsColliderOptions } from "./physics";
import { computeFollowCamera, type FollowParams } from "./follow";
import { createCubeGeometry, createPlaneGeometry, createSphereGeometry, createCylinderGeometry, createConeGeometry, createTorusGeometry, createGeometryFromAsset, transformGeometry, type MeshGeometry } from "./geometry";
import { attachKoraBranding } from "./branding";

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  hooks?: EngineHooks;
  backgroundColor?: [number, number, number, number];
  microMeshingWorker?: Worker | null;
  sampleCount?: number; // MSAA sample count (1 disables MSAA)
}

export class Engine {
  public device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private sampleCount: number = 4;
  private pipeline!: GPURenderPipeline;
  private overlayPipeline!: GPURenderPipeline;
  private depthTexture!: GPUTexture;
  private msaaColorTexture: GPUTexture | null = null;
  private overlayVertexBuffer!: GPUBuffer;
  private overlayIndexBuffer!: GPUBuffer;
  private overlayIndexCount = 0;
  private overlayMvpBuffer!: GPUBuffer;
  private overlayColorBuffer!: GPUBuffer;
  private overlayBindGroup!: GPUBindGroup;
  private overlayBlock: [number, number, number] | null = null;
  private overlayAabb: { min: [number, number, number]; max: [number, number, number] } | null = null;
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
    uniformOffset?: number;
    uniformBuffer?: GPUBuffer;
  }> = [];
  private coarseRenderables: Array<{
    vertexBuffer: GPUBuffer;
    indexBuffer: GPUBuffer;
    indexFormat: GPUIndexFormat;
    indexCount: number;
    uniformOffset?: number;
    uniformBuffer?: GPUBuffer;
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
  private boundsVertexBuffer: GPUBuffer | null = null;
  private boundsVertexCount = 0;
  private showChunkBounds = false;
  private chunkBoundsSize = 32;
  private scene: Scene | null = null;
  public camera = new PerspectiveCamera();
  // Stylized shading style uniforms (group(1))
  private styleBuffer!: GPUBuffer;
  private styleBindGroup!: GPUBindGroup;
  private styleConfig = defaultStyleConfig;
  private terrainMetallic = 0.0;
  private terrainRoughness = 0.7;
  private instancedPipeline!: GPURenderPipeline;
  private sceneUniformBuffer!: GPUBuffer;
  private sceneBindGroupInstanced!: GPUBindGroup;
  private baseSceneBindGroup!: GPUBindGroup;
  private debugBuffer!: GPUBuffer;
  private debugBindGroup!: GPUBindGroup;
  private objectUniformAllocator!: ObjectUniformAllocator;
  private objectBindGroup!: GPUBindGroup;
  private terrainBuffer!: GPUBuffer;
  private terrainBindGroup!: GPUBindGroup;
  private terrainSampler!: GPUSampler;
  private terrainTextureView!: GPUTextureView | null;
  // Reusable scratch buffers to reduce allocations
  public objectUniformScratch: Float32Array = new Float32Array(44);
  public sceneUniformScratch: Float32Array = new Float32Array(20);
  public overlayColorScratch: Float32Array = new Float32Array(4);
  public gridColorScratch: Float32Array = new Float32Array(4);
  public normalScratch3 = mat3.create();
  public modelScratch = mat4.create();
  public modelScratch2 = mat4.create();
  public mvpScratch = mat4.create();
  public vpScratch = mat4.create();
  private depthWidth = 0;
  private depthHeight = 0;
  private colorWidth = 0;
  private colorHeight = 0;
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
  private microManager: MicroWorkerManager | null = null;
  private useMicroWorker = false;
  private resizeRaf: number | null = null;
  private brandingCleanup: (() => void) | null = null;
  // Physics
  private physics: Physics | null = null;
  private physicsEnabled = false;
  private collisionHandler: ((a: string, b: string) => void) | null = null;
  private voxelPhysicsConfig: { chunkSize: number; buildCoarse: boolean; buildMicro: boolean } = { chunkSize: 32, buildCoarse: true, buildMicro: true };
  private blockMaterialPresets: Record<number, { friction?: number; restitution?: number }> = {};
  private chunkColliderHashes: Map<string, Map<number, string>> = new Map();
  private heightfieldCache: Map<string, { rows: number; cols: number; scale: { x: number; y: number; z: number }; hash: string }> = new Map();
  // Camera follow state
  private followTargetId: string | null = null;
  private followParams: FollowParams = { offset: [0, 2, -6], smooth: 12 };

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
    emissive: [number, number, number],
    useVertexAo?: number
  ) => void;
  private writeObjectUniformsAt!: (
    uniformBuffer: GPUBuffer,
    offsetBytes: number,
    block: [number, number, number],
    baseColor: [number, number, number],
    metallic: number,
    roughness: number,
    ao: number,
    emissive: [number, number, number],
    useVertexAo?: number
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
    try { if (typeof console !== "undefined") console.log("Kora Engine: initializing WebGPU…"); } catch {}
    await instance.initialize(options);
    try { if (typeof console !== "undefined") console.log("Kora Engine: ready"); } catch {}
    return instance;
  }

  private async initialize(options: EngineOptions) {
    this.hooks = options.hooks;
    if (options.backgroundColor) {
      this.backgroundColor = options.backgroundColor;
    }
    if (options.sampleCount != null && options.sampleCount > 0) {
      this.sampleCount = Math.max(1, Math.floor(options.sampleCount));
    }

    if (!navigator.gpu) {
      throw new Error("WebGPU not supported in this browser");
    }

    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error("Unable to acquire GPU adapter");
    }

    this.device = await adapter.requestDevice();
    // Handle device lost
    this.device.lost.then((info) => {
      try { this.stop(); } catch {}
      (this.hooks as any)?.onDeviceLost?.(info);
    });
    const context = options.canvas.getContext("webgpu");
    if (!context) {
      throw new Error("Unable to create WebGPU context");
    }
    this.context = context;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    {
      const size = configureCanvasContext(this.context, this.device, this.format);
      this.recreateMsaaTargets(size.width, size.height);
    }

    const basicModule = this.device.createShaderModule({ code: shaderSource });
    this.pipeline = createBasicPipeline(this.device, this.format, basicModule, this.sampleCount);

    // Style uniform buffer and bind group for stylized shading
    {
      this.styleBuffer = this.device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      // Style group layout is group(2) on both pipelines; bind groups created after instanced pipeline init
      writeStyleConfigBuffer(this.device.queue, this.styleBuffer, this.styleConfig);
    }

    const overlaySrc = await loadOverlayShaderSource();
    const overlayModule = this.device.createShaderModule({ code: overlaySrc });
    this.overlayPipeline = createOverlayPipeline(this.device, this.format, overlayModule, this.sampleCount);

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
        layout: this.overlayPipeline.getBindGroupLayout(1),
        entries: [
          { binding: 0, resource: { buffer: this.overlayMvpBuffer } },
          { binding: 1, resource: { buffer: this.overlayColorBuffer } },
        ],
      });
      this.device.queue.writeBuffer(this.overlayColorBuffer, 0, new Float32Array(this.overlayColor));
    }

    // Micro grid (lines) pipeline and resources
    {
      this.gridPipeline = createGridPipeline(this.device, this.format, overlayModule, this.sampleCount);
      const gridVertices = this.buildMicroGridVertices();
      this.gridVertexBuffer = this.device.createBuffer({ size: gridVertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
      new Float32Array(this.gridVertexBuffer.getMappedRange()).set(gridVertices);
      this.gridVertexBuffer.unmap();
      this.gridVertexCount = gridVertices.length / 3;
      this.gridMvpBuffer = this.device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.gridColorBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.gridBindGroup = this.device.createBindGroup({ layout: this.gridPipeline.getBindGroupLayout(1), entries: [ { binding: 0, resource: { buffer: this.gridMvpBuffer } }, { binding: 1, resource: { buffer: this.gridColorBuffer } } ] });
      // Brighter grid with higher alpha to be easily visible
      this.device.queue.writeBuffer(this.gridColorBuffer, 0, new Float32Array(this.gridColor));
    }

    // Scene uniforms (shared buffer) and instanced/base pipelines
    {
      const instancedSrc = await loadInstancedShaderSource();
      const instancedModule = this.device.createShaderModule({ code: instancedSrc });
      this.sceneUniformBuffer = this.device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      // Object UBO allocator: 44 floats (176 bytes) aligned to 256B stride
      this.objectUniformAllocator = new ObjectUniformAllocator(this.device, 4096, 256);
      this.instancedPipeline = createInstancedPipeline(this.device, this.format, instancedModule, this.sampleCount);
      // Create scene bind groups and style groups for both pipelines
      this.sceneBindGroupInstanced = this.device.createBindGroup({ layout: this.instancedPipeline.getBindGroupLayout(0), entries: [ { binding: 0, resource: { buffer: this.sceneUniformBuffer } } ] });
      this.baseSceneBindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [ { binding: 0, resource: { buffer: this.sceneUniformBuffer } } ] });
      // group(1): object uniforms with dynamicOffset
      this.objectBindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(1), entries: [ { binding: 0, resource: { buffer: this.objectUniformAllocator.getBuffer() } } ] });
      this.styleBindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(2), entries: [ { binding: 0, resource: { buffer: this.styleBuffer } } ] });
      // Debug group(3)
      this.debugBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.debugBindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(3), entries: [ { binding: 0, resource: { buffer: this.debugBuffer } } ] });
      // default: debug off
      this.device.queue.writeBuffer(this.debugBuffer, 0, new Float32Array([0, 1, 0, 0]));
      // Terrain group(4)
      this.terrainBuffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.terrainSampler = this.device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" });
      const tex = this.device.createTexture({ size: { width: 1, height: 1 }, format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      this.device.queue.writeTexture({ texture: tex }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, { width: 1, height: 1 });
      this.terrainTextureView = tex.createView();
      this.terrainBindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(4), entries: [ { binding: 0, resource: { buffer: this.terrainBuffer } }, { binding: 1, resource: this.terrainSampler }, { binding: 2, resource: this.terrainTextureView! } ] });
      this.device.queue.writeBuffer(this.terrainBuffer, 0, new Float32Array([1, 0, 0, 0]));
    }

    // Ensure attachments match the configured canvas size (in device pixels)
    const c = this.context.canvas as HTMLCanvasElement;
    this.recreateMsaaTargets(c.width, c.height);

    this.camera.aspect = options.canvas.clientWidth / options.canvas.clientHeight;

    // Use ResizeObserver for canvas size changes and window resize as a fallback
    if (typeof ResizeObserver !== "undefined") {
      // Throttle resize callbacks to animation frame
      this.resizeObserver = new ResizeObserver(() => this.scheduleResize());
      this.resizeObserver.observe(options.canvas);
    }
    this.onWindowResize = () => this.handleResize();
    window.addEventListener("resize", this.onWindowResize);

    this.hooks?.onInitialized?.({ device: this.device, format: this.format });

    // Setup micro-meshing worker (optional)
    this.setupMicroWorker(options.microMeshingWorker ?? null);

    // Attach small branding overlay (no-op in non-DOM envs)
    try { this.brandingCleanup = attachKoraBranding(options.canvas); } catch {}
  }

  private scheduleResize() {
    if (this.resizeRaf != null) return;
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = null;
      this.handleResize();
    });
  }

  

  private handleResize() {
    const canvas = this.context.canvas as HTMLCanvasElement;
    if (!canvas.isConnected) {
      return;
    }
    canvas.width = canvas.clientWidth * window.devicePixelRatio;
    canvas.height = canvas.clientHeight * window.devicePixelRatio;
    this.recreateMsaaTargets(canvas.width, canvas.height);
    this.camera.aspect = canvas.width / canvas.height;
    this.hooks?.onResize?.({ width: canvas.width, height: canvas.height });
  }

  async loadScene(descriptor: SceneDescriptor) {
    const context: EngineContext = {
      device: this.device,
      // Object uniforms are at group(1) in the base pipeline
      bindGroupLayout: this.pipeline.getBindGroupLayout(1),
    };
    this.scene?.dispose();
    this.scene = new Scene(context, this.camera, this.hooks);
    this.scene.setPlaybackActive(this.playbackActive);
    await this.scene.load(descriptor);

    // Auto-enable physics and create bodies/colliders from scene descriptor
    if ((descriptor as any).physics && !this.isPhysicsEnabled()) {
      await this.enablePhysics({ gravity: (descriptor as any).physics?.gravity });
    }
    if (this.isPhysicsEnabled()) {
      for (const ent of descriptor.entities) {
        const phys: any = (ent as any).physics;
        if (!phys) continue;
        try {
          if (phys.collider?.kind === "mesh" && phys.body === "fixed") {
            const geom = await this.computeEntityWorldGeometry(ent, descriptor.assetBaseUrl);
            this.addStaticMeshCollider(ent.id, { vertices: geom.vertices, indices: geom.indices }, { friction: phys.collider?.friction, restitution: phys.collider?.restitution });
          } else {
            const body: RigidBodyOptions = {
              type: phys.body,
              position: ent.transform.position,
              rotationEuler: ent.transform.rotation,
            } as any;
            const sceneMat = (descriptor as any)?.physics?.materials ?? undefined;
            const defaultMatName = (descriptor as any)?.physics?.defaultMaterial as string | undefined;
            const resolveFriction = () => (typeof phys.material === "string" ? sceneMat?.[phys.material]?.friction : phys.material?.friction) ?? (defaultMatName ? sceneMat?.[defaultMatName]?.friction : undefined) ?? phys.collider?.friction;
            const resolveRestitution = () => (typeof phys.material === "string" ? sceneMat?.[phys.material]?.restitution : phys.material?.restitution) ?? (defaultMatName ? sceneMat?.[defaultMatName]?.restitution : undefined) ?? phys.collider?.restitution;
            const collider: any = (() => {
              const c = phys.collider;
              if (!c) return undefined;
              if (c.kind === "box") {
                const sx = ent.transform.scale[0] * (c.halfExtents?.[0] != null ? c.halfExtents[0] : 0.5);
                const sy = ent.transform.scale[1] * (c.halfExtents?.[1] != null ? c.halfExtents[1] : 0.5);
                const sz = ent.transform.scale[2] * (c.halfExtents?.[2] != null ? c.halfExtents[2] : 0.5);
                return { shape: { kind: "box", halfExtents: [sx, sy, sz] }, restitution: resolveRestitution(), friction: resolveFriction(), density: c.density, groups: phys.groups };
              } else if (c.kind === "ball") {
                const r = (c.radius != null ? c.radius : 0.5) * Math.max(ent.transform.scale[0], ent.transform.scale[1], ent.transform.scale[2]);
                return { shape: { kind: "ball", radius: r }, restitution: resolveRestitution(), friction: resolveFriction(), density: c.density, groups: phys.groups };
              }
              return undefined;
            })();
            this.addRigidBody(ent.id, body, collider);
          }
        } catch (e) {
          console.warn("Auto-physics failed for entity", ent.id, e);
        }
      }
    }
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
        // Step physics first so scene can consume updated transforms
        if (this.physicsEnabled && this.physics) {
          this.physics.step(fixedDt);
          if (this.scene) {
            this.physics.syncSceneEntities({
              setEntityTransform: (id: string, t: { position?: Vec3; rotation?: Vec3; scale?: Vec3 }) => {
                this.scene!.setEntityTransform(id, t as any);
              },
            } as any);
          }
        }
        // Apply camera follow after physics sync (so it targets updated transforms)
        if (this.followTargetId && this.scene) {
          const e = (this.scene as any).getEntityById(this.followTargetId) as RenderEntity | undefined;
          if (e) {
            const tp = e.descriptor.transform.position as unknown as [number, number, number];
            const curPos = this.camera.position as unknown as [number, number, number];
            const curTarget = this.camera.target as unknown as [number, number, number];
            const next = computeFollowCamera(curPos, curTarget, tp, this.followParams, fixedDt);
            this.camera.position = new Float32Array(next.nextPos) as unknown as any;
            this.camera.target = new Float32Array(next.nextTarget) as unknown as any;
          }
        }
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

  // --- Physics API ---
  async enablePhysics(options?: { gravity?: Vec3 }) {
    if (this.physicsEnabled) return;
    this.physics = await Physics.create({ gravity: options?.gravity });
    this.physicsEnabled = true;
    if (this.hooks?.onCollision || (this.hooks as any)?.onCollisionStart || (this.hooks as any)?.onCollisionEnd) {
      const onAny = this.hooks?.onCollision ? (a: string, b: string) => this.hooks?.onCollision?.({ a, b }) : undefined;
      const onStart = (this.hooks as any)?.onCollisionStart ? (a: string, b: string) => (this.hooks as any).onCollisionStart({ a, b }) : undefined;
      const onEnd = (this.hooks as any)?.onCollisionEnd ? (a: string, b: string) => (this.hooks as any).onCollisionEnd({ a, b }) : undefined;
      this.physics.enableCollisionEvents(onAny ?? (() => {}), onStart, onEnd);
    }
  }

  disablePhysics() {
    if (!this.physicsEnabled) return;
    try { this.physics?.dispose(); } catch {}
    this.physics = null;
    this.physicsEnabled = false;
  }

  isPhysicsEnabled(): boolean {
    return this.physicsEnabled;
  }

  addRigidBody(entityId: string, body?: RigidBodyOptions, collider?: PhysicsColliderOptions) {
    if (!this.physicsEnabled || !this.physics) {
      throw new Error("Physics is not enabled. Call enablePhysics() first.");
    }
    this.physics.addRigidBody(entityId, body, collider);
  }

  /** Set linear velocity for a rigid body by entity id. */
  setBodyLinearVelocity(entityId: string, velocity: Vec3) {
    if (!this.physicsEnabled || !this.physics) return;
    (this.physics as any).setLinearVelocity(entityId, velocity);
  }
  /** Get linear velocity for a rigid body by entity id (if available). */
  getBodyLinearVelocity(entityId: string): Vec3 | null {
    if (!this.physicsEnabled || !this.physics) return null;
    const fn = (this.physics as any).getLinearVelocity as ((id: string) => Vec3 | null) | undefined;
    return fn ? fn(entityId) : null;
  }

  // --- Voxel physics config ---
  setVoxelPhysicsConfig(config: Partial<{ chunkSize: number; buildCoarse: boolean; buildMicro: boolean }>) {
    this.voxelPhysicsConfig = { ...this.voxelPhysicsConfig, ...config };
  }

  setBlockMaterialPresets(presets: Record<number, { friction?: number; restitution?: number }>) {
    this.blockMaterialPresets = { ...presets };
  }

  // Build/refresh terrain heightfield collider from a grid of heights (y-up). Origin at (ox,0,oz)
  upsertTerrainHeightfield(id: string, heights: Float32Array, rows: number, cols: number, cellSize = 1, origin: [number, number]) {
    if (!this.physicsEnabled || !this.physics) return;
    // Hash for diff updates
    const hash = this.hashGeometry(heights, new Uint16Array([rows, cols]));
    const prev = this.heightfieldCache.get(id);
    if (prev && prev.hash === hash) return;
    const scale = { x: cellSize, y: 1, z: cellSize };
    this.physics.upsertHeightfieldCollider(`hf:${id}`, `hf-body:${id}`, rows, cols, heights, scale, { bodyPosition: [origin[0], 0, origin[1]] });
    this.heightfieldCache.set(id, { rows, cols, scale, hash });
  }

  // Convenience: build heightfield from a generated heightmap (size==rows==cols), using defaultHeightFn-compatible options
  upsertTerrainHeightfieldFromGenerator(id: string, rows: number, cols: number, cellSize: number, origin: [number, number], heightFn: (x: number, z: number) => number) {
    const heights = new Float32Array(rows * cols);
    for (let z = 0; z < cols; z++) {
      for (let x = 0; x < rows; x++) {
        heights[x + z * rows] = heightFn(origin[0] + x, origin[1] + z);
      }
    }
    this.upsertTerrainHeightfield(id, heights, rows, cols, cellSize, origin);
  }

  private rebuildCoarsePhysicsAroundBlock(block: [number, number, number]) {
    if (!this.physics || !this.blockAccessor || !this.voxelPhysicsConfig.buildCoarse) return;
    const cs = Math.max(1, Math.floor(this.voxelPhysicsConfig.chunkSize));
    const ox = Math.floor(block[0] / cs) * cs;
    const oy = Math.floor(block[1] / cs) * cs;
    const oz = Math.floor(block[2] / cs) * cs;
    // Sample blocks via accessor
    const blocks: any[] = new Array(cs * cs * cs);
    for (let z = 0; z < cs; z++) {
      for (let y = 0; y < cs; y++) {
        for (let x = 0; x < cs; x++) {
          const b = this.blockAccessor(ox + x, oy + y, oz + z) as Block | undefined;
          const idx = x + y * cs + z * cs * cs;
          blocks[idx] = (b && b.kind === "solid") ? { kind: "solid", materialId: (b as any).materialId } : { kind: "air" };
        }
      }
    }
    const quads = greedyMeshCoarse({ size: cs, blocks });
    // Podziel quady według materialId aby nadać różne materiały colliderom
    const byMaterial = new Map<number, any[]>();
    for (const q of quads as any[]) {
      const m = q.material ?? 0;
      const arr = byMaterial.get(m) ?? [];
      arr.push(q);
      byMaterial.set(m, arr);
    }
    const baseId = `chunk:${ox},${oy},${oz}`;
    const prev = this.chunkColliderHashes.get(baseId) ?? new Map<number, string>();
    const next = new Map<number, string>();
    // Utwórz/aktualizuj per-materiał collider tylko jeśli hash geometrii się zmienił
    for (const [mat, qs] of byMaterial.entries()) {
      const { positions, indices } = this.coarseQuadsToGeometry(qs);
      const vertexCount = positions.length / 3;
      const tris = new Float32Array(vertexCount * 3);
      for (let i = 0; i < vertexCount; i++) {
        tris[i * 3 + 0] = positions[i * 3 + 0] + ox;
        tris[i * 3 + 1] = positions[i * 3 + 1] + oy;
        tris[i * 3 + 2] = positions[i * 3 + 2] + oz;
      }
      const hash = this.hashGeometry(tris, indices as any);
      const colliderId = `${baseId}#m:${mat}`;
      next.set(mat, hash);
      if (prev.get(mat) === hash) {
        continue; // bez zmian
      }
      const preset = this.blockMaterialPresets[mat] ?? {};
      this.physics.upsertTrimeshCollider(colliderId, baseId, tris, indices as any, { friction: preset.friction, restitution: preset.restitution });
    }
    // Usuń collidery materiałów, których już nie ma
    for (const mat of prev.keys()) {
      if (!next.has(mat)) {
        const colliderId = `${baseId}#m:${mat}`;
        this.physics.removeCollider(colliderId);
      }
    }
    if (next.size > 0) this.chunkColliderHashes.set(baseId, next); else { this.chunkColliderHashes.delete(baseId); try { this.physics.removeRigidBody(baseId); } catch {} }
  }

  private hashGeometry(positions: Float32Array, indices: Uint16Array | Uint32Array | number[]): string {
    // FNV-1a 32-bit
    let h = 0x811c9dc5 | 0;
    const mix = (x: number) => { h ^= x; h = Math.imul(h, 0x01000193); h |= 0; };
    // Hash position floats as their bit patterns
    const view = new Uint32Array(positions.buffer, positions.byteOffset, positions.length);
    for (let i = 0; i < view.length; i++) mix(view[i] | 0);
    // Hash indices
    if (indices instanceof Uint16Array || indices instanceof Uint32Array) {
      for (let i = 0; i < indices.length; i++) mix((indices[i] as number) | 0);
    } else {
      const arr = indices as number[];
      for (let i = 0; i < arr.length; i++) mix(arr[i] | 0);
    }
    // Finalize
    h >>>= 0;
    return `h${h.toString(16)}`;
  }

  // Build a static collider from a mesh geometry (world-space)
  addStaticMeshCollider(entityId: string, geometry: { vertices: Float32Array; indices: Uint16Array | Uint32Array }, params?: { restitution?: number; friction?: number }) {
    if (!this.physicsEnabled || !this.physics) throw new Error("Physics not enabled");
    // vertices in engine are interleaved; accept either interleaved or pure triangle positions here
    const v = geometry.vertices;
    const floatsPerVertex = 8;
    const positions = v.length % 3 === 0 ? v : (() => {
      const out = new Float32Array((v.length / floatsPerVertex) * 3);
      for (let i = 0, j = 0; i < v.length; i += floatsPerVertex, j += 3) {
        out[j + 0] = v[i + 0];
        out[j + 1] = v[i + 1];
        out[j + 2] = v[i + 2];
      }
      return out;
    })();
    this.physics.addStaticTrimeshCollider(entityId, positions, geometry.indices, params);
  }

  removeRigidBody(entityId: string) {
    if (!this.physicsEnabled || !this.physics) return;
    this.physics.removeRigidBody(entityId);
  }

  setKinematicTarget(entityId: string, position?: Vec3, rotationEuler?: Vec3) {
    if (!this.physicsEnabled || !this.physics) return;
    this.physics.setKinematicTarget(entityId, position, rotationEuler);
  }

  // Build static collider from coarse voxel chunk using greedy meshing
  addStaticVoxelColliderFromChunk(entityId: string, chunk: { size: number; blocks: any[] }, params?: { restitution?: number; friction?: number }) {
    if (!this.physicsEnabled || !this.physics) throw new Error("Physics not enabled");
    const quads = greedyMeshCoarse({ size: chunk.size, blocks: chunk.blocks.map((b: any) => (b.kind === "micro" ? (b.uniformMaterialId != null ? { kind: "micro", uniformMaterialId: b.uniformMaterialId } : { kind: "air" }) : b)) });
    const { positions, indices } = this.coarseQuadsToGeometry(quads);
    // Extract positions (interleaved stride 8 -> xyz every 8 floats)
    const vertexCount = positions.length / 3;
    const tris = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      tris[i * 3 + 0] = positions[i * 3 + 0];
      tris[i * 3 + 1] = positions[i * 3 + 1];
      tris[i * 3 + 2] = positions[i * 3 + 2];
    }
    this.physics.addStaticTrimeshCollider(entityId, tris, (indices as any), params);
  }

  // Compute world-space geometry for an entity descriptor
  private async computeEntityWorldGeometry(ent: any, assetBaseUrl?: string): Promise<MeshGeometry> {
    const geom = await (async () => {
      if (ent.mesh?.uri) {
        const url = this.resolveAssetUrl(assetBaseUrl, ent.mesh.uri);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to fetch mesh ${url}`);
        const data = await res.json();
        return createGeometryFromAsset(data);
      }
      switch (ent.primitive) {
        case "plane": return createPlaneGeometry();
        case "sphere": return createSphereGeometry();
        case "cylinder": return createCylinderGeometry();
        case "cone": return createConeGeometry();
        case "torus": return createTorusGeometry();
        case "cube":
        default: return createCubeGeometry();
      }
    })();
    // Apply entity transform to positions/normals
    const model = mat4.create();
    mat4.translate(model, model, ent.transform.position);
    mat4.rotateX(model, model, ent.transform.rotation[0]);
    mat4.rotateY(model, model, ent.transform.rotation[1]);
    mat4.rotateZ(model, model, ent.transform.rotation[2]);
    mat4.scale(model, model, ent.transform.scale);
    return transformGeometry(geom, model);
  }

  private resolveAssetUrl(assetBaseUrl: string | undefined, uri: string): string {
    if (/^(https?:)?\/\//i.test(uri) || uri.startsWith("/")) return uri;
    if (!assetBaseUrl) return uri;
    const trimmedBase = assetBaseUrl.replace(/\/+$/g, "");
    const trimmedUri = uri.replace(/^\/+/, "");
    return `${trimmedBase}/${trimmedUri}`;
  }

  setPlaybackActive(active: boolean) {
    this.playbackActive = active;
    this.scene?.setPlaybackActive(active);
  }

  // New: overlay selection API
  setSelectedBlock(block: [number, number, number] | null) {
    this.overlayBlock = block;
  }

  setOverlayAabb(aabb: { min: [number, number, number]; max: [number, number, number] } | null) {
    this.overlayAabb = aabb;
  }

  setOverlayColor(color: [number, number, number, number]) {
    this.overlayColor = color;
    if (this.overlayColorBuffer) {
      this.overlayColorScratch[0] = color[0];
      this.overlayColorScratch[1] = color[1];
      this.overlayColorScratch[2] = color[2];
      this.overlayColorScratch[3] = color[3];
      this.device.queue.writeBuffer(this.overlayColorBuffer, 0, this.overlayColorScratch.buffer, 0, this.overlayColorScratch.byteLength);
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
      this.gridColorScratch[0] = color[0];
      this.gridColorScratch[1] = color[1];
      this.gridColorScratch[2] = color[2];
      this.gridColorScratch[3] = color[3];
      this.device.queue.writeBuffer(this.gridColorBuffer, 0, this.gridColorScratch.buffer, 0, this.gridColorScratch.byteLength);
    }
  }

  setMicroCellOverlayColor(color: [number, number, number, number]) {
    this.microCellOverlayColor = color;
  }

  setMicroCellOverlayThickness(scale: number) {
    const s = Math.max(1.0, Math.min(scale, 1.2));
    this.microCellOverlayScale = s;
  }

  // Debug controls: 0 none, 1 AO, 2 normals
  setDebugMode(mode: 0 | 1 | 2) {
    if (!this.debugBuffer) return;
    const current = new Float32Array(4);
    current[0] = mode;
    current[1] = 1;
    this.device.queue.writeBuffer(this.debugBuffer, 0, current.buffer, 0, current.byteLength);
  }

  setTerrainMaterialParams(metallic: number, roughness: number) {
    this.terrainMetallic = Math.max(0, Math.min(1, metallic));
    this.terrainRoughness = Math.max(0.04, Math.min(1, roughness));
  }

  setShowChunkBounds(show: boolean, size = 32) {
    this.showChunkBounds = show;
    this.chunkBoundsSize = size;
    if (show && !this.boundsVertexBuffer) {
      const s = this.chunkBoundsSize;
      const lines = new Float32Array([
        // bottom square
        0,0,0,  s,0,0,
        s,0,0,  s,0,s,
        s,0,s,  0,0,s,
        0,0,s,  0,0,0,
        // top square
        0,s,0,  s,s,0,
        s,s,0,  s,s,s,
        s,s,s,  0,s,s,
        0,s,s,  0,s,0,
        // verticals
        0,0,0,  0,s,0,
        s,0,0,  s,s,0,
        s,0,s,  s,s,s,
        0,0,s,  0,s,s,
      ]);
      this.boundsVertexBuffer = this.device.createBuffer({ size: lines.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
      new Float32Array(this.boundsVertexBuffer.getMappedRange()).set(lines);
      this.boundsVertexBuffer.unmap();
      this.boundsVertexCount = lines.length / 3;
    }
  }

  setBlockAccessor(accessor: BlockAccessor | null) {
    this.blockAccessor = accessor;
  }

  setMicroResolver(resolver: ((handle: number) => { getMaterialAt: (idx: number) => number | null } | undefined) | null) {
    this.resolveMicro = resolver;
  }

  // --- Block Editing API ---
  // These callbacks allow the host app to mutate world data and then inform the engine to update GPU meshes
  private editCallbacks: {
    setSolid?: (x: number, y: number, z: number, materialId: number) => void;
    setAir?: (x: number, y: number, z: number) => void;
    ensureMicro?: (x: number, y: number, z: number) => number | null;
    setMicroCell?: (x: number, y: number, z: number, mx: number, my: number, mz: number, materialId: number) => void;
    clearMicroCell?: (x: number, y: number, z: number, mx: number, my: number, mz: number) => void;
    collapseMicroIfUniform?: (x: number, y: number, z: number) => void;
  } = {};

  setEditingCallbacks(callbacks: Partial<typeof this.editCallbacks>) {
    this.editCallbacks = { ...this.editCallbacks, ...callbacks };
  }

  // Place a coarse block adjacent to a hit face
  placeBlockAdjacent(hit: { block: [number, number, number]; face: "px" | "nx" | "py" | "ny" | "pz" | "nz" }, materialId: number) {
    const [x, y, z] = hit.block;
    const d = ((): [number, number, number] => {
      switch (hit.face) {
        case "px": return [1, 0, 0];
        case "nx": return [-1, 0, 0];
        case "py": return [0, 1, 0];
        case "ny": return [0, -1, 0];
        case "pz": return [0, 0, 1];
        case "nz": return [0, 0, -1];
      }
    })();
    const tx = x + d[0], ty = y + d[1], tz = z + d[2];
    this.editCallbacks.setSolid?.(tx, ty, tz, materialId);
    // Rebuild meshing around both cells
    this.requestVoxelRebuildAround([x, y, z]);
    this.requestVoxelRebuildAround([tx, ty, tz]);
  }

  // Remove a coarse block at hit
  removeBlockAt(block: [number, number, number]) {
    this.editCallbacks.setAir?.(block[0], block[1], block[2]);
    this.requestVoxelRebuildAround(block);
    // Physics: rebuild chunk collider
    if (this.physicsEnabled && this.physics) {
      this.rebuildCoarsePhysicsAroundBlock(block);
    }
  }

  // Paint a single micro cell (ensuring micro exists)
  paintMicroCell(block: [number, number, number], cell: number, materialId: number) {
    const mx = cell % MICRO_RES;
    const my = Math.floor(cell / MICRO_RES) % MICRO_RES;
    const mz = Math.floor(cell / (MICRO_RES * MICRO_RES));
    const handle = this.editCallbacks.ensureMicro?.(block[0], block[1], block[2]);
    if (handle == null) return;
    this.editCallbacks.setMicroCell?.(block[0], block[1], block[2], mx, my, mz, materialId);
    this.requestVoxelRebuildAround(block);
    if (this.physicsEnabled && this.physics && this.voxelPhysicsConfig.buildMicro) {
      // micro collider will be rebuilt inside upsertMicroFromContainer
    }
  }

  // Erase a micro cell if present
  eraseMicroCell(block: [number, number, number], cell: number) {
    const mx = cell % MICRO_RES;
    const my = Math.floor(cell / MICRO_RES) % MICRO_RES;
    const mz = Math.floor(cell / (MICRO_RES * MICRO_RES));
    this.editCallbacks.clearMicroCell?.(block[0], block[1], block[2], mx, my, mz);
    this.requestVoxelRebuildAround(block);
    if (this.physicsEnabled && this.physics && this.voxelPhysicsConfig.buildMicro) {
      // micro collider removed in removeMicroRenderable when geometry cleared
    }
  }

  // Collapse a micro block at (x,y,z) to solid/air if uniform/empty
  collapseMicroIfUniformAt(block: [number, number, number]) {
    this.editCallbacks.collapseMicroIfUniform?.(block[0], block[1], block[2]);
    this.requestVoxelRebuildAround(block);
  }

  // Request rebuild for surrounding geometry (naive: rebuild whole chunk-sized area for now)
  private requestVoxelRebuildAround(block: [number, number, number]) {
    // For simplicity, if we have access to blockAccessor/resolveMicro we just upsert that block's geometry
    const b = this.blockAccessor?.(block[0], block[1], block[2]) as Block | undefined;
    if (!b) return;
    if (b.kind === "micro") {
      const mc = this.resolveMicro?.(b.handle);
      if (mc) {
        this.upsertMicroFromContainer(block, mc);
      }
    } else if (b.kind === "solid" || b.kind === "air") {
      // Coarse part: trigger a coarse rebuild from a synthetic chunk around origin (host apps can call rebuildCoarseFromChunk themselves)
      // Here we noop; host should call rebuildCoarseFromChunk after batch edits for efficiency.
    }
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
    const uniformBuffer = this.objectUniformAllocator.getBuffer();
    const slot = this.objectUniformAllocator.allocateSlot();
    const offsetBytes = this.objectUniformAllocator.getOffsetBytes(slot);
    const bindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: uniformBuffer, offset: offsetBytes, size: 44 * 4 } }] });
    // Replace single coarse renderable (for demo)
    for (const r of this.coarseRenderables) { r.vertexBuffer.destroy(); r.indexBuffer.destroy(); try { (r as any).uniformBuffer?.destroy(); } catch {} }
    // Write initial uniforms
    this.writeObjectUniformsAt(uniformBuffer, offsetBytes, [0, 0, 0], [1, 1, 1], this.terrainMetallic, this.terrainRoughness, 1.0, [0, 0, 0], 1);
    this.coarseRenderables = [{ vertexBuffer: vb, indexBuffer, indexFormat: idxArray instanceof Uint32Array ? "uint32" : "uint16", indexCount: idxArray.length, uniformOffset: offsetBytes, bindGroup, uniformBuffer } as any];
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

    // Auto: build/update micro static collider if physics enabled and block is intended static
    if (this.physicsEnabled && this.physics) {
      try {
        // Convert interleaved vertex positions to Float32Array of positions
        const vertexCount = positions.length / 3;
        const tris = new Float32Array(vertexCount * 3);
        for (let i = 0; i < vertexCount; i++) {
          tris[i * 3 + 0] = positions[i * 3 + 0] + block[0];
          tris[i * 3 + 1] = positions[i * 3 + 1] + block[1];
          tris[i * 3 + 2] = positions[i * 3 + 2] + block[2];
        }
        this.physics.addStaticTrimeshCollider(`micro:${block[0]},${block[1]},${block[2]}`, tris, (indices as any), { friction: 0.6 });
      } catch {}
    }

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

    const uniformBuffer = this.objectUniformAllocator.getBuffer();
    const slot = this.objectUniformAllocator.allocateSlot();
    const offsetBytes = this.objectUniformAllocator.getOffsetBytes(slot);
    const bindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: uniformBuffer, offset: offsetBytes, size: 44 * 4 } }] });

    // Replace any existing micro renderable for this block
    const existingIndex = this.microRenderables.findIndex((r) => r.block[0] === block[0] && r.block[1] === block[1] && r.block[2] === block[2]);
    const entry = {
      block,
      vertexBuffer: vb,
      indexBuffer,
      indexFormat: idxArray instanceof Uint32Array ? "uint32" as const : "uint16" as const,
      indexCount: idxArray.length,
      uniformOffset: offsetBytes,
      uniformBuffer,
      bindGroup,
    };
    if (existingIndex >= 0) {
      const old = this.microRenderables[existingIndex];
      old.vertexBuffer.destroy();
      old.indexBuffer.destroy();
      try { (old as any).uniformBuffer?.destroy(); } catch {}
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
      try { (old as any).uniformBuffer?.destroy(); } catch {}
      this.microRenderables.splice(idx, 1);
    }
    // Remove micro static collider if present
    if (this.physicsEnabled && this.physics) {
      try { this.physics.removeRigidBody(`micro:${block[0]},${block[1]},${block[2]}`); } catch {}
    }
  }

  getMetrics(): EngineMetrics {
    return this.metrics;
  }

  // --- Camera follow API ---
  /** Follow an entity by id; pass null to disable. */
  setCameraFollowTarget(entityId: string | null, params?: Partial<FollowParams>) {
    this.followTargetId = entityId ?? null;
    if (params) this.followParams = { ...this.followParams, ...params };
  }
  /** Configure follow parameters while keeping current target. */
  setCameraFollowParams(params: Partial<FollowParams>) {
    this.followParams = { ...this.followParams, ...params };
  }

  // --- Dynamic entities convenience API (forwarded to Scene) ---
  async addEntity(descriptor: SceneEntityDescriptor) {
    if (!this.scene) throw new Error("Scene not initialized");
    await this.scene.addEntityDynamic(descriptor as any);
  }
  removeEntity(entityId: string) {
    if (!this.scene) return;
    this.scene.removeEntity(entityId);
  }
  async updateEntity(entityId: string, options: any) {
    if (!this.scene) return;
    await (this.scene as any).updateEntity(entityId, options);
  }
  getEntityTransform(entityId: string): { position: Vec3; rotation: Vec3; scale: Vec3 } | null {
    if (!this.scene) return null;
    const e = (this.scene as any).getEntityById(entityId) as RenderEntity | undefined;
    if (!e) return null;
    const t = e.descriptor.transform as any;
    return { position: [...t.position], rotation: [...t.rotation], scale: [...t.scale] } as any;
  }

  private setupMicroWorker(customWorker: Worker | null) {
    this.microManager = new MicroWorkerManager({
      onResults: (results) => {
        const tStartUpload = performance.now();
        for (const res of results) {
          this.buildMicroRenderableFromGeometry(res.block, res.positions, res.normals, res.uvs, res.indices);
        }
        const tEndUpload = performance.now();
        (this.metrics as any).microUploadMs = tEndUpload - tStartUpload;
      },
      onUploadMeasured: (ms) => { (this.metrics as any).microUploadMs = ms; }
    });
    this.microManager.setup(customWorker);
    this.microWorker = customWorker;
  }

  private enqueueMicroJob(job: { block: [number, number, number]; materials: Uint16Array; neighbors: MicroNeighborPlanes }) {
    this.microManager?.enqueue(job);
  }

  // Perf harness: schedule N micro meshing jobs around camera and snapshot FPS metrics
  async runMicroMeshingStressTest(numJobs = 1000): Promise<{ beforeFps: number; afterFps: number; buildMs?: number; uploadMs?: number }> {
    // Ensure worker is enabled
    this.setMicroMeshingEnabled(true);
    if (!this.microManager?.isEnabled()) {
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
    await this.microManager.awaitIdle();
    const tEnd = performance.now();
    const afterFps = this.metrics.fps;
    const buildMs = (this.metrics as any).microMeshBuildMs as number | undefined;
    const uploadMs = (this.metrics as any).microUploadMs as number | undefined;
    // Return snapshot including wall time to enqueue+process
    return { beforeFps, afterFps, buildMs: buildMs ?? (tEnd - tStart), uploadMs };
  }

  // flush delegated to microManager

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

  private buildMicroRenderableFromGeometry(block: [number, number, number], positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint16Array | Uint32Array) {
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
    const idxArray = indices;
    const indexBuffer = this.device.createBuffer({ size: idxArray.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    if (idxArray instanceof Uint32Array) new Uint32Array(indexBuffer.getMappedRange()).set(idxArray); else new Uint16Array(indexBuffer.getMappedRange()).set(idxArray);
    indexBuffer.unmap();
    const uniformBuffer = this.objectUniformAllocator.getBuffer();
    const slot = this.objectUniformAllocator.allocateSlot();
    const offsetBytes = this.objectUniformAllocator.getOffsetBytes(slot);
    const bindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: uniformBuffer, offset: offsetBytes, size: 44 * 4 } }] });
    this.writeObjectUniforms(uniformBuffer, block, [1, 1, 1], 0.0, 0.7, 1.0, [0, 0, 0]);
    const existingIndex = this.microRenderables.findIndex((r) => r.block[0] === block[0] && r.block[1] === block[1] && r.block[2] === block[2]);
    const entry = { block, vertexBuffer: vb, indexBuffer, indexFormat: idxArray instanceof Uint32Array ? "uint32" as const : "uint16" as const, indexCount: idxArray.length, uniformOffset: offsetBytes, bindGroup } as any;
    if (existingIndex >= 0) {
      const old = this.microRenderables[existingIndex];
      old.vertexBuffer.destroy();
      old.indexBuffer.destroy();
      // old uniforms replaced by allocator; nothing to destroy per-object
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
    for (const r of this.coarseRenderables) { r.vertexBuffer.destroy(); r.indexBuffer.destroy(); try { (r as any).uniformBuffer?.destroy(); } catch {} }
    this.coarseRenderables = [];

    // Destroy micro renderables
    for (const r of this.microRenderables) { r.vertexBuffer.destroy(); r.indexBuffer.destroy(); try { (r as any).uniformBuffer?.destroy(); } catch {} }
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

    // Destroy object uniform allocator buffer
    if (this.objectUniformAllocator) this.objectUniformAllocator.dispose();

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

    // Remove branding overlay if present
    try { this.brandingCleanup?.(); } catch {} finally { this.brandingCleanup = null; }

    // Terminate worker if present
    this.microManager?.dispose();
    this.microWorker = null;
    this.useMicroWorker = false;

    // Dispose physics
    if (this.physics) {
      try { this.physics.dispose(); } catch {}
      this.physics = null;
      this.physicsEnabled = false;
    }
  }

  setMicroMeshingEnabled(enabled: boolean) {
    if (enabled) {
      if (!this.microManager) { this.setupMicroWorker(null); }
      this.microManager?.enable();
      this.useMicroWorker = !!this.microManager?.isEnabled();
    } else {
      this.useMicroWorker = false;
      this.microManager?.disable();
    }
  }

  isMicroMeshingEnabled(): boolean {
    return this.useMicroWorker && !!this.microManager?.isEnabled();
  }

  // Picking using coarse DDA + optional micro DDA when world data is provided
  pickFromNdc(ndcX: number, ndcY: number): PickResult {
    // Build a ray in world space from camera through NDC
    const invVP = mat4.invert(mat4.create(), mat4.multiply(mat4.create(), this.camera.projectionMatrix, this.camera.viewMatrix));
    if (!invVP) return null;
    // WebGPU/Vulkan NDC depth is in [0, 1] (not [-1, 1])
    const near = this.unproject(ndcX, ndcY, 0, invVP);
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
          return { type: "micro", block: blockCoords, cell: microHit.cell, localFace: microHit.localFace };
        }
      }
    }
    return { type: "coarse", block: blockCoords, face: hit.face };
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
    // Keep attachments in sync with current canvas backbuffer size
    const canvas = this.context.canvas as HTMLCanvasElement;
    const expectedW = canvas.width;
    const expectedH = canvas.height;
    if (this.depthWidth !== expectedW || this.depthHeight !== expectedH || this.colorWidth !== expectedW || this.colorHeight !== expectedH) {
      this.recreateMsaaTargets(expectedW, expectedH);
    }
    const canvasTexture = this.context.getCurrentTexture();
    const commandEncoder = this.device.createCommandEncoder();
    const tDrawStart = performance.now();
    const swapView = canvasTexture.createView();
    const colorAttachment: GPURenderPassColorAttachment = this.sampleCount > 1
      ? {
          view: (this.msaaColorTexture as GPUTexture).createView(),
          resolveTarget: swapView,
          clearValue: { r: this.backgroundColor[0], g: this.backgroundColor[1], b: this.backgroundColor[2], a: this.backgroundColor[3] },
          loadOp: "clear",
          storeOp: "store",
        }
      : {
          view: swapView,
          clearValue: { r: this.backgroundColor[0], g: this.backgroundColor[1], b: this.backgroundColor[2], a: this.backgroundColor[3] },
          loadOp: "clear",
          storeOp: "store",
        };
    const renderPass = commandEncoder.beginRenderPass({
      colorAttachments: [colorAttachment],
      depthStencilAttachment: {
        view: this.depthTexture.createView(),
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });

    // Per-pass bindings are set by specific draw sections below
    let drawCalls = 0;

    const view = this.camera.viewMatrix;
    const proj = this.camera.projectionMatrix;
    const vpOnce = computeVpMatrix(this.vpScratch as unknown as Float32Array, view as unknown as Float32Array, proj as unknown as Float32Array);
    const camOnce = this.camera.position;

    // Write scene uniforms once per frame
    writeSceneUniforms(this.device.queue, this.sceneUniformBuffer, camOnce as unknown as [number, number, number], vpOnce);

    {
      const terrainRenderer = new TerrainRenderer({
        device: this.device,
        basePipeline: this.pipeline,
        instancedPipeline: this.instancedPipeline,
        baseSceneBindGroup: this.baseSceneBindGroup,
        instancedSceneBindGroup: this.sceneBindGroupInstanced,
        styleBindGroup: this.styleBindGroup,
        terrainBindGroup: this.terrainBindGroup,
        debugBindGroup: this.debugBindGroup,
      });
      drawCalls += terrainRenderer.drawSceneEntities(renderPass, this.scene.getRenderables());
    }

    // Draw coarse renderables
    for (const r of this.coarseRenderables) {
      this.writeObjectUniforms(this.objectUniformAllocator.getBuffer(), [0, 0, 0], [1, 1, 1], this.terrainMetallic, this.terrainRoughness, 1.0, [0, 0, 0], 1);
      renderPass.setPipeline(this.pipeline);
      renderPass.setBindGroup(0, this.baseSceneBindGroup);
      renderPass.setBindGroup(2, this.styleBindGroup);
      renderPass.setBindGroup(4, this.terrainBindGroup);
      renderPass.setBindGroup(3, this.debugBindGroup);
      renderPass.setVertexBuffer(0, r.vertexBuffer);
      renderPass.setIndexBuffer(r.indexBuffer, r.indexFormat);
      renderPass.setBindGroup(1, this.objectBindGroup);
      renderPass.drawIndexed(r.indexCount, 1, 0, 0, 0);
      drawCalls += 1;
    }

    // Draw micro renderables
    for (const r of this.microRenderables) {
      this.writeObjectUniforms(this.objectUniformAllocator.getBuffer(), r.block, [1, 1, 1], this.terrainMetallic, this.terrainRoughness, 1.0, [0, 0, 0], 1);
      renderPass.setPipeline(this.pipeline);
      renderPass.setBindGroup(0, this.baseSceneBindGroup);
      renderPass.setBindGroup(2, this.styleBindGroup);
      renderPass.setBindGroup(4, this.terrainBindGroup);
      renderPass.setBindGroup(3, this.debugBindGroup);
      renderPass.setVertexBuffer(0, r.vertexBuffer);
      renderPass.setIndexBuffer(r.indexBuffer, r.indexFormat);
      renderPass.setBindGroup(1, this.objectBindGroup);
      renderPass.drawIndexed(r.indexCount, 1, 0, 0, 0);
      drawCalls += 1;
    }

    // Overlay
    const tMainEnd = performance.now();
    this.lastTimings.drawMainMs = tMainEnd - tDrawStart;
    if (this.overlayAabb) {
      const tOverlayStart = performance.now();
      const vp = vpOnce;
      const min = this.overlayAabb.min;
      const max = this.overlayAabb.max;
      const sizeX = Math.max(0.0001, (max[0] - min[0] + 1) * this.overlayScale);
      const sizeY = Math.max(0.0001, (max[1] - min[1] + 1) * this.overlayScale);
      const sizeZ = Math.max(0.0001, (max[2] - min[2] + 1) * this.overlayScale);
      const centerX = min[0] + (max[0] - min[0] + 1) * 0.5;
      const centerY = min[1] + (max[1] - min[1] + 1) * 0.5;
      const centerZ = min[2] + (max[2] - min[2] + 1) * 0.5;
      const model = this.modelScratch;
      mat4.identity(model);
      mat4.translate(model, model, [centerX, centerY, centerZ]);
      mat4.scale(model, model, [sizeX, sizeY, sizeZ]);
      const mvp = mat4.multiply(this.mvpScratch, vp as unknown as mat4, model) as unknown as Float32Array;
      this.device.queue.writeBuffer(this.overlayMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
      renderPass.setPipeline(this.overlayPipeline);
      renderPass.setVertexBuffer(0, this.overlayVertexBuffer);
      renderPass.setIndexBuffer(this.overlayIndexBuffer, "uint16");
      renderPass.setBindGroup(1, this.overlayBindGroup);
      renderPass.drawIndexed(this.overlayIndexCount, 1, 0, 0, 0);
      drawCalls += 1;
      const tOverlayEnd = performance.now();
      this.lastTimings.overlayMs = tOverlayEnd - tOverlayStart;
    } else if (this.overlayBlock) {
      const tOverlayStart = performance.now();
      const vp = vpOnce;
      const model = this.modelScratch;
      const block = this.overlayBlock as [number, number, number];
      mat4.identity(model);
      mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
      mat4.scale(model, model, [this.overlayScale, this.overlayScale, this.overlayScale]);
      const mvp = mat4.multiply(this.mvpScratch, vp as unknown as mat4, model) as unknown as Float32Array;
      this.device.queue.writeBuffer(this.overlayMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);

      renderPass.setPipeline(this.overlayPipeline);
      renderPass.setVertexBuffer(0, this.overlayVertexBuffer);
      renderPass.setIndexBuffer(this.overlayIndexBuffer, "uint16");
      renderPass.setBindGroup(1, this.overlayBindGroup);
      renderPass.drawIndexed(this.overlayIndexCount, 1, 0, 0, 0);
      drawCalls += 1;
      const tOverlayEnd = performance.now();
      this.lastTimings.overlayMs = tOverlayEnd - tOverlayStart;
    }

    // Micro grid + hovered cell highlight
    if (this.microOverlayBlock && this.gridEnabled) {
      const vp = vpOnce;
      const model = this.modelScratch;
      mat4.identity(model);
      mat4.translate(model, model, [this.microOverlayBlock[0] + 0.5, this.microOverlayBlock[1] + 0.5, this.microOverlayBlock[2] + 0.5]);
      const mvp = mat4.multiply(this.mvpScratch, vp as unknown as mat4, model) as unknown as Float32Array;
      this.device.queue.writeBuffer(this.gridMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
      renderPass.setPipeline(this.gridPipeline);
      renderPass.setVertexBuffer(0, this.gridVertexBuffer);
      renderPass.setBindGroup(1, this.gridBindGroup);
      renderPass.draw(this.gridVertexCount, 1, 0, 0);
      drawCalls += 1;

      if (this.microOverlayCell != null && this.gridEnabled) {
        // Draw a small translucent box around hovered cell	reuse overlay pipeline with scaled/offset model
        const cx = this.microOverlayCell % MICRO_RES;
        const cy = Math.floor(this.microOverlayCell / MICRO_RES) % MICRO_RES;
        const cz = Math.floor(this.microOverlayCell / (MICRO_RES * MICRO_RES));
        const modelCell = this.modelScratch2;
        mat4.identity(modelCell);
        const s = 1 / MICRO_RES;
        mat4.translate(modelCell, modelCell, [this.microOverlayBlock[0] + (cx + 0.5) * s, this.microOverlayBlock[1] + (cy + 0.5) * s, this.microOverlayBlock[2] + (cz + 0.5) * s]);
        mat4.scale(modelCell, modelCell, [s * this.microCellOverlayScale, s * this.microCellOverlayScale, s * this.microCellOverlayScale]);
        const mvpCell = mat4.multiply(this.mvpScratch, vp as unknown as mat4, modelCell) as unknown as Float32Array;
        this.device.queue.writeBuffer(this.overlayMvpBuffer, 0, (mvpCell as unknown as Float32Array).buffer, 0, 64);
        // Use lighter color for cell highlight; slightly higher alpha
        this.overlayColorScratch[0] = this.microCellOverlayColor[0];
        this.overlayColorScratch[1] = this.microCellOverlayColor[1];
        this.overlayColorScratch[2] = this.microCellOverlayColor[2];
        this.overlayColorScratch[3] = this.microCellOverlayColor[3];
        this.device.queue.writeBuffer(this.overlayColorBuffer, 0, this.overlayColorScratch.buffer, 0, this.overlayColorScratch.byteLength);
        renderPass.setPipeline(this.overlayPipeline);
        renderPass.setVertexBuffer(0, this.overlayVertexBuffer);
        renderPass.setIndexBuffer(this.overlayIndexBuffer, "uint16");
        renderPass.setBindGroup(1, this.overlayBindGroup);
        renderPass.drawIndexed(this.overlayIndexCount, 1, 0, 0, 0);
        drawCalls += 1;
        // Restore overlay color
        this.overlayColorScratch[0] = this.overlayColor[0];
        this.overlayColorScratch[1] = this.overlayColor[1];
        this.overlayColorScratch[2] = this.overlayColor[2];
        this.overlayColorScratch[3] = this.overlayColor[3];
        this.device.queue.writeBuffer(this.overlayColorBuffer, 0, this.overlayColorScratch.buffer, 0, this.overlayColorScratch.byteLength);
      }
    }

    // Chunk bounds overlay
    if (this.showChunkBounds && this.boundsVertexBuffer) {
      const vp = vpOnce;
      const model = this.modelScratch;
      mat4.identity(model);
      const mvp = mat4.multiply(this.mvpScratch, vp as unknown as mat4, model) as unknown as Float32Array;
      this.device.queue.writeBuffer(this.gridMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
      // Use grid pipeline and a distinct color
      this.overlayColorScratch[0] = 1.0; this.overlayColorScratch[1] = 0.6; this.overlayColorScratch[2] = 0.2; this.overlayColorScratch[3] = 0.6;
      this.device.queue.writeBuffer(this.gridColorBuffer, 0, this.overlayColorScratch.buffer, 0, this.overlayColorScratch.byteLength);
      renderPass.setPipeline(this.gridPipeline);
      renderPass.setVertexBuffer(0, this.boundsVertexBuffer);
      renderPass.setBindGroup(1, this.gridBindGroup);
      renderPass.draw(this.boundsVertexCount, 1, 0, 0);
      drawCalls += 1;
      // Restore grid color
      this.device.queue.writeBuffer(this.gridColorBuffer, 0, new Float32Array(this.gridColor));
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
        cullingVisible: this.scene ? (this.scene as any).getCullingStats?.().visible : undefined,
        cullingCulled: this.scene ? (this.scene as any).getCullingStats?.().culled : undefined,
      };
      this.metricsAccumulator.frames = 0;
      this.metricsAccumulator.time = 0;
    } else {
      this.metrics = { ...this.metrics, drawCalls };
    }
    this.lastFrame = now;
  }

  private recreateMsaaTargets(width: number, height: number) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    // Depth (MSAA-aware)
    const depth = recreateDepthTexture(this.device, this.depthTexture ?? null, w, h, this.sampleCount);
    this.depthTexture = depth.texture;
    this.depthWidth = depth.width;
    this.depthHeight = depth.height;
    // Multisampled color target (if enabled)
    if (this.sampleCount > 1) {
      if (this.msaaColorTexture) {
        try { this.msaaColorTexture.destroy(); } catch {}
      }
      this.msaaColorTexture = this.device.createTexture({
        size: { width: w, height: h },
        format: this.format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        sampleCount: this.sampleCount,
      });
    } else if (this.msaaColorTexture) {
      try { this.msaaColorTexture.destroy(); } catch {}
      this.msaaColorTexture = null;
    }
    this.colorWidth = w;
    this.colorHeight = h;
  }

  

  setStyleToonSteps(steps: number) {
    this.styleConfig.toonSteps = Math.max(1, Math.round(steps));
    writeStyleConfigBuffer(this.device.queue, this.styleBuffer, this.styleConfig);
  }

  setStyleRim(color: [number, number, number], intensity: number, mix: number) {
    this.styleConfig.rimColor = [
      Math.max(0, Math.min(1, color[0])),
      Math.max(0, Math.min(1, color[1])),
      Math.max(0, Math.min(1, color[2])),
      Math.max(0, Math.min(1, intensity)),
    ];
    this.styleConfig.rimMix = Math.max(0, Math.min(1, mix));
    writeStyleConfigBuffer(this.device.queue, this.styleBuffer, this.styleConfig);
  }

  setStyleAmbient(top: [number, number, number], bottom: [number, number, number], offset: number, height: number) {
    this.styleConfig.ambientTop = [
      Math.max(0, Math.min(1, top[0])),
      Math.max(0, Math.min(1, top[1])),
      Math.max(0, Math.min(1, top[2])),
    ];
    this.styleConfig.ambientBottom = [
      Math.max(0, Math.min(1, bottom[0])),
      Math.max(0, Math.min(1, bottom[1])),
      Math.max(0, Math.min(1, bottom[2])),
    ];
    this.styleConfig.ambientOffset = offset;
    this.styleConfig.ambientHeight = Math.max(0.001, height);
    writeStyleConfigBuffer(this.device.queue, this.styleBuffer, this.styleConfig);
  }

  enableTriplanar(enabled: boolean, scale = 1) {
    const u = new Float32Array([scale, enabled ? 1 : 0, 0, 0]);
    this.device.queue.writeBuffer(this.terrainBuffer, 0, u.buffer, 0, u.byteLength);
  }

  setTriplanarTextureFromImageBitmap(bitmap: ImageBitmap) {
    const w = bitmap.width, h = bitmap.height;
    const tex = this.device.createTexture({ size: { width: w, height: h }, format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.copyExternalImageToTexture({ source: bitmap }, { texture: tex }, { width: w, height: h });
    this.terrainTextureView = tex.createView();
    this.terrainBindGroup = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(4), entries: [ { binding: 0, resource: { buffer: this.terrainBuffer } }, { binding: 1, resource: this.terrainSampler }, { binding: 2, resource: this.terrainTextureView! } ] });
  }
}

export type PickResult =
  | { type: "coarse"; block: [number, number, number]; face: "px" | "nx" | "py" | "ny" | "pz" | "nz" }
  | { type: "micro"; block: [number, number, number]; cell: number; localFace: "px" | "nx" | "py" | "ny" | "pz" | "nz" }
  | null;

export type { BlockAccessor };

// Helpers

type Quad = { x0: number; y0: number; x1: number; y1: number; d: number; axis: 0 | 1 | 2; material: number; flip: boolean; ao?: [number, number, number, number] };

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
    // UV.x 0..1 across quad; UV.y carries per-vertex AO when provided (default 1)
    const ao = q.ao ?? [1, 1, 1, 1];
    uvs.push(0, ao[0], 1, ao[1], 1, ao[2], 0, ao[3]);

    // Indices with winding based on normal direction
    if (q.flip) {
      indices.push(baseIndex + 0, baseIndex + 1, baseIndex + 2, baseIndex + 0, baseIndex + 2, baseIndex + 3);
    } else {
      indices.push(baseIndex + 0, baseIndex + 2, baseIndex + 1, baseIndex + 0, baseIndex + 3, baseIndex + 2);
    }
    baseIndex += 4;
  }
  // Smooth normals across coincident vertices to reduce micro/coarse border seams
  {
    const vertexCount = positions.length / 3;
    const sums = new Map<string, [number, number, number, number]>();
    for (let vi = 0; vi < vertexCount; vi++) {
      const px = positions[vi * 3 + 0];
      const py = positions[vi * 3 + 1];
      const pz = positions[vi * 3 + 2];
      const key = `${px},${py},${pz}`;
      const nx = normals[vi * 3 + 0];
      const ny = normals[vi * 3 + 1];
      const nz = normals[vi * 3 + 2];
      const prev = sums.get(key);
      if (prev) { prev[0] += nx; prev[1] += ny; prev[2] += nz; prev[3] += 1; }
      else { sums.set(key, [nx, ny, nz, 1]); }
    }
    for (let vi = 0; vi < vertexCount; vi++) {
      const px = positions[vi * 3 + 0];
      const py = positions[vi * 3 + 1];
      const pz = positions[vi * 3 + 2];
      const key = `${px},${py},${pz}`;
      const s = sums.get(key)!;
      let sx = s[0], sy = s[1], sz = s[2];
      const len = Math.hypot(sx, sy, sz) || 1;
      normals[vi * 3 + 0] = sx / len;
      normals[vi * 3 + 1] = sy / len;
      normals[vi * 3 + 2] = sz / len;
    }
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
  emissive: [number, number, number],
  useVertexAo: number = 0
) {
  const model = this.modelScratch;
  mat4.identity(model);
  mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
  const normal3 = this.normalScratch3;
  mat3.normalFromMat4(normal3, model);
  const data = this.objectUniformScratch;
  // model (16)
  data.set(model, 0);
  // normal matrix as mat4 (from 3x3) at 16..31
  data[16] = normal3[0]; data[17] = normal3[1]; data[18] = normal3[2]; data[19] = 0;
  data[20] = normal3[3]; data[21] = normal3[4]; data[22] = normal3[5]; data[23] = 0;
  data[24] = normal3[6]; data[25] = normal3[7]; data[26] = normal3[8]; data[27] = 0;
  data[28] = 0; data[29] = 0; data[30] = 0; data[31] = 1;
  // baseColor at 32..35
  data[32] = baseColor[0]; data[33] = baseColor[1]; data[34] = baseColor[2]; data[35] = 1;
  // material params at 36..39 (w used as feature flag: useVertexAo)
  data[36] = metallic; data[37] = roughness; data[38] = ao; data[39] = useVertexAo;
  // emissive at 40..43
  data[40] = emissive[0]; data[41] = emissive[1]; data[42] = emissive[2]; data[43] = 0;
  this.device.queue.writeBuffer(uniformBuffer, 0, data.buffer, 0, data.byteLength);
};

Engine.prototype["writeObjectUniformsAt"] = function (
  this: Engine,
  uniformBuffer: GPUBuffer,
  offsetBytes: number,
  block: [number, number, number],
  baseColor: [number, number, number],
  metallic: number,
  roughness: number,
  ao: number,
  emissive: [number, number, number],
  useVertexAo: number = 0
) {
  const model = this.modelScratch;
  mat4.identity(model);
  mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
  const normal3 = this.normalScratch3;
  mat3.normalFromMat4(normal3, model);
  const data = this.objectUniformScratch;
  data.set(model, 0);
  data[16] = normal3[0]; data[17] = normal3[1]; data[18] = normal3[2]; data[19] = 0;
  data[20] = normal3[3]; data[21] = normal3[4]; data[22] = normal3[5]; data[23] = 0;
  data[24] = normal3[6]; data[25] = normal3[7]; data[26] = normal3[8]; data[27] = 0;
  data[28] = 0; data[29] = 0; data[30] = 0; data[31] = 1;
  data[32] = baseColor[0]; data[33] = baseColor[1]; data[34] = baseColor[2]; data[35] = 1;
  data[36] = metallic; data[37] = roughness; data[38] = ao; data[39] = useVertexAo;
  data[40] = emissive[0]; data[41] = emissive[1]; data[42] = emissive[2]; data[43] = 0;
  this.device.queue.writeBuffer(uniformBuffer, offsetBytes, data.buffer, 0, data.byteLength);
};

Engine.prototype["sampleNeighborFilled"] = function (this: Engine, block: [number, number, number], x: number, y: number, z: number): boolean {
  return sampleFilledExt(this.blockAccessor, this.resolveMicro, block, x, y, z);
};

Engine.prototype["sampleNeighborMaterial"] = function (this: Engine, block: [number, number, number], x: number, y: number, z: number): number {
  return sampleMaterialExt(this.blockAccessor, this.resolveMicro, block, x, y, z);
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
    const ao = (q.ao ?? [1,1,1,1]) as [number, number, number, number];
    uvs.push(0, ao[0], 1, ao[1], 1, ao[2], 0, ao[3]);
    if (q.flip) indices.push(base+0, base+1, base+2, base+0, base+2, base+3);
    else indices.push(base+0, base+2, base+1, base+0, base+3, base+2);
    base += 4;
  }
  // Smooth normals across shared vertex positions to reduce hard seams at block borders
  {
    const vertexCount = positions.length / 3;
    // Accumulate normals per unique position key
    const sums = new Map<string, [number, number, number, number]>();
    for (let vi = 0; vi < vertexCount; vi++) {
      const px = positions[vi * 3 + 0];
      const py = positions[vi * 3 + 1];
      const pz = positions[vi * 3 + 2];
      const key = `${px},${py},${pz}`;
      const nx = normals[vi * 3 + 0];
      const ny = normals[vi * 3 + 1];
      const nz = normals[vi * 3 + 2];
      const prev = sums.get(key);
      if (prev) {
        prev[0] += nx; prev[1] += ny; prev[2] += nz; prev[3] += 1;
      } else {
        sums.set(key, [nx, ny, nz, 1]);
      }
    }
    // Normalize and assign back
    for (let vi = 0; vi < vertexCount; vi++) {
      const px = positions[vi * 3 + 0];
      const py = positions[vi * 3 + 1];
      const pz = positions[vi * 3 + 2];
      const key = `${px},${py},${pz}`;
      const s = sums.get(key)!;
      let sx = s[0], sy = s[1], sz = s[2];
      const len = Math.hypot(sx, sy, sz) || 1;
      sx /= len; sy /= len; sz /= len;
      normals[vi * 3 + 0] = sx;
      normals[vi * 3 + 1] = sy;
      normals[vi * 3 + 2] = sz;
    }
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
