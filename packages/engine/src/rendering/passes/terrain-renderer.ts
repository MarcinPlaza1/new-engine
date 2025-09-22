import type { RenderEntity } from "../../scene";

export class TerrainRenderer {
  private basePipeline: GPURenderPipeline;
  private instancedPipeline: GPURenderPipeline;
  private baseSceneBindGroup: GPUBindGroup;
  private instancedSceneBindGroup: GPUBindGroup;
  private styleBindGroup: GPUBindGroup;
  private terrainBindGroup: GPUBindGroup;
  private debugBindGroup: GPUBindGroup;

  constructor(params: {
    device: GPUDevice;
    basePipeline: GPURenderPipeline;
    instancedPipeline: GPURenderPipeline;
    baseSceneBindGroup: GPUBindGroup;
    instancedSceneBindGroup: GPUBindGroup;
    styleBindGroup: GPUBindGroup;
    terrainBindGroup: GPUBindGroup;
    debugBindGroup: GPUBindGroup;
  }) {
    this.basePipeline = params.basePipeline;
    this.instancedPipeline = params.instancedPipeline;
    this.baseSceneBindGroup = params.baseSceneBindGroup;
    this.instancedSceneBindGroup = params.instancedSceneBindGroup;
    this.styleBindGroup = params.styleBindGroup;
    this.terrainBindGroup = params.terrainBindGroup;
    this.debugBindGroup = params.debugBindGroup;
  }

  drawSceneEntities(renderPass: GPURenderPassEncoder, entities: Iterable<RenderEntity>): number {
    let drawCalls = 0;
    for (const entity of entities) {
      if ((entity as any).instanceBuffer && (entity as any).instanceCount && (entity as any).instanceCount > 1) {
        renderPass.setPipeline(this.instancedPipeline);
        renderPass.setBindGroup(0, this.instancedSceneBindGroup);
        renderPass.setBindGroup(2, this.styleBindGroup);
        renderPass.setBindGroup(4, this.terrainBindGroup);
        renderPass.setBindGroup(3, this.debugBindGroup);
        renderPass.setVertexBuffer(0, entity.vertexBuffer);
        renderPass.setVertexBuffer(1, (entity as any).instanceBuffer);
        renderPass.setIndexBuffer(entity.indexBuffer, entity.indexFormat);
        renderPass.drawIndexed(entity.indexCount, (entity as any).instanceCount, 0, 0, 0);
      } else {
        renderPass.setPipeline(this.basePipeline);
        renderPass.setBindGroup(0, this.baseSceneBindGroup);
        renderPass.setBindGroup(2, this.styleBindGroup);
        renderPass.setBindGroup(4, this.terrainBindGroup);
        renderPass.setBindGroup(3, this.debugBindGroup);
        renderPass.setVertexBuffer(0, entity.vertexBuffer);
        renderPass.setIndexBuffer(entity.indexBuffer, entity.indexFormat);
        renderPass.setBindGroup(1, entity.bindGroup);
        renderPass.drawIndexed(entity.indexCount, 1, 0, 0, 0);
      }
      drawCalls += 1;
    }
    return drawCalls;
  }
}


