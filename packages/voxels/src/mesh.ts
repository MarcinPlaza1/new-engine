type MaterialId = number;

import { greedyMeshMicro } from "./meshing";
import { greedyMeshCoarse, type CoarseChunk } from "./meshing-coarse";

export type MeshGeometry = {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
};

export interface MicroNeighborPlanes {
  nx: Uint16Array; px: Uint16Array; ny: Uint16Array; py: Uint16Array; nz: Uint16Array; pz: Uint16Array;
}

export type MeshStrategy = "micro" | "coarse";

export type MicroMeshInput = {
  materials: Uint16Array; // length 512 for 8^3
  neighbors?: MicroNeighborPlanes; // optional; treated as empty if omitted
};

export function mesh(input: MicroMeshInput, strategy: "micro"): MeshGeometry;
export function mesh(input: CoarseChunk, strategy: "coarse"): MeshGeometry;
export function mesh(input: MicroMeshInput | CoarseChunk, strategy: MeshStrategy): MeshGeometry {
  if (strategy === "micro") {
    const data = input as MicroMeshInput;
    const MICRO_RES = 8;
    const microIndex = (x: number, y: number, z: number) => x + y * MICRO_RES + z * MICRO_RES * MICRO_RES;
    const sampler = {
      isFilled: (x: number, y: number, z: number) => data.materials[microIndex(x, y, z)] !== 0,
      materialOf: (x: number, y: number, z: number) => data.materials[microIndex(x, y, z)] ?? 0,
    } as const;
    const emptyPlane = new Uint16Array(MICRO_RES * MICRO_RES);
    const nb = data.neighbors ?? { nx: emptyPlane, px: emptyPlane, ny: emptyPlane, py: emptyPlane, nz: emptyPlane, pz: emptyPlane };
    const neighbors = {
      isNeighborFilled: (x: number, y: number, z: number) => {
        if (x < 0) return nb.nx[y * MICRO_RES + z] !== 0;
        if (x >= MICRO_RES) return nb.px[y * MICRO_RES + z] !== 0;
        if (y < 0) return nb.ny[x * MICRO_RES + z] !== 0;
        if (y >= MICRO_RES) return nb.py[x * MICRO_RES + z] !== 0;
        if (z < 0) return nb.nz[x * MICRO_RES + y] !== 0;
        if (z >= MICRO_RES) return nb.pz[x * MICRO_RES + y] !== 0;
        return false;
      },
      neighborMaterialOf: (x: number, y: number, z: number) => {
        if (x < 0) return nb.nx[y * MICRO_RES + z] ?? 0;
        if (x >= MICRO_RES) return nb.px[y * MICRO_RES + z] ?? 0;
        if (y < 0) return nb.ny[x * MICRO_RES + z] ?? 0;
        if (y >= MICRO_RES) return nb.py[x * MICRO_RES + z] ?? 0;
        if (z < 0) return nb.nz[x * MICRO_RES + y] ?? 0;
        if (z >= MICRO_RES) return nb.pz[x * MICRO_RES + y] ?? 0;
        return 0;
      },
    } as const;
    const quads = greedyMeshMicro(sampler as any, neighbors as any);
    return buildMicroGeometryFromQuads(quads);
  } else {
    const chunk = input as CoarseChunk;
    const quads = greedyMeshCoarse(chunk);
    return buildCoarseGeometryFromQuads(quads);
  }
}

function buildMicroGeometryFromQuads(quads: any[]): MeshGeometry {
  const MICRO_RES = 8;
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
    const ao = (q.ao ?? [1,1,1,1]) as [number, number, number, number];
    uvs.push(0, ao[0], 1, ao[1], 1, ao[2], 0, ao[3]);
    if (q.flip) indices.push(baseIndex + 0, baseIndex + 1, baseIndex + 2, baseIndex + 0, baseIndex + 2, baseIndex + 3);
    else indices.push(baseIndex + 0, baseIndex + 2, baseIndex + 1, baseIndex + 0, baseIndex + 3, baseIndex + 2);
    baseIndex += 4;
  }
  smoothNormalsInPlace(positions, normals);
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  } as const;
}

function buildCoarseGeometryFromQuads(quads: any[]): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let base = 0;
  for (const q of quads) {
    const normal = [0, 0, 0] as [number, number, number];
    normal[q.axis] = q.flip ? 1 : -1;
    const plane = q.d - 0.0; // coarse grid in world units
    const corners: Array<[number, number]> = [ [q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1] ];
    const verts: Array<[number, number, number]> = [];
    for (const [u, v] of corners) {
      const p: [number, number, number] = [0, 0, 0];
      if (q.axis === 0) { p[0] = plane; p[1] = u; p[2] = v; }
      else if (q.axis === 1) { p[1] = plane; p[0] = u; p[2] = v; }
      else { p[2] = plane; p[0] = u; p[1] = v; }
      verts.push([p[0] - 0.5, p[1] - 0.5, p[2] - 0.5]);
    }
    for (const p of verts) { positions.push(p[0], p[1], p[2]); normals.push(normal[0], normal[1], normal[2]); }
    const ao = (q.ao ?? [1,1,1,1]) as [number, number, number, number];
    uvs.push(0, ao[0], 1, ao[1], 1, ao[2], 0, ao[3]);
    if (q.flip) indices.push(base+0, base+1, base+2, base+0, base+2, base+3);
    else indices.push(base+0, base+2, base+1, base+0, base+3, base+2);
    base += 4;
  }
  smoothNormalsInPlace(positions, normals);
  const vertexCount = positions.length / 3;
  const IndexArray = vertexCount <= 65535 ? Uint16Array : Uint32Array;
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices: new IndexArray(indices) } as const;
}

function smoothNormalsInPlace(positions: number[], normals: number[]) {
  const vertexCount = positions.length / 3;
  const sums = new Map<string, [number, number, number, number]>();
  for (let vi = 0; vi < vertexCount; vi++) {
    const px = positions[vi * 3 + 0];
    const py = positions[vi * 3 + 1];
    const pz = positions[vi * 3 + 2];
    const key = `${px},${py},${pz}`;
    const nx = normals[vi * 3 + 0];
    const ny = normals[vi * 3 + 1];
    const nz = normals[vi * 3 + 2];
    const prev = sums.get(key);
    if (prev) { prev[0] += nx; prev[1] += ny; prev[2] += nz; prev[3] += 1; }
    else { sums.set(key, [nx, ny, nz, 1]); }
  }
  for (let vi = 0; vi < vertexCount; vi++) {
    const px = positions[vi * 3 + 0];
    const py = positions[vi * 3 + 1];
    const pz = positions[vi * 3 + 2];
    const key = `${px},${py},${pz}`;
    const s = sums.get(key)!;
    let sx = s[0], sy = s[1], sz = s[2];
    const len = Math.hypot(sx, sy, sz) || 1;
    normals[vi * 3 + 0] = sx / len;
    normals[vi * 3 + 1] = sy / len;
    normals[vi * 3 + 2] = sz / len;
  }
}


