import { createChunk, ensureMicro, setSolid, resolveMicro, type Chunk } from "./world";
import { microIndex } from "./micro-container";

export interface HeightmapOptions {
  size?: number; // chunk dimension (defaults to 32)
  baseHeight?: number; // baseline height in voxels
  amplitude?: number; // amplitude of height variation
  frequency?: number; // frequency of sine/cos waves
  subsurfaceMaterialId?: number; // material id for solid blocks below surface
  surfaceMaterialId?: number; // material id for micro surface details
  offsetX?: number; // world-space X offset of this chunk
  offsetZ?: number; // world-space Z offset of this chunk
}

/**
 * Simple deterministic height function using combined sin/cos ripples.
 * Range roughly [baseHeight - amplitude, baseHeight + amplitude].
 */
export function defaultHeightFn(x: number, z: number, opts: Required<Omit<HeightmapOptions, "size" | "subsurfaceMaterialId" | "surfaceMaterialId" | "offsetX" | "offsetZ">>): number {
  const s = Math.sin((x * opts.frequency) + Math.cos(z * opts.frequency) * 0.5);
  const c = Math.cos((z * opts.frequency) + Math.sin(x * opts.frequency) * 0.5);
  return opts.baseHeight + (s + c) * 0.5 * opts.amplitude;
}

/**
 * Generates a 32^3 (default) chunk with a heightmap terrain and micro details on the surface layer.
 * - Coarse voxels are filled up to floor(height)
 * - The top cell (at y=floor(height)) is a micro block with fractional fill to simulate slopes
 */
export function generateHeightmapChunk(options: HeightmapOptions = {}): Chunk {
  const size = options.size ?? 32;
  const baseHeight = options.baseHeight ?? Math.floor(size * 0.35);
  const amplitude = options.amplitude ?? Math.floor(size * 0.18);
  const frequency = options.frequency ?? (Math.PI * 2) / size;
  const subsurfaceMaterialId = options.subsurfaceMaterialId ?? 2;
  const surfaceMaterialId = options.surfaceMaterialId ?? 3;

  const chunk = createChunk(size);

  // Precompute constants for micro filling
  const MICRO_RES = 8;

  for (let x = 0; x < size; x++) {
    for (let z = 0; z < size; z++) {
      const worldX = (options.offsetX ?? 0) + x;
      const worldZ = (options.offsetZ ?? 0) + z;
      const h = defaultHeightFn(worldX, worldZ, { baseHeight, amplitude, frequency });
      // Coarse part: fill solid up to yCoarse-1
      const yCoarse = Math.max(0, Math.min(size - 1, Math.floor(h)));
      for (let y = 0; y < yCoarse; y++) {
        setSolid(chunk, x, y, z, subsurfaceMaterialId);
      }

      // Micro surface at yCoarse if inside chunk bounds
      if (yCoarse >= 0 && yCoarse < size) {
        // Fractional height within the micro block in [0,1)
        const frac = Math.max(0, Math.min(0.999, h - yCoarse));
        const microHeight = Math.floor(frac * MICRO_RES);
        if (microHeight <= 0) continue; // skip micro allocation when there is no fractional height

        const handle = ensureMicro(chunk, x, yCoarse, z);
        const mc = resolveMicro(chunk, handle)!;

        // Fill a sloped cap: for each micro cell (i,j,k), fill if j <= microHeight with a small radial falloff
        for (let my = 0; my <= microHeight && my < MICRO_RES; my++) {
          const t = microHeight > 0 ? my / microHeight : 0;
          // radius shrinks as we go up to create a rounded mound on top
          const radius = Math.floor((1 - t) * (MICRO_RES / 2));
          for (let mz = 0; mz < MICRO_RES; mz++) {
            for (let mx = 0; mx < MICRO_RES; mx++) {
              const cx = mx - (MICRO_RES / 2 - 0.5);
              const cz = mz - (MICRO_RES / 2 - 0.5);
              const inside = (cx * cx + cz * cz) <= (radius * radius + 0.25);
              if (inside) {
                mc.setCell(microIndex(mx, my, mz), surfaceMaterialId);
              }
            }
          }
        }
      }
    }
  }

  return chunk;
}


