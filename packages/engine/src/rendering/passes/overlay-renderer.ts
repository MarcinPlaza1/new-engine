import { mat4 } from "gl-matrix";

export class OverlayRenderer {
  private pipeline: GPURenderPipeline;
  private vertexBuffer: GPUBuffer;
  private indexBuffer: GPUBuffer;
  private indexCount: number;
  private mvpBuffer: GPUBuffer;
  private colorBuffer: GPUBuffer;

  constructor(params: {
    pipeline: GPURenderPipeline;
    vertexBuffer: GPUBuffer;
    indexBuffer: GPUBuffer;
    indexCount: number;
    mvpBuffer: GPUBuffer;
    colorBuffer: GPUBuffer;
  }) {
    this.pipeline = params.pipeline;
    this.vertexBuffer = params.vertexBuffer;
    this.indexBuffer = params.indexBuffer;
    this.indexCount = params.indexCount;
    this.mvpBuffer = params.mvpBuffer;
    this.colorBuffer = params.colorBuffer;
  }

  drawBlock(renderPass: GPURenderPassEncoder, queue: GPUQueue, vp: Float32Array, model: Float32Array, bindGroup: GPUBindGroup): number {
    const mvp = mat4.multiply(mat4.create(), vp as unknown as mat4, model as unknown as mat4) as unknown as Float32Array;
    queue.writeBuffer(this.mvpBuffer, 0, mvp.buffer, 0, 64);
    renderPass.setPipeline(this.pipeline);
    renderPass.setVertexBuffer(0, this.vertexBuffer);
    renderPass.setIndexBuffer(this.indexBuffer, "uint16");
    renderPass.setBindGroup(1, bindGroup);
    renderPass.drawIndexed(this.indexCount, 1, 0, 0, 0);
    return 1;
  }
}


