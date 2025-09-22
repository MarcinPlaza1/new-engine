// A Web Worker that batches micro meshing jobs using @ugc/voxels greedyMeshMicro
import { mesh as meshUnified } from "@ugc/voxels";
// meshoptimizer is very small and ESM-compatible; loaded in worker context
let meshopt: any | null = null;
async function getMeshopt() {
  if (meshopt) return meshopt;
  try {
    // @ts-ignore
    meshopt = await import("meshoptimizer");
  } catch {
    meshopt = null;
  }
  return meshopt;
}
let wasm: any | null = null;
async function getWasm() {
  if (wasm) return wasm;
  try {
    // @ts-ignore
    wasm = await import("@ugc/wasm");
  } catch {
    wasm = null;
  }
  return wasm;
}

// Keep in sync with engine's MICRO_RES
const MICRO_RES = 8;

type Job =
  | ({ type?: "micro" } & {
      block: [number, number, number];
      materials: Uint16Array; // length 512
      neighbors: { nx: Uint16Array; px: Uint16Array; ny: Uint16Array; py: Uint16Array; nz: Uint16Array; pz: Uint16Array };
    })
  | ({ type: "coarse" } & {
      block: [number, number, number];
      coarse: { size: number; blocks: Array<{ kind: "air" } | { kind: "solid"; materialId: number } | { kind: "micro"; uniformMaterialId?: number }> };
    });

async function processJob(job: Job, optimize: boolean) {
  const w = await getWasm();
  if (w?.mesh_micro_geometry && (!('type' in job) || job.type !== 'coarse')) {
    const geo = w.mesh_micro_geometry(
      job.materials,
      job.neighbors.nx,
      job.neighbors.px,
      job.neighbors.ny,
      job.neighbors.py,
      job.neighbors.nz,
      job.neighbors.pz,
      MICRO_RES,
    );
    return {
      positions: new Float32Array(geo.positions()),
      normals: new Float32Array(geo.normals()),
      uvs: new Float32Array(geo.uvs()),
      indices: new Uint16Array(geo.indices()),
    } as const;
  }
  const out = ((job as any).type === 'coarse')
    ? meshUnified((job as any).coarse, 'coarse')
    : meshUnified({ materials: (job as any).materials, neighbors: (job as any).neighbors }, 'micro');
  if (!optimize) return out;
  const mo = await getMeshopt();
  if (!mo) return out;
  // Optimize vertex cache and compress index type if possible
  try {
    const indexCount = out.indices.length;
    const indexArray = (out.indices instanceof Uint32Array) ? new Uint32Array(out.indices) : new Uint16Array(out.indices);
    const vertexCount = out.positions.length / 3;
    // Build a trivial remap (meshoptimizer expects raw triangle list indices)
    mo.optimizeVertexCache(indexArray, indexArray, vertexCount);
    // Optionally overdraw could be applied with positions as proxy triangle centroids
    // mo.optimizeOverdraw(indexArray, indexArray, out.positions, vertexCount, 12, 1.05);
    // Compact indices to 16-bit if possible
    const maxIndex = (() => { let m = 0; for (let i = 0; i < indexArray.length; i++) m = Math.max(m, indexArray[i]); return m; })();
    const compacted = maxIndex < 65535 ? new Uint16Array(indexArray) : indexArray;
    return { ...out, indices: compacted } as typeof out;
  } catch {
    return out;
  }
}

self.addEventListener("message", async (e: MessageEvent) => {
  const data = e.data as any;
  if (!data || data.type !== "meshBatch") return;
  const jobs = data.jobs as Job[];
  const optimize = !!data.options?.optimize;
  const results = [] as any[];
  for (const job of jobs) {
    const geo = await processJob(job, optimize);
    results.push({ block: job.block, ...geo });
  }
  // Transfer typed array buffers back to main thread
  const transfers: ArrayBuffer[] = [];
  for (const r of results) {
    transfers.push(r.positions.buffer, r.normals.buffer, r.uvs.buffer, r.indices.buffer);
  }
  (self as any).postMessage({ type: "meshBatchResult", results }, transfers);
});


