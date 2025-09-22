import { createOverlayPipeline, createGridPipeline } from "../pipelines/overlay-pipeline";

// Lightweight types for reuse outside Engine
export interface OverlayResources {
  overlayPipeline: GPURenderPipeline;
  overlayVertexBuffer: GPUBuffer;
  overlayIndexBuffer: GPUBuffer;
  overlayIndexCount: number;
  overlayMvpBuffer: GPUBuffer;
  overlayColorBuffer: GPUBuffer;
  overlayBindGroup: GPUBindGroup;
}

export interface GridResources {
  gridPipeline: GPURenderPipeline;
  gridVertexBuffer: GPUBuffer;
  gridVertexCount: number;
  gridMvpBuffer: GPUBuffer;
  gridColorBuffer: GPUBuffer;
  gridBindGroup: GPUBindGroup;
}

export type CreateOverlayResourcesFn = (
  device: GPUDevice,
  format: GPUTextureFormat,
  overlayShaderCode: string,
  sampleCount: number,
  initialColor: [number, number, number, number]
) => OverlayResources;

export type CreateGridResourcesFn = (
  device: GPUDevice,
  format: GPUTextureFormat,
  gridShaderCode: string,
  sampleCount: number,
  gridVertices: Float32Array,
  initialColor: [number, number, number, number]
) => GridResources;

export function createOverlayResources(
  device: GPUDevice,
  format: GPUTextureFormat,
  overlayShaderCode: string,
  sampleCount: number,
  initialColor: [number, number, number, number]
): OverlayResources {
  const overlayModule = device.createShaderModule({ code: overlayShaderCode });
  const overlayPipeline = createOverlayPipeline(device, format, overlayModule, sampleCount);

  // Unit cube buffers for overlay
  const positions = new Float32Array([
    -0.5, -0.5, -0.5,
    0.5, -0.5, -0.5,
    0.5,  0.5, -0.5,
    -0.5,  0.5, -0.5,
    -0.5, -0.5,  0.5,
    0.5, -0.5,  0.5,
    0.5,  0.5,  0.5,
    -0.5,  0.5,  0.5,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    0, 4, 7, 0, 7, 3,
    1, 5, 6, 1, 6, 2,
    3, 2, 6, 3, 6, 7,
    4, 5, 1, 4, 1, 0,
  ]);
  const overlayVertexBuffer = device.createBuffer({ size: positions.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
  new Float32Array(overlayVertexBuffer.getMappedRange()).set(positions);
  overlayVertexBuffer.unmap();
  const overlayIndexBuffer = device.createBuffer({ size: indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
  new Uint16Array(overlayIndexBuffer.getMappedRange()).set(indices);
  overlayIndexBuffer.unmap();
  const overlayIndexCount = indices.length;
  const overlayMvpBuffer = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const overlayColorBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const overlayBindGroup = device.createBindGroup({
    layout: overlayPipeline.getBindGroupLayout(1),
    entries: [
      { binding: 0, resource: { buffer: overlayMvpBuffer } },
      { binding: 1, resource: { buffer: overlayColorBuffer } },
    ],
  });
  device.queue.writeBuffer(overlayColorBuffer, 0, new Float32Array(initialColor));

  return {
    overlayPipeline,
    overlayVertexBuffer,
    overlayIndexBuffer,
    overlayIndexCount,
    overlayMvpBuffer,
    overlayColorBuffer,
    overlayBindGroup,
  };
}

export function createGridResources(
  device: GPUDevice,
  format: GPUTextureFormat,
  gridShaderCode: string,
  sampleCount: number,
  gridVertices: Float32Array,
  initialColor: [number, number, number, number]
): GridResources {
  const gridModule = device.createShaderModule({ code: gridShaderCode });
  const gridPipeline = createGridPipeline(device, format, gridModule, sampleCount);
  const gridVertexBuffer = device.createBuffer({ size: gridVertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
  new Float32Array(gridVertexBuffer.getMappedRange()).set(gridVertices);
  gridVertexBuffer.unmap();
  const gridVertexCount = gridVertices.length / 3;
  const gridMvpBuffer = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const gridColorBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const gridBindGroup = device.createBindGroup({ layout: gridPipeline.getBindGroupLayout(1), entries: [ { binding: 0, resource: { buffer: gridMvpBuffer } }, { binding: 1, resource: { buffer: gridColorBuffer } } ] });
  device.queue.writeBuffer(gridColorBuffer, 0, new Float32Array(initialColor));
  return {
    gridPipeline,
    gridVertexBuffer,
    gridVertexCount,
    gridMvpBuffer,
    gridColorBuffer,
    gridBindGroup,
  };
}


