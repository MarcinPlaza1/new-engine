export function createOverlayPipeline(device: GPUDevice, format: GPUTextureFormat, shaderModule: GPUShaderModule, sampleCount: number = 1): GPURenderPipeline {
  return device.createRenderPipeline({
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "vs_main",
      buffers: [ { arrayStride: 12, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x3" } ] } ],
    },
    fragment: {
      module: shaderModule,
      entryPoint: "fs_main",
      targets: [ { format, blend: { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } } } ],
    },
    primitive: { topology: "triangle-list", cullMode: "none" },
    depthStencil: { depthWriteEnabled: false, depthCompare: "less", format: "depth24plus" },
    multisample: { count: sampleCount },
  });
}

export function createGridPipeline(device: GPUDevice, format: GPUTextureFormat, shaderModule: GPUShaderModule, sampleCount: number = 1): GPURenderPipeline {
  return device.createRenderPipeline({
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "vs_main",
      buffers: [ { arrayStride: 12, attributes: [ { shaderLocation: 0, offset: 0, format: "float32x3" } ] } ],
    },
    fragment: {
      module: shaderModule,
      entryPoint: "fs_main",
      targets: [ { format, blend: { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } } } ],
    },
    primitive: { topology: "line-list", cullMode: "none" },
    depthStencil: { depthWriteEnabled: false, depthCompare: "always", format: "depth24plus" },
    multisample: { count: sampleCount },
  });
}


