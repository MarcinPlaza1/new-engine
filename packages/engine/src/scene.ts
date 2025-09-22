import { mat3, mat4 } from "gl-matrix";
import { extractFrustumPlanes as extractPlanesExt, transformAabb as transformAabbExt, sphereIntersectsFrustum as sphereIntersectsFrustumExt, transformSphere as transformSphereExt, writeEntityUniforms } from "./scene/ops";
import type {
  EngineHooks,
  MeshAssetData,
  MeshReference,
  PrimitiveType,
  SceneDescriptor,
  SceneEntityDescriptor,
  MaterialDescriptor,
  TransformData,
} from "@ugc/types";
import type { EngineContext } from "./context";
import {
  createConeGeometry,
  createCubeGeometry,
  createCylinderGeometry,
  createGeometryFromAsset,
  createPlaneGeometry,
  createSphereGeometry,
  createTorusGeometry,
  type MeshGeometry,
} from "./geometry";
import { PerspectiveCamera } from "./camera";

type Plane = [number, number, number, number];

interface RenderEntity {
  descriptor: SceneEntityDescriptor;
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexFormat: GPUIndexFormat;
  indexCount: number;
  // When using ring buffer, we don't allocate per-entity buffers; instead store offsets
  uniformBuffer?: GPUBuffer;
  uniformOffsetBytes?: number;
  bindGroup: GPUBindGroup;
  compiledScript?: (deltaTime: number, host: ScriptHostEntity) => void;
  objectAabb: { min: [number, number, number]; max: [number, number, number] };
  objectSphere: { center: [number, number, number]; radius: number };
  visible: boolean;
  // Instancing support
  instanceBuffer?: GPUBuffer;
  instanceCount?: number;
  instanceBufferCapacityBytes?: number;
  // Keep last provided instance transforms for bounds recomputation on geometry rebuild
  instanceTransforms?: TransformData[];
  // Aggregate world-space bounds for instanced draws
  instanceWorldAabb?: { min: [number, number, number]; max: [number, number, number] };
  instanceWorldSphere?: { center: [number, number, number]; radius: number };
}

interface ScriptHostEntity {
  rotateY: (angleRadians: number) => void;
  translate: (dx: number, dy: number, dz: number) => void;
  setRotation: (rotation: TransformData["rotation"]) => void;
  setPosition: (position: TransformData["position"]) => void;
  setBaseColor: (color: [number, number, number]) => void;
}

interface MaterialUniformData {
  baseColor: [number, number, number, number];
  metallic: number;
  roughness: number;
  ambientOcclusion: number;
  emissiveColor: [number, number, number];
}

const UNIFORM_FLOAT_COUNT = 44;
const UNIFORM_BUFFER_SIZE = UNIFORM_FLOAT_COUNT * 4;

function composeModelMatrix(transform: TransformData): mat4 {
  const model = mat4.create();
  mat4.translate(model, model, transform.position);
  mat4.rotateX(model, model, transform.rotation[0]);
  mat4.rotateY(model, model, transform.rotation[1]);
  mat4.rotateZ(model, model, transform.rotation[2]);
  mat4.scale(model, model, transform.scale);
  return model;
}

function cloneTransform(transform: TransformData): TransformData {
  return {
    position: [...transform.position] as TransformData["position"],
    rotation: [...transform.rotation] as TransformData["rotation"],
    scale: [...transform.scale] as TransformData["scale"],
  };
}

