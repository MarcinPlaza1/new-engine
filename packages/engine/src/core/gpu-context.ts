export function configureCanvasContext(
  context: GPUCanvasContext,
  device: GPUDevice,
  format: GPUTextureFormat,
  alphaMode: GPUCanvasAlphaMode = "opaque"
): { width: number; height: number } {
  const canvas = context.canvas as HTMLCanvasElement;
  context.configure({
    device,
    format,
    alphaMode,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const dpr = (typeof window !== "undefined" && (window as any).devicePixelRatio) || 1;
  canvas.width = canvas.clientWidth * dpr;
  canvas.height = canvas.clientHeight * dpr;
  return { width: canvas.width, height: canvas.height };
}


