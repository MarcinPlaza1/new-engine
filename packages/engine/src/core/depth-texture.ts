export interface DepthTextureState {
  texture: GPUTexture;
  width: number;
  height: number;
}

export function recreateDepthTexture(
  device: GPUDevice,
  prev: GPUTexture | null,
  width: number,
  height: number,
  sampleCount: number = 1,
  format: GPUTextureFormat = "depth24plus"
): DepthTextureState {
  if (prev) {
    try { prev.destroy(); } catch {}
  }
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const texture = device.createTexture({
    size: { width: w, height: h },
    format,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
    sampleCount,
  });
  return { texture, width: w, height: h };
}