function cloneDescriptor(descriptor: SceneEntityDescriptor): SceneEntityDescriptor {
  return {
    ...descriptor,
    transform: cloneTransform(descriptor.transform),
    color: descriptor.color ? ([...descriptor.color] as SceneEntityDescriptor["color"]) : undefined,
    material: descriptor.material
      ? {
          ...descriptor.material,
          baseColor: [...descriptor.material.baseColor],
          emissiveColor: descriptor.material.emissiveColor
            ? [...descriptor.material.emissiveColor]
            : undefined,
        }
      : undefined,
    mesh: descriptor.mesh ? { ...descriptor.mesh } : undefined,
  };
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function resolveMaterial(descriptor: SceneEntityDescriptor): MaterialUniformData {
  if (descriptor.material) {
    const baseColor = descriptor.material.baseColor ?? [1, 1, 1];
    const alpha = descriptor.material.baseColorAlpha ?? 1;
    return {
      baseColor: [clamp01(baseColor[0]), clamp01(baseColor[1]), clamp01(baseColor[2]), clamp01(alpha)],
      metallic: clamp01(descriptor.material.metallic),
      roughness: clamp01(descriptor.material.roughness),
      ambientOcclusion: clamp01(descriptor.material.ambientOcclusion),
      emissiveColor: descriptor.material.emissiveColor
        ? [
            clamp01(descriptor.material.emissiveColor[0]),
            clamp01(descriptor.material.emissiveColor[1]),
            clamp01(descriptor.material.emissiveColor[2]),
          ]
        : [0, 0, 0],
    };
  }

  const color = descriptor.color ?? [0.8, 0.8, 0.8];
  return {
    baseColor: [clamp01(color[0]), clamp01(color[1]), clamp01(color[2]), 1],
    metallic: 0,
    roughness: 0.7,
    ambientOcclusion: 1,
    emissiveColor: [0, 0, 0],
  };
}

function geometryFor(primitive: PrimitiveType | undefined): MeshGeometry {
  switch (primitive) {
    case "plane":
      return createPlaneGeometry();
    case "sphere":
      return createSphereGeometry();
    case "cylinder":
      return createCylinderGeometry();
    case "cone":
      return createConeGeometry();
    case "torus":
      return createTorusGeometry();
    case "cube":
    default:
      return createCubeGeometry();
  }
}

function resolveAssetUrl(assetBaseUrl: string | undefined, uri: string): string {
  if (/^(https?:)?\/\//i.test(uri) || uri.startsWith("/")) {
    return uri;
  }
  if (!assetBaseUrl) {
    return uri;
  }
  const trimmedBase = assetBaseUrl.replace(/\/+$/g, "");
  const trimmedUri = uri.replace(/^\/+/, "");
  // Avoid duplicating '?'
  const hasQuery = trimmedUri.includes("?");
  // Simple join; query string remains intact
  return `${trimmedBase}/${trimmedUri}${hasQuery ? "" : ""}`;
}

function geometryCacheKey(ref: MeshReference, resolvedUrl: string): string {
  return `${ref.format ?? "mesh/json"}::${resolvedUrl}`;
}

function normalMatrixToMat4(matrix3: mat3): Float32Array {
  return new Float32Array([
    matrix3[0], matrix3[1], matrix3[2], 0,
    matrix3[3], matrix3[4], matrix3[5], 0,
    matrix3[6], matrix3[7], matrix3[8], 0,
    0, 0, 0, 1,
  ]);
}

function extractFrustumPlanes(vp: mat4): Plane[] {
  // Planes in form ax + by + cz + d >= 0 inside
  const planes: Plane[] = [];
  const m = vp as unknown as number[];
  // Left: m3 + m0
  planes.push([m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]]);
  // Right: m3 - m0
  planes.push([m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]]);
  // Bottom: m3 + m[1]
  planes.push([m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]]);
  // Top: m3 - m[1]
  planes.push([m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]]);
  // Near: m3 + m[2]
  planes.push([m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]]);
  // Far: m3 - m[2]
  planes.push([m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]]);
  // Normalize planes
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const invLen = 1 / (Math.hypot(p[0], p[1], p[2]) || 1);
    planes[i] = [p[0] * invLen, p[1] * invLen, p[2] * invLen, p[3] * invLen];
  }
  return planes;
}

