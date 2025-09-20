export type StyleConfig = {
  ambientTop: [number, number, number];
  ambientBottom: [number, number, number];
  rimColor: [number, number, number, number];
  toonSteps: number;
  rimMix: number;
  ambientOffset: number;
  ambientHeight: number;
};

export const defaultStyleConfig: StyleConfig = {
  ambientTop: [0.65, 0.75, 0.95],
  ambientBottom: [0.05, 0.07, 0.10],
  rimColor: [0.75, 0.85, 1.0, 0.35],
  toonSteps: 4,
  rimMix: 0.6,
  ambientOffset: 2.0,
  ambientHeight: 8.0,
};

export function writeStyleBuffer(queue: GPUQueue, buffer: GPUBuffer, config: StyleConfig) {
  const u = new Float32Array(16);
  u[0] = config.ambientTop[0]; u[1] = config.ambientTop[1]; u[2] = config.ambientTop[2]; u[3] = 0;
  u[4] = config.ambientBottom[0]; u[5] = config.ambientBottom[1]; u[6] = config.ambientBottom[2]; u[7] = 0;
  u[8] = config.rimColor[0]; u[9] = config.rimColor[1]; u[10] = config.rimColor[2]; u[11] = config.rimColor[3];
  u[12] = config.toonSteps; u[13] = config.rimMix; u[14] = config.ambientOffset; u[15] = config.ambientHeight;
  queue.writeBuffer(buffer, 0, u.buffer, 0, u.byteLength);
}


