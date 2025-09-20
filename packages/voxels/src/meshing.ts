// Re-exported name would clash; keep local only
type MaterialId = number;
const MICRO_RES = 8;

export interface Quad {
  x0: number; y0: number; x1: number; y1: number; // in plane coordinates
  d: number; // plane distance along axis
  axis: 0 | 1 | 2; // 0=x,1=y,2=z
  material: MaterialId;
  flip: boolean; // face orientation
  // Optional per-vertex ambient occlusion factors at corners [LL, LR, UR, UL] in [0..1]
  ao?: [number, number, number, number];
}

export interface MicroSampler {
  isFilled: (x: number, y: number, z: number) => boolean;
  materialOf: (x: number, y: number, z: number) => MaterialId;
}

export interface NeighborQuery {
  // Returns whether neighbor cell at (x,y,z) across boundary is filled and if so with which material.
  // Coordinates can be outside [0,7]. Implementation should consult adjacent blocks (micro or coarse solid) as needed.
  isNeighborFilled: (x: number, y: number, z: number) => boolean;
  neighborMaterialOf: (x: number, y: number, z: number) => MaterialId;
}

export function greedyMeshMicro(sampler: MicroSampler, neighbors: NeighborQuery): Quad[] {
  const quads: Quad[] = [];
  // Axis loop: 0=x,1=y,2=z
  for (let axis = 0 as 0 | 1 | 2; axis < 3; axis = ((axis + 1) as 0 | 1 | 2)) {
    const u = (axis + 1) % 3 as 0 | 1 | 2;
    const v = (axis + 2) % 3 as 0 | 1 | 2;

    const dims = [MICRO_RES, MICRO_RES, MICRO_RES] as const;
    const qdims = [dims[u], dims[v]] as const;
    const sliceCount = dims[axis] + 1; // half-open grid

    for (let d = 0; d < sliceCount; d++) {
      // Build mask of faces between d-1 and d along axis
      const materials = new Int32Array(qdims[0] * qdims[1]).fill(-1);
      const visible = new Uint8Array(qdims[0] * qdims[1]).fill(0);
      for (let i = 0; i < qdims[0]; i++) {
        for (let j = 0; j < qdims[1]; j++) {
          const a = pos(axis, u, v, d - 1, i, j);
          const b = pos(axis, u, v, d, i, j);
          const filledA = isFilledWithNeighbors(a[0], a[1], a[2], sampler, neighbors);
          const filledB = isFilledWithNeighbors(b[0], b[1], b[2], sampler, neighbors);

          if (filledA && !filledB) {
            visible[i + j * qdims[0]] = 1;
            materials[i + j * qdims[0]] = materialOfWithNeighbors(a[0], a[1], a[2], sampler, neighbors);
          } else if (!filledA && filledB) {
            visible[i + j * qdims[0]] = 2;
            materials[i + j * qdims[0]] = materialOfWithNeighbors(b[0], b[1], b[2], sampler, neighbors);
          }
        }
      }
      // Greedy merge in 2D mask
      const used = new Uint8Array(qdims[0] * qdims[1]).fill(0);
      for (let j = 0; j < qdims[1]; j++) {
        for (let i = 0; i < qdims[0]; i++) {
          const idx = i + j * qdims[0];
          if (!visible[idx] || used[idx]) continue;
          const mat = materials[idx];
          const side = visible[idx] === 2; // true means face oriented towards +axis
          // expand width
          let w = 1;
          while (i + w < qdims[0]) {
            const id2 = (i + w) + j * qdims[0];
            if (visible[id2] !== visible[idx] || used[id2] || materials[id2] !== mat) break;
            w++;
          }
          // expand height
          let h = 1;
          outer: while (j + h < qdims[1]) {
            for (let k = 0; k < w; k++) {
              const id3 = (i + k) + (j + h) * qdims[0];
              if (visible[id3] !== visible[idx] || used[id3] || materials[id3] !== mat) break outer;
            }
            h++;
          }
          for (let dj = 0; dj < h; dj++) {
            for (let di = 0; di < w; di++) used[(i + di) + (j + dj) * qdims[0]] = 1;
          }
          const quad: Quad = {
            axis,
            d,
            x0: i,
            y0: j,
            x1: i + w,
            y1: j + h,
            material: mat as MaterialId,
            flip: side,
          };
          // Compute simple voxel AO per-vertex based on neighboring occupancy around the empty cell
          const corners: Array<[number, number]> = [
            [i, j], [i + w, j], [i + w, j + h], [i, j + h]
          ];
          const ao: number[] = [];
          for (let c = 0; c < 4; c++) {
            const cu = corners[c][0];
            const cv = corners[c][1];
            const base: [number, number, number] = [0, 0, 0];
            // Empty cell is on outward side of the face
            base[axis] = side ? d : (d - 1);
            base[u] = cu;
            base[v] = cv;
            const dirU = (cu === i) ? -1 : 1;
            const dirV = (cv === j) ? -1 : 1;
            const n1: [number, number, number] = [base[0], base[1], base[2]];
            const n2: [number, number, number] = [base[0], base[1], base[2]];
            const nc: [number, number, number] = [base[0], base[1], base[2]];
            n1[u] += dirU;
            n2[v] += dirV;
            nc[u] += dirU; nc[v] += dirV;
            const occ1 = isFilledWithNeighbors(n1[0], n1[1], n1[2], sampler, neighbors) ? 1 : 0;
            const occ2 = isFilledWithNeighbors(n2[0], n2[1], n2[2], sampler, neighbors) ? 1 : 0;
            // If both side occluders present, treat corner as fully occluded to avoid light leak
            const occCorner = (occ1 === 1 && occ2 === 1)
              ? 1
              : (isFilledWithNeighbors(nc[0], nc[1], nc[2], sampler, neighbors) ? 1 : 0);
            const occlusion = occ1 + occ2 + occCorner; // 0..3
            const f = (3 - occlusion) / 3; // 1.0, 0.66, 0.33, 0.0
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

function pos(axis: 0 | 1 | 2, u: 0 | 1 | 2, v: 0 | 1 | 2, d: number, i: number, j: number): [number, number, number] {
  const p: [number, number, number] = [0, 0, 0];
  p[axis] = d;
  p[u] = i;
  p[v] = j;
  return p;
}

function isInside(x: number, y: number, z: number): boolean {
  return x >= 0 && x < MICRO_RES && y >= 0 && y < MICRO_RES && z >= 0 && z < MICRO_RES;
}

function isFilledWithNeighbors(
  x: number,
  y: number,
  z: number,
  sampler: MicroSampler,
  neighbors: NeighborQuery
): boolean {
  if (isInside(x, y, z)) return sampler.isFilled(x, y, z);
  return neighbors.isNeighborFilled(x, y, z);
}

function materialOfWithNeighbors(
  x: number,
  y: number,
  z: number,
  sampler: MicroSampler,
  neighbors: NeighborQuery
): MaterialId {
  if (isInside(x, y, z)) return sampler.materialOf(x, y, z);
  return neighbors.neighborMaterialOf(x, y, z);
}


