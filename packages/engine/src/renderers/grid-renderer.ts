import { mat4 } from "gl-matrix";

export class GridRenderer {
  private pipeline: GPURenderPipeline;
  private vertexBuffer: GPUBuffer;
  private vertexCount: number;
  private mvpBuffer: GPUBuffer;

  constructor(params: {
    pipeline: GPURenderPipeline;
    vertexBuffer: GPUBuffer;
    vertexCount: number;
    mvpBuffer: GPUBuffer;
    colorBuffer: GPUBuffer;
  }) {
    this.pipeline = params.pipeline;
    this.vertexBuffer = params.vertexBuffer;
    this.vertexCount = params.vertexCount;
    this.mvpBuffer = params.mvpBuffer;
  }

  draw(renderPass: GPURenderPassEncoder, queue: GPUQueue, vp: Float32Array, model: Float32Array, bindGroup: GPUBindGroup): number {
    const mvp = mat4.multiply(mat4.create(), vp as unknown as mat4, model as unknown as mat4) as unknown as Float32Array;
    queue.writeBuffer(this.mvpBuffer, 0, mvp.buffer, 0, 64);
    renderPass.setPipeline(this.pipeline);
    renderPass.setVertexBuffer(0, this.vertexBuffer);
    renderPass.setBindGroup(1, bindGroup);
    renderPass.draw(this.vertexCount, 1, 0, 0);
    return 1;
  }
}


