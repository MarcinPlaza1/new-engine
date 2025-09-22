import { mat4 } from "gl-matrix";

export function drawOverlayAabb(
  pass: GPURenderPassEncoder,
  device: GPUDevice,
  vp: Float32Array,
  aabb: { min: [number, number, number]; max: [number, number, number] },
  scale: number,
  mvpScratch: Float32Array,
  modelScratch: mat4,
  overlayMvpBuffer: GPUBuffer,
  overlayPipeline: GPURenderPipeline,
  overlayVertexBuffer: GPUBuffer,
  overlayIndexBuffer: GPUBuffer,
  overlayBindGroup: GPUBindGroup,
  overlayIndexCount: number,
  overlayColorMsOut?: { overlayMs?: number }
): number {
  const t0 = performance.now();
  const min = aabb.min;
  const max = aabb.max;
  const sizeX = Math.max(0.0001, (max[0] - min[0] + 1) * scale);
  const sizeY = Math.max(0.0001, (max[1] - min[1] + 1) * scale);
  const sizeZ = Math.max(0.0001, (max[2] - min[2] + 1) * scale);
  const centerX = min[0] + (max[0] - min[0] + 1) * 0.5;
  const centerY = min[1] + (max[1] - min[1] + 1) * 0.5;
  const centerZ = min[2] + (max[2] - min[2] + 1) * 0.5;
  const model = modelScratch;
  mat4.identity(model);
  mat4.translate(model, model, [centerX, centerY, centerZ]);
  mat4.scale(model, model, [sizeX, sizeY, sizeZ]);
  const mvp = mat4.multiply(mvpScratch as unknown as mat4, vp as unknown as mat4, model) as unknown as Float32Array;
  device.queue.writeBuffer(overlayMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
  pass.setPipeline(overlayPipeline);
  pass.setVertexBuffer(0, overlayVertexBuffer);
  pass.setIndexBuffer(overlayIndexBuffer, "uint16");
  pass.setBindGroup(1, overlayBindGroup);
  pass.drawIndexed(overlayIndexCount, 1, 0, 0, 0);
  if (overlayColorMsOut) overlayColorMsOut.overlayMs = performance.now() - t0;
  return 1;
}

export function drawOverlayBlock(
  pass: GPURenderPassEncoder,
  device: GPUDevice,
  vp: Float32Array,
  block: [number, number, number],
  scale: number,
  mvpScratch: Float32Array,
  modelScratch: mat4,
  overlayMvpBuffer: GPUBuffer,
  overlayPipeline: GPURenderPipeline,
  overlayVertexBuffer: GPUBuffer,
  overlayIndexBuffer: GPUBuffer,
  overlayBindGroup: GPUBindGroup,
  overlayIndexCount: number
): number {
  const model = modelScratch;
  mat4.identity(model);
  mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
  mat4.scale(model, model, [scale, scale, scale]);
  const mvp = mat4.multiply(mvpScratch as unknown as mat4, vp as unknown as mat4, model) as unknown as Float32Array;
  device.queue.writeBuffer(overlayMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
  pass.setPipeline(overlayPipeline);
  pass.setVertexBuffer(0, overlayVertexBuffer);
  pass.setIndexBuffer(overlayIndexBuffer, "uint16");
  pass.setBindGroup(1, overlayBindGroup);
  pass.drawIndexed(overlayIndexCount, 1, 0, 0, 0);
  return 1;
}

export function drawMicroGrid(
  pass: GPURenderPassEncoder,
  device: GPUDevice,
  vp: Float32Array,
  block: [number, number, number],
  mvpScratch: Float32Array,
  modelScratch: mat4,
  gridMvpBuffer: GPUBuffer,
  gridPipeline: GPURenderPipeline,
  gridVertexBuffer: GPUBuffer,
  gridBindGroup: GPUBindGroup,
  gridVertexCount: number
): number {
  const model = modelScratch;
  mat4.identity(model);
  mat4.translate(model, model, [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5]);
  const mvp = mat4.multiply(mvpScratch as unknown as mat4, vp as unknown as mat4, model) as unknown as Float32Array;
  device.queue.writeBuffer(gridMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
  pass.setPipeline(gridPipeline);
  pass.setVertexBuffer(0, gridVertexBuffer);
  pass.setBindGroup(1, gridBindGroup);
  pass.draw(gridVertexCount, 1, 0, 0);
  return 1;
}

export function drawMicroCellHighlight(
  pass: GPURenderPassEncoder,
  device: GPUDevice,
  vp: Float32Array,
  microOverlayBlock: [number, number, number],
  cellIndex: number,
  microRes: number,
  scale: number,
  mvpScratch: Float32Array,
  modelScratch: mat4,
  overlayMvpBuffer: GPUBuffer,
  overlayPipeline: GPURenderPipeline,
  overlayVertexBuffer: GPUBuffer,
  overlayIndexBuffer: GPUBuffer,
  overlayBindGroup: GPUBindGroup,
  overlayIndexCount: number,
  overlayColorBuffer: GPUBuffer,
  overlayColorScratch: Float32Array,
  highlightColor: [number, number, number, number],
  restoreColor: [number, number, number, number]
): number {
  const cx = cellIndex % microRes;
  const cy = Math.floor(cellIndex / microRes) % microRes;
  const cz = Math.floor(cellIndex / (microRes * microRes));
  const model = (modelScratch as any) as mat4;
  mat4.identity(model);
  const s = 1 / microRes;
  mat4.translate(model, model, [microOverlayBlock[0] + (cx + 0.5) * s, microOverlayBlock[1] + (cy + 0.5) * s, microOverlayBlock[2] + (cz + 0.5) * s]);
  mat4.scale(model, model, [s * scale, s * scale, s * scale]);
  const mvpCell = mat4.multiply(mvpScratch as unknown as mat4, vp as unknown as mat4, model) as unknown as Float32Array;
  device.queue.writeBuffer(overlayMvpBuffer, 0, (mvpCell as unknown as Float32Array).buffer, 0, 64);
  overlayColorScratch[0] = highlightColor[0];
  overlayColorScratch[1] = highlightColor[1];
  overlayColorScratch[2] = highlightColor[2];
  overlayColorScratch[3] = highlightColor[3];
  device.queue.writeBuffer(overlayColorBuffer, 0, overlayColorScratch.buffer, 0, overlayColorScratch.byteLength);
  pass.setPipeline(overlayPipeline);
  pass.setVertexBuffer(0, overlayVertexBuffer);
  pass.setIndexBuffer(overlayIndexBuffer, "uint16");
  pass.setBindGroup(1, overlayBindGroup);
  pass.drawIndexed(overlayIndexCount, 1, 0, 0, 0);
  overlayColorScratch[0] = restoreColor[0];
  overlayColorScratch[1] = restoreColor[1];
  overlayColorScratch[2] = restoreColor[2];
  overlayColorScratch[3] = restoreColor[3];
  device.queue.writeBuffer(overlayColorBuffer, 0, overlayColorScratch.buffer, 0, overlayColorScratch.byteLength);
  return 1;
}

export function drawChunkBounds(
  pass: GPURenderPassEncoder,
  device: GPUDevice,
  vp: Float32Array,
  mvpScratch: Float32Array,
  modelScratch: mat4,
  gridMvpBuffer: GPUBuffer,
  gridPipeline: GPURenderPipeline,
  boundsVertexBuffer: GPUBuffer,
  gridBindGroup: GPUBindGroup,
  boundsVertexCount: number,
  gridColorBuffer: GPUBuffer,
  overlayColorScratch: Float32Array,
  color: [number, number, number, number]
): number {
  const model = modelScratch;
  mat4.identity(model);
  const mvp = mat4.multiply(mvpScratch as unknown as mat4, vp as unknown as mat4, model) as unknown as Float32Array;
  device.queue.writeBuffer(gridMvpBuffer, 0, (mvp as unknown as Float32Array).buffer, 0, 64);
  device.queue.writeBuffer(gridColorBuffer, 0, new Float32Array(color));
  pass.setPipeline(gridPipeline);
  pass.setVertexBuffer(0, boundsVertexBuffer);
  pass.setBindGroup(1, gridBindGroup);
  pass.draw(boundsVertexCount, 1, 0, 0);
  return 1;
}