function transformAabb(model: mat4, min: [number, number, number], max: [number, number, number]): [[number, number, number], [number, number, number]] {
  // Transform 8 corners and recompute AABB
  const corners: Array<[number, number, number]> = [
    [min[0], min[1], min[2]], [max[0], min[1], min[2]], [min[0], max[1], min[2]], [max[0], max[1], min[2]],
    [min[0], min[1], max[2]], [max[0], min[1], max[2]], [min[0], max[1], max[2]], [max[0], max[1], max[2]],
  ];
  const outMin: [number, number, number] = [Infinity, Infinity, Infinity];
  const outMax: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const v = new Float32Array(4);
  for (const c of corners) {
    v[0] = c[0]; v[1] = c[1]; v[2] = c[2]; v[3] = 1;
    const x = model[0] * v[0] + model[4] * v[1] + model[8] * v[2] + model[12] * v[3];
    const y = model[1] * v[0] + model[5] * v[1] + model[9] * v[2] + model[13] * v[3];
    const z = model[2] * v[0] + model[6] * v[1] + model[10] * v[2] + model[14] * v[3];
    if (x < outMin[0]) outMin[0] = x; if (y < outMin[1]) outMin[1] = y; if (z < outMin[2]) outMin[2] = z;
    if (x > outMax[0]) outMax[0] = x; if (y > outMax[1]) outMax[1] = y; if (z > outMax[2]) outMax[2] = z;
  }
  return [outMin, outMax];
}

function aabbIntersectsFrustum(min: [number, number, number], max: [number, number, number], planes: Plane[]): boolean {
  // For each plane, if the positive vertex is outside (< 0), the box is outside
  for (const p of planes) {
    const nx = p[0] >= 0 ? max[0] : min[0];
    const ny = p[1] >= 0 ? max[1] : min[1];
    const nz = p[2] >= 0 ? max[2] : min[2];
    if (p[0] * nx + p[1] * ny + p[2] * nz + p[3] < 0) {
      return false;
    }
  }
  return true;
}

