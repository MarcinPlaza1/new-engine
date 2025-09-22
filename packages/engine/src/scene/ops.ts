import { mat3, mat4 } from "gl-matrix";
import type { EngineContext } from "../context";
import type { TransformData } from "@ugc/types";

export type Plane = [number, number, number, number];

export interface RenderEntityLike {
  descriptor: { transform: TransformData; color?: [number, number, number]; material?: any };
  uniformBuffer?: GPUBuffer;
  uniformOffsetBytes?: number;
  objectAabb: { min: [number, number, number]; max: [number, number, number] };
  objectSphere: { center: [number, number, number]; radius: number };
  instanceBuffer?: GPUBuffer;
  instanceCount?: number;
  instanceWorldAabb?: { min: [number, number, number]; max: [number, number, number] };
  instanceWorldSphere?: { center: [number, number, number]; radius: number };
  visible: boolean;
}

export function composeModelMatrix(transform: TransformData): mat4 {
  const model = mat4.create();
  mat4.translate(model, model, transform.position);
  mat4.rotateX(model, model, transform.rotation[0]);
  mat4.rotateY(model, model, transform.rotation[1]);
  mat4.rotateZ(model, model, transform.rotation[2]);
  mat4.scale(model, model, transform.scale);
  return model;
}

export function normalMatrixToMat4(matrix3: mat3): Float32Array {
  return new Float32Array([
    matrix3[0], matrix3[1], matrix3[2], 0,
    matrix3[3], matrix3[4], matrix3[5], 0,
    matrix3[6], matrix3[7], matrix3[8], 0,
    0, 0, 0, 1,
  ]);
}

export function extractFrustumPlanes(vp: mat4): Plane[] {
  const planes: Plane[] = [];
  const m = vp as unknown as number[];
  planes.push([m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]]);
  planes.push([m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]]);
  planes.push([m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]]);
  planes.push([m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]]);
  planes.push([m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]]);
  planes.push([m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]]);
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const invLen = 1 / (Math.hypot(p[0], p[1], p[2]) || 1);
    planes[i] = [p[0] * invLen, p[1] * invLen, p[2] * invLen, p[3] * invLen];
  }
  return planes;
}

export function transformAabb(model: mat4, min: [number, number, number], max: [number, number, number]): [[number, number, number], [number, number, number]] {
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

export function computeSphereFromAabb(aabb: { min: [number, number, number]; max: [number, number, number] }): { center: [number, number, number]; radius: number } {
  const cx = (aabb.min[0] + aabb.max[0]) * 0.5;
  const cy = (aabb.min[1] + aabb.max[1]) * 0.5;
  const cz = (aabb.min[2] + aabb.max[2]) * 0.5;
  const dx = (aabb.max[0] - aabb.min[0]) * 0.5;
  const dy = (aabb.max[1] - aabb.min[1]) * 0.5;
  const dz = (aabb.max[2] - aabb.min[2]) * 0.5;
  const r = Math.hypot(dx, dy, dz);
  return { center: [cx, cy, cz], radius: r };
}

export function transformSphere(model: mat4, center: [number, number, number], radius: number): [[number, number, number], number] {
  const x = model[0] * center[0] + model[4] * center[1] + model[8] * center[2] + model[12];
  const y = model[1] * center[0] + model[5] * center[1] + model[9] * center[2] + model[13];
  const z = model[2] * center[0] + model[6] * center[1] + model[10] * center[2] + model[14];
  const sx = Math.hypot(model[0], model[1], model[2]);
  const sy = Math.hypot(model[4], model[5], model[6]);
  const sz = Math.hypot(model[8], model[9], model[10]);
  const s = Math.max(sx, sy, sz) || 1;
  return [[x, y, z], radius * s];
}

export function sphereIntersectsFrustum(center: [number, number, number], radius: number, planes: Plane[]): boolean {
  for (const p of planes) {
    const dist = p[0] * center[0] + p[1] * center[1] + p[2] * center[2] + p[3];
    if (dist < -radius) return false;
  }
  return true;
}

export function writeEntityUniforms(
  ctx: EngineContext,
  entity: RenderEntityLike,
  queue: GPUQueue,
  resolveMaterial: (descriptor: any) => {
    baseColor: [number, number, number, number];
    metallic: number; roughness: number; ambientOcclusion: number; emissiveColor: [number, number, number];
  }
) {
  const modelMatrix = composeModelMatrix(entity.descriptor.transform);
  const normalMatrix3 = mat3.create();
  mat3.normalFromMat4(normalMatrix3, modelMatrix);
  const normalMatrix4 = normalMatrixToMat4(normalMatrix3);
  const material = resolveMaterial(entity.descriptor as any);
  const data = new Float32Array(44);
  data.set(modelMatrix, 0);
  data.set(normalMatrix4, 16);
  data.set(material.baseColor, 32);
  data.set([material.metallic, material.roughness, material.ambientOcclusion, 0], 36);
  data.set([material.emissiveColor[0], material.emissiveColor[1], material.emissiveColor[2], 0], 40);
  if ((entity as any).uniformOffsetBytes != null && !(entity as any).uniformBuffer) {
    const allocator = (ctx as any).objectUniformAllocator;
    if (allocator) {
      queue.writeBuffer(allocator.getBuffer(), (entity as any).uniformOffsetBytes, data.buffer, 0, data.byteLength);
      return;
    }
  }
  queue.writeBuffer(entity.uniformBuffer as GPUBuffer, 0, data.buffer, 0, data.byteLength);
}


