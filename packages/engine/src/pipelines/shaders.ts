export async function loadBasicShaderSource(): Promise<string> {
  const m = await import("../shaders/basic.wgsl?raw");
  return m.default;
}

export async function loadOverlayShaderSource(): Promise<string> {
  const m = await import("../shaders/overlay.wgsl?raw");
  return m.default;
}

export async function loadInstancedShaderSource(): Promise<string> {
  const m = await import("../shaders/instanced.wgsl?raw");
  return m.default;
}


