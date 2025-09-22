// Chunk generation worker: builds a heightmap-based Chunk off the main thread
// and returns a compact binary via encodeChunk for zero-copy transfer.

import { encodeChunk } from "@ugc/voxels";
import { generateHeightmapChunk } from "@ugc/voxels";

export interface GenerateParams {
  size: number;
  baseHeight: number;
  amplitude: number;
  frequency: number;
}

export function generateHeightmapChunkEncoded(params: GenerateParams): Uint8Array {
  const chunk = generateHeightmapChunk({
    size: params.size,
    baseHeight: params.baseHeight,
    amplitude: params.amplitude,
    frequency: params.frequency,
  } as any);
  return encodeChunk(chunk as any);
}

// Guard runtime worker registration for non-worker test imports
const selfAny: any = (globalThis as any);
if (typeof selfAny?.addEventListener === "function") {
  selfAny.addEventListener("message", (e: MessageEvent) => {
    const data = e.data as any;
    if (!data || data.type !== "genHeightmapChunk") return;
    const id = data.id as number | string | undefined;
    const params: GenerateParams = data.params;
    try {
      const bytes = generateHeightmapChunkEncoded(params);
      const msg = { type: "chunkReady", id, size: params.size, bytes };
      // Transfer underlying buffer to avoid copy
      selfAny.postMessage(msg, [bytes.buffer]);
    } catch (err) {
      selfAny.postMessage({ type: "chunkError", id, error: (err instanceof Error ? err.message : String(err)) });
    }
  });
}


