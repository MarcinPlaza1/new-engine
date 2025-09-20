import { mat4 } from "gl-matrix";

export function writeSceneUniforms(
  queue: GPUQueue,
  buffer: GPUBuffer,
  cameraPosition: [number, number, number],
  vpMatrix: Float32Array
) {
  // 20 floats layout: viewProj (16) + cameraPos (vec3) + padding
  const sceneData = new Float32Array(20);
  sceneData.set(vpMatrix, 0);
  sceneData[16] = cameraPosition[0];
  sceneData[17] = cameraPosition[1];
  sceneData[18] = cameraPosition[2];
  sceneData[19] = 0;
  queue.writeBuffer(buffer, 0, sceneData.buffer, 0, sceneData.byteLength);
}

export function computeVpMatrix(out: Float32Array, view: Float32Array, proj: Float32Array): Float32Array {
  return mat4.multiply(out as unknown as mat4, proj as unknown as mat4, view as unknown as mat4) as unknown as Float32Array;
}