function computeAabbFromInterleavedVertices(vertices: Float32Array): { min: [number, number, number]; max: [number, number, number] } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const stride = 8; // pos(3), normal(3), uv(2)
  for (let i = 0; i < vertices.length; i += stride) {
    const x = vertices[i + 0];
    const y = vertices[i + 1];
    const z = vertices[i + 2];
    if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function computeSphereFromAabb(aabb: { min: [number, number, number]; max: [number, number, number] }): { center: [number, number, number]; radius: number } {
  const cx = (aabb.min[0] + aabb.max[0]) * 1/2;
  const cy = (aabb.min[1] + aabb.max[1]) * 1/2;
  const cz = (aabb.min[2] + aabb.max[2]) * 1/2;
  const dx = (aabb.max[0] - aabb.min[0]) * 1/2;
  const dy = (aabb.max[1] - aabb.min[1]) * 1/2;
  const dz = (aabb.max[2] - aabb.min[2]) * 1/2;
  const r = Math.hypot(dx, dy, dz);
  return { center: [cx, cy, cz], radius: r };
}

function transformSphere(model: mat4, center: [number, number, number], radius: number): [[number, number, number], number] {
  // Transform center; approximate radius by maximum scale axis
  const x = model[0] * center[0] + model[4] * center[1] + model[8] * center[2] + model[12];
  const y = model[1] * center[0] + model[5] * center[1] + model[9] * center[2] + model[13];
  const z = model[2] * center[0] + model[6] * center[1] + model[10] * center[2] + model[14];
  const sx = Math.hypot(model[0], model[1], model[2]);
  const sy = Math.hypot(model[4], model[5], model[6]);
  const sz = Math.hypot(model[8], model[9], model[10]);
  const s = Math.max(sx, sy, sz) || 1;
  return [[x, y, z], radius * s];
}

function sphereIntersectsFrustum(center: [number, number, number], radius: number, planes: Plane[]): boolean {
  for (const p of planes) {
    const dist = p[0] * center[0] + p[1] * center[1] + p[2] * center[2] + p[3];
    if (dist < -radius) return false;
  }
  return true;
}

function writeUniformData(
  this: { context: EngineContext },
  entity: RenderEntity,
  queue: GPUQueue
) {
  const modelMatrix = composeModelMatrix(entity.descriptor.transform);
  const normalMatrix3 = mat3.create();
  mat3.normalFromMat4(normalMatrix3, modelMatrix);
  const normalMatrix4 = normalMatrixToMat4(normalMatrix3);
  const material = resolveMaterial(entity.descriptor);

  const uniformData = new Float32Array(UNIFORM_FLOAT_COUNT);
  uniformData.set(modelMatrix, 0);
  uniformData.set(normalMatrix4, 16);
  uniformData.set(material.baseColor, 32);
  uniformData.set([material.metallic, material.roughness, material.ambientOcclusion, 0], 36);
  uniformData.set([material.emissiveColor[0], material.emissiveColor[1], material.emissiveColor[2], 0], 40);

  if ((entity as any).uniformOffsetBytes != null && !(entity as any).uniformBuffer) {
    // Shared ring buffer path
    const ctx: any = (this as any).context;
    const allocator = ctx.objectUniformAllocator;
    if (allocator) {
      queue.writeBuffer(allocator.getBuffer(), (entity as any).uniformOffsetBytes, uniformData.buffer, 0, uniformData.byteLength);
      return;
    }
  }
  // Fallback: per-entity buffer
  queue.writeBuffer(entity.uniformBuffer as GPUBuffer, 0, uniformData.buffer, 0, uniformData.byteLength);
}

export class Scene {
  private entities = new Map<string, RenderEntity>();
  private context: EngineContext;
  private camera: PerspectiveCamera;
  private hooks?: EngineHooks;
  private time = 0;
  private playbackActive = true;
  private meshGeometryCache = new Map<string, MeshGeometry>();
  private frustumPlanes: Array<[number, number, number, number]> = [];
  private cullVisible = 0;
  private cullCulled = 0;
  private sceneId?: string;
  private sceneName?: string;
  private assetBaseUrl?: string;
  private frustumCullingEnabled = true;

  constructor(context: EngineContext, camera: PerspectiveCamera, hooks?: EngineHooks) {
    this.context = context;
    this.camera = camera;
    this.hooks = hooks;
  }

  dispose() {
    for (const entity of this.entities.values()) {
      entity.vertexBuffer.destroy();
      entity.indexBuffer.destroy();
      entity.uniformBuffer?.destroy();
    }
    this.entities.clear();
  }

  async load(descriptor: SceneDescriptor) {
    this.dispose();
    this.sceneId = descriptor.id;
    this.sceneName = descriptor.name;
    this.assetBaseUrl = descriptor.assetBaseUrl;
    const assetBaseUrl = descriptor.assetBaseUrl;
    await Promise.all(descriptor.entities.map((entity) => this.addEntity(entity, assetBaseUrl)));
  }

  setPlaybackActive(active: boolean) {
    this.playbackActive = active;
  }

  update(deltaTime: number) {
    this.time += deltaTime;
    const view = this.camera.viewMatrix;
    const projection = this.camera.projectionMatrix;
    const viewProjection = mat4.multiply(mat4.create(), projection, view);
    const cameraPosition = this.camera.position;
    const queue = this.context.device.queue;
    this.frustumPlanes = extractFrustumPlanes(viewProjection);
    this.cullVisible = 0;
    this.cullCulled = 0;

    for (const entity of this.entities.values()) {
      const host: ScriptHostEntity = {
        rotateY: (angle) => {
          const rotation = entity.descriptor.transform.rotation;
          rotation[1] += angle;
        },
        translate: (dx, dy, dz) => {
          const position = entity.descriptor.transform.position;
          position[0] += dx;
          position[1] += dy;
          position[2] += dz;
        },
        setRotation: (rotation) => {
          entity.descriptor.transform.rotation = [...rotation];
        },
        setPosition: (position) => {
          entity.descriptor.transform.position = [...position];
        },
        setBaseColor: (color) => {
          if (entity.descriptor.material) {
            entity.descriptor.material.baseColor = [...color];
          } else {
            entity.descriptor.color = [...color];
          }
        },
      };

      if (this.playbackActive) {
        entity.compiledScript?.(deltaTime, host);
      }

      // Frustum culling: can be toggled on/off
      if (this.frustumCullingEnabled) {
        const isInstanced = !!(entity.instanceBuffer && (entity.instanceCount ?? 0) > 0);
        if (isInstanced && entity.instanceWorldSphere && entity.instanceWorldAabb) {
          const sphereOk = sphereIntersectsFrustumExt(entity.instanceWorldSphere.center, entity.instanceWorldSphere.radius, this.frustumPlanes as any);
          if (sphereOk) {
            entity.visible = aabbIntersectsFrustum(entity.instanceWorldAabb.min, entity.instanceWorldAabb.max, this.frustumPlanes as any);
          } else {
            entity.visible = false;
          }
        } else {
          const modelMatrix = composeModelMatrix(entity.descriptor.transform);
          const [worldCenter, worldRadius] = transformSphereExt(modelMatrix, entity.objectSphere.center, entity.objectSphere.radius);
          const sphereOk = sphereIntersectsFrustumExt(worldCenter, worldRadius, this.frustumPlanes as any);
          if (sphereOk) {
            const [worldMin, worldMax] = transformAabbExt(modelMatrix, entity.objectAabb.min, entity.objectAabb.max);
            entity.visible = aabbIntersectsFrustum(worldMin, worldMax, this.frustumPlanes as any);
          } else {
            entity.visible = false;
          }
        }
      } else {
        entity.visible = true;
      }
      if (entity.visible) {
        this.cullVisible += 1;
        writeEntityUniforms(this.context, entity as any, queue, resolveMaterial as any);
      } else {
        this.cullCulled += 1;
      }
    }
  }

  getRenderables(): Iterable<RenderEntity> {
    return Array.from(this.entities.values()).filter((e) => e.visible);
  }

  getCullingStats(): { visible: number; culled: number } {
    return { visible: this.cullVisible, culled: this.cullCulled };
  }

  setInstances(
    entityId: string,
    instances: Array<{
      transform: TransformData;
      material?: MaterialDescriptor;
      color?: [number, number, number];
    }>
  ) {
    const entity = this.entities.get(entityId);
    if (!entity) return;
    const instanceCount = instances.length;
    if (instanceCount === 0) {
      if (entity.instanceBuffer) {
        entity.instanceBuffer.destroy();
        entity.instanceBuffer = undefined;
      }
      entity.instanceCount = 0;
      entity.instanceBufferCapacityBytes = undefined;
      // Clear instanced world-space aggregate bounds; retain model-space object bounds
      entity.instanceWorldAabb = undefined;
      entity.instanceWorldSphere = undefined;
      entity.instanceTransforms = undefined;
      return;
    }

    // Build interleaved per-instance data (11 vec4 = 44 floats per instance)
    // Layout matches instanced.wgsl VertexInput locations 3..13
    const floatsPerInstance = 44;
    const data = new Float32Array(instanceCount * floatsPerInstance);
    // Aggregate world-space bounding box across instance spheres
    let aggMin: [number, number, number] = [Infinity, Infinity, Infinity];
    let aggMax: [number, number, number] = [-Infinity, -Infinity, -Infinity];

    for (let i = 0; i < instanceCount; i++) {
      const base = i * floatsPerInstance;
      const inst = instances[i];
      const model = composeModelMatrix(inst.transform);
      const normal3 = mat3.create();
      mat3.normalFromMat4(normal3, model);
      const normal4 = normalMatrixToMat4(normal3);

      // Write model (16 floats)
      data.set(model, base + 0);
      // Write normal (16 floats)
      data.set(normal4, base + 16);

      // Resolve material for this instance (override entity defaults if provided)
      const mat = resolveMaterial({
        ...entity.descriptor,
        color: inst.color ?? entity.descriptor.color,
        material: inst.material ?? entity.descriptor.material,
      } as SceneEntityDescriptor);
      // baseColor
      data.set(mat.baseColor, base + 32);
      // materialParams
      data.set([mat.metallic, mat.roughness, mat.ambientOcclusion, 0], base + 36);
      // emissive
      data.set([mat.emissiveColor[0], mat.emissiveColor[1], mat.emissiveColor[2], 0], base + 40);

      // Update aggregate bounds using per-instance world sphere of the object sphere
      const [wc, wr] = transformSphere(model, entity.objectSphere.center, entity.objectSphere.radius);
      const min: [number, number, number] = [wc[0] - wr, wc[1] - wr, wc[2] - wr];
      const max: [number, number, number] = [wc[0] + wr, wc[1] + wr, wc[2] + wr];
      if (min[0] < aggMin[0]) aggMin[0] = min[0]; if (min[1] < aggMin[1]) aggMin[1] = min[1]; if (min[2] < aggMin[2]) aggMin[2] = min[2];
      if (max[0] > aggMax[0]) aggMax[0] = max[0]; if (max[1] > aggMax[1]) aggMax[1] = max[1]; if (max[2] > aggMax[2]) aggMax[2] = max[2];
    }

    // (Re)allocate instance buffer if needed
    const requiredBytes = data.byteLength;
    if (!entity.instanceBuffer || (entity.instanceBufferCapacityBytes ?? 0) !== requiredBytes) {
      if (entity.instanceBuffer) entity.instanceBuffer.destroy();
      entity.instanceBuffer = this.context.device.createBuffer({ size: requiredBytes, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      entity.instanceBufferCapacityBytes = requiredBytes;
    }
    this.context.device.queue.writeBuffer(entity.instanceBuffer!, 0, data);
    entity.instanceCount = instanceCount;
    entity.instanceTransforms = instances.map((i) => cloneTransform(i.transform));

    // Store aggregate bounds for instanced draws in WORLD space
    entity.instanceWorldAabb = { min: aggMin, max: aggMax };
    entity.instanceWorldSphere = computeSphereFromAabb(entity.instanceWorldAabb);
  }

  private async addEntity(descriptor: SceneEntityDescriptor, assetBaseUrl?: string) {
    const geometry = await this.resolveGeometry(descriptor, assetBaseUrl);
    const objectAabb = computeAabbFromInterleavedVertices(geometry.vertices);
    const objectSphere = computeSphereFromAabb(objectAabb);

    const vertexBuffer = this.context.device.createBuffer({
      size: geometry.vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true,
    });
    new Float32Array(vertexBuffer.getMappedRange()).set(geometry.vertices);
    vertexBuffer.unmap();

    const indexBuffer = this.context.device.createBuffer({
      size: geometry.indices.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true,
    });
    if (geometry.indices instanceof Uint32Array) {
      new Uint32Array(indexBuffer.getMappedRange()).set(geometry.indices);
    } else {
      new Uint16Array(indexBuffer.getMappedRange()).set(geometry.indices);
    }
    indexBuffer.unmap();

    // Prefer shared ring buffer if provided by Engine via context
    const allocator = this.context.objectUniformAllocator;
    const usingRing = !!allocator;
    const uniformBuffer = usingRing ? undefined : this.context.device.createBuffer({ size: UNIFORM_BUFFER_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const uniformOffsetBytes = usingRing ? allocator!.getOffsetBytes(allocator!.allocateSlot()) : 0;
    const ringBuffer = usingRing ? allocator!.getBuffer() : (uniformBuffer as GPUBuffer);

    const bindGroup = this.context.device.createBindGroup({
      layout: this.context.bindGroupLayout,
      entries: [
        usingRing
          ? { binding: 0, resource: { buffer: ringBuffer, offset: uniformOffsetBytes, size: UNIFORM_BUFFER_SIZE } }
          : { binding: 0, resource: { buffer: ringBuffer } },
      ],
    });

    const entity: RenderEntity = {
      descriptor: cloneDescriptor(descriptor),
      vertexBuffer,
      indexBuffer,
      indexFormat: geometry.indexFormat,
      indexCount: geometry.indices.length,
      uniformBuffer: uniformBuffer as GPUBuffer,
      uniformOffsetBytes: usingRing ? uniformOffsetBytes : undefined,
      bindGroup,
      compiledScript: compileScript(descriptor.script),
      objectAabb,
      objectSphere,
      visible: true,
    };

    this.entities.set(descriptor.id, entity);

  }

  private async resolveGeometry(
    descriptor: SceneEntityDescriptor,
    assetBaseUrl?: string
  ): Promise<MeshGeometry> {
    if (descriptor.mesh?.uri) {
      const url = resolveAssetUrl(assetBaseUrl, descriptor.mesh.uri);
      const cacheKey = geometryCacheKey(descriptor.mesh, url);
      const cached = this.meshGeometryCache.get(cacheKey);
      if (cached) {
        return cached;
      }
      try {
        const geometry = await this.loadMeshGeometry(url);
        this.meshGeometryCache.set(cacheKey, geometry);
        return geometry;
      } catch (error) {
        const resolvedError = error instanceof Error ? error : new Error(String(error));
        console.warn(
          "Failed to load mesh asset, falling back to primitive",
          descriptor.mesh.uri,
          resolvedError
        );
        if (descriptor.mesh) {
          this.hooks?.onAssetLoadFailed?.({
            entityId: descriptor.id,
            mesh: descriptor.mesh,
            error: resolvedError,
          });
        }
      }
    }
    return geometryFor(descriptor.primitive);
  }

  private async loadMeshGeometry(url: string): Promise<MeshGeometry> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch mesh asset ${url} (${response.status})`);
    }
    const data = (await response.json()) as MeshAssetData;
    return createGeometryFromAsset(data);
  }

  // Public API: scene controls
  setFrustumCullingEnabled(enabled: boolean) {
    this.frustumCullingEnabled = !!enabled;
  }

  isFrustumCullingEnabled(): boolean {
    return this.frustumCullingEnabled;
  }

  // Public API: dynamic entity management
  async addEntityDynamic(descriptor: SceneEntityDescriptor): Promise<void> {
    await this.addEntity(descriptor, this.assetBaseUrl);
  }

  removeEntity(entityId: string): void {
    const entity = this.entities.get(entityId);
    if (!entity) return;
      entity.vertexBuffer.destroy();
      entity.indexBuffer.destroy();
      try { entity.uniformBuffer?.destroy(); } catch {}
    if (entity.instanceBuffer) entity.instanceBuffer.destroy();
    this.entities.delete(entityId);
  }

  // Minimal transform mutator used by physics sync
  setEntityTransform(entityId: string, t: { position?: TransformData["position"]; rotation?: TransformData["rotation"]; scale?: TransformData["scale"] }) {
    const entity = this.entities.get(entityId);
    if (!entity) return;
    if (t.position) entity.descriptor.transform.position = [...t.position] as any;
    if (t.rotation) entity.descriptor.transform.rotation = [...t.rotation] as any;
    if (t.scale) entity.descriptor.transform.scale = [...t.scale] as any;
  }

  getEntityById(entityId: string): RenderEntity | undefined {
    return this.entities.get(entityId);
  }

  async updateEntity(entityId: string, options: UpdateEntityOptions): Promise<void> {
    const entity = this.entities.get(entityId);
    if (!entity) return;

    const d = entity.descriptor;
    if (options.transform) {
      if (options.transform.position) d.transform.position = [...options.transform.position] as any;
      if (options.transform.rotation) d.transform.rotation = [...options.transform.rotation] as any;
      if (options.transform.scale) d.transform.scale = [...options.transform.scale] as any;
    }
    if (options.color) {
      d.color = [...options.color];
    }
    if (options.material !== undefined) {
      d.material = options.material == null ? undefined : { ...options.material };
    }
    let needRebuild = false;
    if (options.primitive !== undefined) {
      d.primitive = options.primitive;
      if (options.primitive) d.mesh = undefined;
      needRebuild = true;
    }
    if (options.mesh !== undefined) {
      d.mesh = options.mesh == null ? undefined : { ...options.mesh };
      needRebuild = true;
    }
    if (options.script !== undefined) {
      d.script = options.script;
      entity.compiledScript = compileScript(d.script);
    }

    if (needRebuild) {
      const geometry = await this.resolveGeometry(d, this.assetBaseUrl);
      const newVB = this.context.device.createBuffer({ size: geometry.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
      new Float32Array(newVB.getMappedRange()).set(geometry.vertices);
      newVB.unmap();
      const typedIdx = geometry.indices;
      const newIB = this.context.device.createBuffer({ size: typedIdx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
      if (typedIdx instanceof Uint32Array) new Uint32Array(newIB.getMappedRange()).set(typedIdx); else new Uint16Array(newIB.getMappedRange()).set(typedIdx as Uint16Array);
      newIB.unmap();
      entity.vertexBuffer.destroy();
      entity.indexBuffer.destroy();
      entity.vertexBuffer = newVB;
      entity.indexBuffer = newIB;
      entity.indexFormat = geometry.indexFormat;
      entity.indexCount = geometry.indices.length;
      const objectAabb = computeAabbFromInterleavedVertices(geometry.vertices);
      entity.objectAabb = objectAabb;
      entity.objectSphere = computeSphereFromAabb(objectAabb);
      // If there are instanced transforms, recompute aggregate WORLD bounds using updated object sphere
      if (entity.instanceBuffer && entity.instanceCount && entity.instanceTransforms && entity.instanceTransforms.length > 0) {
        let aggMin: [number, number, number] = [Infinity, Infinity, Infinity];
        let aggMax: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < entity.instanceTransforms.length; i++) {
          const model = composeModelMatrix(entity.instanceTransforms[i]);
          const [wc, wr] = transformSphere(model, entity.objectSphere.center, entity.objectSphere.radius);
          const min: [number, number, number] = [wc[0] - wr, wc[1] - wr, wc[2] - wr];
          const max: [number, number, number] = [wc[0] + wr, wc[1] + wr, wc[2] + wr];
          if (min[0] < aggMin[0]) aggMin[0] = min[0]; if (min[1] < aggMin[1]) aggMin[1] = min[1]; if (min[2] < aggMin[2]) aggMin[2] = min[2];
          if (max[0] > aggMax[0]) aggMax[0] = max[0]; if (max[1] > aggMax[1]) aggMax[1] = max[1]; if (max[2] > aggMax[2]) aggMax[2] = max[2];
        }
        entity.instanceWorldAabb = { min: aggMin, max: aggMax };
        entity.instanceWorldSphere = computeSphereFromAabb(entity.instanceWorldAabb);
      } else {
        // Non-instanced path already handled by updated object bounds
      }
    }
  }

  serialize(): SerializedScene {
    const entities: SceneEntityDescriptor[] = Array.from(this.entities.values()).map((e) => cloneDescriptor(e.descriptor));
    return { id: this.sceneId, name: this.sceneName, assetBaseUrl: this.assetBaseUrl, entities };
  }

  getWorldBounds(): WorldBounds | null {
    let min: [number, number, number] = [Infinity, Infinity, Infinity];
    let max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    let any = false;
    for (const e of this.entities.values()) {
      const model = composeModelMatrix(e.descriptor.transform);
      const [wmin, wmax] = transformAabb(model, e.objectAabb.min, e.objectAabb.max);
      any = true;
      if (wmin[0] < min[0]) min[0] = wmin[0]; if (wmin[1] < min[1]) min[1] = wmin[1]; if (wmin[2] < min[2]) min[2] = wmin[2];
      if (wmax[0] > max[0]) max[0] = wmax[0]; if (wmax[1] > max[1]) max[1] = wmax[1]; if (wmax[2] > max[2]) max[2] = wmax[2];
    }
    return any ? { min, max } : null;
  }

  getEntityWorldBounds(entityId: string): WorldBounds | null {
    const e = this.entities.get(entityId);
    if (!e) return null;
    const model = composeModelMatrix(e.descriptor.transform);
    const [wmin, wmax] = transformAabb(model, e.objectAabb.min, e.objectAabb.max);
    return { min: wmin, max: wmax };
  }
}

function compileScript(source: string | undefined): ((deltaTime: number, host: ScriptHostEntity) => void) | undefined {
  if (!source?.trim()) {
    return undefined;
  }
  try {
    const sanitized = source.replace(/export\s+function\s+/g, "function ");
    const factory = new Function(
      `${sanitized}; return typeof onUpdate === \"function\" ? onUpdate : undefined;`
    );
    const fn = factory();
    if (typeof fn === "function") {
      return (deltaTime: number, host: ScriptHostEntity) => {
        try {
          fn(deltaTime, host);
        } catch (error) {
          console.warn("Script execution error", error);
        }
      };
    }
  } catch (error) {
    console.warn("Failed to compile script", error);
  }
  return undefined;
}

export type { RenderEntity };

// New public APIs for dynamic scene management and utilities
export interface WorldBounds { min: [number, number, number]; max: [number, number, number] }

export interface UpdateEntityOptions {
  transform?: Partial<TransformData> & { position?: TransformData["position"]; rotation?: TransformData["rotation"]; scale?: TransformData["scale"]; };
  color?: [number, number, number];
  material?: MaterialDescriptor | null;
  primitive?: PrimitiveType;
  mesh?: MeshReference | null;
  script?: string | undefined;
}

export interface SerializedScene {
  id?: string;
  name?: string;
  assetBaseUrl?: string;
  entities: SceneEntityDescriptor[];
}
