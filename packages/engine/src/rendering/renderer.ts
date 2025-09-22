export interface Drawable {
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexFormat: GPUIndexFormat;
  indexCount: number;
  bindGroup: GPUBindGroup;
  uniformOffset?: number;
  block?: [number, number, number];
}

export interface RendererBindings {
  basePipeline: GPURenderPipeline;
  baseSceneBindGroup: GPUBindGroup;
  styleBindGroup: GPUBindGroup;
  terrainBindGroup: GPUBindGroup;
  debugBindGroup: GPUBindGroup;
}

export function drawCoarse(
  pass: GPURenderPassEncoder,
  objects: Drawable[],
  bindings: RendererBindings,
  writeUniformsAt?: (offset: number, block: [number, number, number]) => void
): number {
  let drawCalls = 0;
  for (const r of objects) {
    if (r.uniformOffset != null && writeUniformsAt) {
      writeUniformsAt(r.uniformOffset, [0, 0, 0]);
    }
    pass.setPipeline(bindings.basePipeline);
    pass.setBindGroup(0, bindings.baseSceneBindGroup);
    pass.setBindGroup(2, bindings.styleBindGroup);
    pass.setBindGroup(4, bindings.terrainBindGroup);
    pass.setBindGroup(3, bindings.debugBindGroup);
    pass.setVertexBuffer(0, r.vertexBuffer);
    pass.setIndexBuffer(r.indexBuffer, r.indexFormat);
    pass.setBindGroup(1, r.bindGroup);
    pass.drawIndexed(r.indexCount, 1, 0, 0, 0);
    drawCalls += 1;
  }
  return drawCalls;
}

export function drawMicro(
  pass: GPURenderPassEncoder,
  objects: Drawable[],
  bindings: RendererBindings,
  writeUniformsAt?: (offset: number, block: [number, number, number]) => void
): number {
  let drawCalls = 0;
  for (const r of objects) {
    if (r.uniformOffset != null && r.block && writeUniformsAt) {
      writeUniformsAt(r.uniformOffset, r.block);
    }
    pass.setPipeline(bindings.basePipeline);
    pass.setBindGroup(0, bindings.baseSceneBindGroup);
    pass.setBindGroup(2, bindings.styleBindGroup);
    pass.setBindGroup(4, bindings.terrainBindGroup);
    pass.setBindGroup(3, bindings.debugBindGroup);
    pass.setVertexBuffer(0, r.vertexBuffer);
    pass.setIndexBuffer(r.indexBuffer, r.indexFormat);
    pass.setBindGroup(1, r.bindGroup);
    pass.drawIndexed(r.indexCount, 1, 0, 0, 0);
    drawCalls += 1;
  }
  return drawCalls;
}


