export async function loadBasicShaderSource(): Promise<string> {
  // Redirect basic shader to the new PBR module for consistency
  const m = await import("../shaders/pbr.wgsl?raw");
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

export async function loadGridShaderSource(): Promise<string> {
  const m = await import("../shaders/grid.wgsl?raw");
  return m.default;
}


