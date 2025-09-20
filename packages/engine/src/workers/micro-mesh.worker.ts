// A Web Worker that batches micro meshing jobs using @ugc/voxels greedyMeshMicro
import { greedyMeshMicro } from "@ugc/voxels";

// Keep in sync with engine's MICRO_RES
const MICRO_RES = 8;

type Job = {
  block: [number, number, number];
  materials: Uint16Array; // length 512
  neighbors: { nx: Uint16Array; px: Uint16Array; ny: Uint16Array; py: Uint16Array; nz: Uint16Array; pz: Uint16Array };
};

function microIndex(x: number, y: number, z: number) {
  return x + y * MICRO_RES + z * MICRO_RES * MICRO_RES;
}

function buildGeometryFromQuads(quads: any[]) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let baseIndex = 0;
  for (const q of quads) {
    const normal = [0, 0, 0] as [number, number, number];
    normal[q.axis] = q.flip ? 1 : -1;
    const plane = q.d / MICRO_RES - 0.5;
    const u0 = q.x0 / MICRO_RES, v0 = q.y0 / MICRO_RES;
    const u1 = q.x1 / MICRO_RES, v1 = q.y1 / MICRO_RES;
    const corners: Array<[number, number]> = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const verts: Array<[number, number, number]> = [];
    for (const [u, v] of corners) {
      const p: [number, number, number] = [0, 0, 0];
      if (q.axis === 0) { p[0] = plane; p[1] = u - 0.5; p[2] = v - 0.5; }
      else if (q.axis === 1) { p[1] = plane; p[0] = u - 0.5; p[2] = v - 0.5; }
      else { p[2] = plane; p[0] = u - 0.5; p[1] = v - 0.5; }
      verts.push(p);
    }
    for (const p of verts) { positions.push(p[0], p[1], p[2]); normals.push(normal[0], normal[1], normal[2]); }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    if (q.flip) indices.push(baseIndex + 0, baseIndex + 1, baseIndex + 2, baseIndex + 0, baseIndex + 2, baseIndex + 3);
    else indices.push(baseIndex + 0, baseIndex + 2, baseIndex + 1, baseIndex + 0, baseIndex + 3, baseIndex + 2);
    baseIndex += 4;
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  } as const;
}

function processJob(job: Job) {
  const sampler = {
    isFilled: (x: number, y: number, z: number) => job.materials[microIndex(x, y, z)] !== 0,
    materialOf: (x: number, y: number, z: number) => job.materials[microIndex(x, y, z)] ?? 0,
  } as const;
  const neighbors = {
    isNeighborFilled: (x: number, y: number, z: number) => {
      if (x < 0) return job.neighbors.nx[y * MICRO_RES + z] !== 0;
      if (x >= MICRO_RES) return job.neighbors.px[y * MICRO_RES + z] !== 0;
      if (y < 0) return job.neighbors.ny[x * MICRO_RES + z] !== 0;
      if (y >= MICRO_RES) return job.neighbors.py[x * MICRO_RES + z] !== 0;
      if (z < 0) return job.neighbors.nz[x * MICRO_RES + y] !== 0;
      if (z >= MICRO_RES) return job.neighbors.pz[x * MICRO_RES + y] !== 0;
      return false;
    },
    neighborMaterialOf: (x: number, y: number, z: number) => {
      if (x < 0) return job.neighbors.nx[y * MICRO_RES + z] ?? 0;
      if (x >= MICRO_RES) return job.neighbors.px[y * MICRO_RES + z] ?? 0;
      if (y < 0) return job.neighbors.ny[x * MICRO_RES + z] ?? 0;
      if (y >= MICRO_RES) return job.neighbors.py[x * MICRO_RES + z] ?? 0;
      if (z < 0) return job.neighbors.nz[x * MICRO_RES + y] ?? 0;
      if (z >= MICRO_RES) return job.neighbors.pz[x * MICRO_RES + y] ?? 0;
      return 0;
    },
  } as const;
  const quads = greedyMeshMicro(sampler, neighbors);
  return buildGeometryFromQuads(quads);
}

self.addEventListener("message", (e: MessageEvent) => {
  const data = e.data as any;
  if (!data || data.type !== "meshBatch") return;
  const jobs = data.jobs as Job[];
  const results = jobs.map(job => {
    const geo = processJob(job);
    return { block: job.block, ...geo };
  });
  // Transfer typed array buffers back to main thread
  const transfers: ArrayBuffer[] = [];
  for (const r of results) {
    transfers.push(r.positions.buffer, r.normals.buffer, r.uvs.buffer, r.indices.buffer);
  }
  (self as any).postMessage({ type: "meshBatchResult", results }, transfers);
});


