import type { MeshReference } from "./scene";

export interface EngineMetrics {
  fps: number;
  frameTime: number;
  drawCalls: number;
  drawMainMs?: number;
  overlayMs?: number;
  microMeshBuildMs?: number;
  microUploadMs?: number;
  cullingVisible?: number;
  cullingCulled?: number;
}

export interface EngineHooks {
  onInitialized?: (info: { device: GPUDevice; format: GPUTextureFormat }) => void;
  onFrame?: (deltaTime: number) => void;
  onResize?: (size: { width: number; height: number }) => void;
  onAssetLoadFailed?: (info: { entityId: string; mesh: MeshReference; error: Error }) => void;
  onCollision?: (info: { a: string; b: string }) => void;
  onCollisionStart?: (info: { a: string; b: string }) => void;
  onCollisionEnd?: (info: { a: string; b: string }) => void;
}
