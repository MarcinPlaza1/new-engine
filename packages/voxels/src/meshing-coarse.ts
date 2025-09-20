type MaterialId = number;

export type CoarseBlock =
  | { kind: "air" }
  | { kind: "solid"; materialId: MaterialId }
  | { kind: "micro"; uniformMaterialId?: MaterialId };

export interface CoarseChunk {
  size: number; // e.g. 32
  blocks: CoarseBlock[]; // size^3
}

export interface CoarseQuad {
  x0: number; y0: number; x1: number; y1: number; d: number; axis: 0|1|2; material: MaterialId; flip: boolean;
}

export function greedyMeshCoarse(chunk: CoarseChunk): CoarseQuad[] {
  const { size } = chunk;
  const getBlock = (x: number, y: number, z: number): CoarseBlock => {
    if (x < 0 || y < 0 || z < 0 || x >= size || y >= size || z >= size) return { kind: "air" };
    return chunk.blocks[x + y * size + z * size * size];
  };
  const isSolid = (b: CoarseBlock): [boolean, MaterialId] => {
    if (b.kind === "solid") return [true, b.materialId];
    if (b.kind === "micro" && b.uniformMaterialId != null) return [true, b.uniformMaterialId];
    return [false, 0];
  };

  const quads: CoarseQuad[] = [];
  for (let axis = 0 as 0|1|2; axis < 3; axis = ((axis + 1) as 0|1|2)) {
    const u = (axis + 1) % 3 as 0|1|2;
    const v = (axis + 2) % 3 as 0|1|2;
    const dims = [size, size, size] as const;
    const qdims = [dims[u], dims[v]] as const;
    const sliceCount = dims[axis] + 1;

    for (let d = 0; d < sliceCount; d++) {
      const visible = new Uint8Array(qdims[0] * qdims[1]).fill(0);
      const mats = new Int32Array(qdims[0] * qdims[1]).fill(-1);
      for (let i = 0; i < qdims[0]; i++) {
        for (let j = 0; j < qdims[1]; j++) {
          const a = pos(axis, u, v, d - 1, i, j);
          const b = pos(axis, u, v, d, i, j);
          const A = isSolid(getBlock(a[0], a[1], a[2]));
          const B = isSolid(getBlock(b[0], b[1], b[2]));
          if (A[0] && !B[0]) { visible[i + j * qdims[0]] = 1; mats[i + j * qdims[0]] = A[1]; }
          else if (!A[0] && B[0]) { visible[i + j * qdims[0]] = 2; mats[i + j * qdims[0]] = B[1]; }
        }
      }
      // Greedy merge 2D
      const used = new Uint8Array(qdims[0] * qdims[1]).fill(0);
      for (let j = 0; j < qdims[1]; j++) {
        for (let i = 0; i < qdims[0]; i++) {
          const idx = i + j * qdims[0];
          if (!visible[idx] || used[idx]) continue;
          const mat = mats[idx];
          const side = visible[idx] === 2; // oriented towards +axis
          // width
          let w = 1;
          while (i + w < qdims[0]) {
            const id2 = (i + w) + j * qdims[0];
            if (visible[id2] !== visible[idx] || used[id2] || mats[id2] !== mat) break;
            w++;
          }
          // height
          let h = 1;
          outer: while (j + h < qdims[1]) {
            for (let k = 0; k < w; k++) {
              const id3 = (i + k) + (j + h) * qdims[0];
              if (visible[id3] !== visible[idx] || used[id3] || mats[id3] !== mat) break outer;
            }
            h++;
          }
          for (let dj = 0; dj < h; dj++) for (let di = 0; di < w; di++) used[(i + di) + (j + dj) * qdims[0]] = 1;
          quads.push({ axis, d, x0: i, y0: j, x1: i + w, y1: j + h, material: mat as MaterialId, flip: side });
        }
      }
    }
  }
  return quads;
}

function pos(axis: 0|1|2, u: 0|1|2, v: 0|1|2, d: number, i: number, j: number): [number, number, number] {
  const p: [number, number, number] = [0, 0, 0];
  p[axis] = d;
  p[u] = i;
  p[v] = j;
  return p;
}


