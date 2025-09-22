import type { ObjectUniformAllocator } from "./core/object-uniform-allocator";

export interface EngineContext {
  device: GPUDevice;
  bindGroupLayout: GPUBindGroupLayout;
  instancedBindGroupLayout?: GPUBindGroupLayout;
  // Optional: when provided, Scene will use the shared ring buffer with offsets instead of per-entity buffers
  objectUniformAllocator?: ObjectUniformAllocator;
}
