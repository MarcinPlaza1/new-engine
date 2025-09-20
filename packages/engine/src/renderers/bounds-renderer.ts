export class BoundsRenderer {
  private pipeline: GPURenderPipeline;
  private vertexBuffer: GPUBuffer | null;
  private vertexCount: number;
  private mvpBuffer: GPUBuffer;

  constructor(params: {
    pipeline: GPURenderPipeline;
    vertexBuffer: GPUBuffer | null;
    vertexCount: number;
    mvpBuffer: GPUBuffer;
    colorBuffer: GPUBuffer;
  }) {
    this.pipeline = params.pipeline;
    this.vertexBuffer = params.vertexBuffer;
    this.vertexCount = params.vertexCount;
    this.mvpBuffer = params.mvpBuffer;
  }

  draw(renderPass: GPURenderPassEncoder, queue: GPUQueue, bindGroup: GPUBindGroup): number {
    if (!this.vertexBuffer) return 0;
    renderPass.setPipeline(this.pipeline);
    renderPass.setVertexBuffer(0, this.vertexBuffer);
    renderPass.setBindGroup(1, bindGroup);
    renderPass.draw(this.vertexCount, 1, 0, 0);
    return 1;
  }
}


