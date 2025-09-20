import { VERTEX_BYTE_STRIDE } from "../geometry";

export function createInstancedPipeline(device: GPUDevice, format: GPUTextureFormat, shaderModule: GPUShaderModule, sampleCount: number = 1): GPURenderPipeline {
  return device.createRenderPipeline({
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "vs_main_instanced",
      buffers: [
        { arrayStride: VERTEX_BYTE_STRIDE, attributes: [
          { shaderLocation: 0, offset: 0, format: "float32x3" },
          { shaderLocation: 1, offset: 12, format: "float32x3" },
          { shaderLocation: 2, offset: 24, format: "float32x2" },
        ]},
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
    fragment: { module: shaderModule, entryPoint: "fs_main_instanced", targets: [{ format }] },
    primitive: { topology: "triangle-list", cullMode: "back" },
    depthStencil: { depthWriteEnabled: true, depthCompare: "less", format: "depth24plus" },
    multisample: { count: sampleCount }
  });
}


