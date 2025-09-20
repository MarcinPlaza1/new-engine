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
  ao?: [number, number, number, number];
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
          const blockA = getBlock(a[0], a[1], a[2]);
          const blockB = getBlock(b[0], b[1], b[2]);
          // If either side is a non-uniform micro block, skip emitting a coarse face here.
          // Micro geometry will provide correct surface without z-fighting/overlap.
          const aIsNonUniformMicro = blockA.kind === "micro" && blockA.uniformMaterialId == null;
          const bIsNonUniformMicro = blockB.kind === "micro" && blockB.uniformMaterialId == null;
          if (aIsNonUniformMicro || bIsNonUniformMicro) {
            continue;
          }
          const A = isSolid(blockA);
          const B = isSolid(blockB);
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
          const quad: CoarseQuad = { axis, d, x0: i, y0: j, x1: i + w, y1: j + h, material: mat as MaterialId, flip: side };
          // Per-vertex ambient occlusion using 3-sample scheme (two sides + corner) on outward side
          const corners: Array<[number, number]> = [ [i, j], [i + w, j], [i + w, j + h], [i, j + h] ];
          const ao: number[] = [];
          for (let c = 0; c < 4; c++) {
            const cu = corners[c][0];
            const cv = corners[c][1];
            const base: [number, number, number] = [0, 0, 0];
            base[axis] = side ? d : (d - 1);
            base[u] = cu;
            base[v] = cv;
            const dirU = (cu === i) ? -1 : 1;
            const dirV = (cv === j) ? -1 : 1;
            const n1: [number, number, number] = [base[0], base[1], base[2]];
            const n2: [number, number, number] = [base[0], base[1], base[2]];
            const nc: [number, number, number] = [base[0], base[1], base[2]];
            n1[u] += dirU; n2[v] += dirV; nc[u] += dirU; nc[v] += dirV;
            const occ1 = isSolid(getBlock(n1[0], n1[1], n1[2]))[0] ? 1 : 0;
            const occ2 = isSolid(getBlock(n2[0], n2[1], n2[2]))[0] ? 1 : 0;
            const occCorner = (occ1 === 1 && occ2 === 1) ? 1 : (isSolid(getBlock(nc[0], nc[1], nc[2]))[0] ? 1 : 0);
            const occlusion = occ1 + occ2 + occCorner; // 0..3
            const f = (3 - occlusion) / 3; // 1.0..0.0
            ao.push(Math.max(0, Math.min(1, f)));
          }
          quad.ao = [ao[0], ao[1], ao[2], ao[3]] as [number, number, number, number];
          quads.push(quad);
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


