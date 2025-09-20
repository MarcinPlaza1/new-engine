export interface EngineContext {
  device: GPUDevice;
  bindGroupLayout: GPUBindGroupLayout;
  instancedBindGroupLayout?: GPUBindGroupLayout;
}
