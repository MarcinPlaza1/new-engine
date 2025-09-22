import { recreateDepthTexture } from "../core/depth-texture";

export function ensureTargets(
  device: GPUDevice,
  format: GPUTextureFormat,
  sampleCount: number,
  currentDepth: GPUTexture | null,
  currentMsaaColor: GPUTexture | null,
  width: number,
  height: number
): { depthTexture: GPUTexture; msaaColorTexture: GPUTexture | null; colorWidth: number; colorHeight: number } {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));

  const depth = recreateDepthTexture(device, currentDepth ?? null, w, h, sampleCount);
  let msaaColorTexture: GPUTexture | null = currentMsaaColor;

  if (sampleCount > 1) {
    if (msaaColorTexture) {
      try { msaaColorTexture.destroy(); } catch {}
    }
    msaaColorTexture = device.createTexture({
      size: { width: w, height: h },
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
      sampleCount,
    });
  } else if (msaaColorTexture) {
    try { msaaColorTexture.destroy(); } catch {}
    msaaColorTexture = null;
  }

  return {
    depthTexture: depth.texture,
    msaaColorTexture,
    colorWidth: w,
    colorHeight: h,
  };
}

export function createMainColorAttachment(
  sampleCount: number,
  msaaColorTexture: GPUTexture | null,
  swapView: GPUTextureView,
  clearColor: { r: number; g: number; b: number; a: number },
): GPURenderPassColorAttachment {
  if (sampleCount > 1 && msaaColorTexture) {
    return {
      view: msaaColorTexture.createView(),
      resolveTarget: swapView,
      clearValue: clearColor,
      loadOp: "clear",
      storeOp: "store",
    };
  }
  return {
    view: swapView,
    clearValue: clearColor,
    loadOp: "clear",
    storeOp: "store",
  } as GPURenderPassColorAttachment;
}


