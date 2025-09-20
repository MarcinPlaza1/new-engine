// Re-exported name would clash; keep local only
type MaterialId = number;
const MICRO_RES = 8;

export interface Quad {
  x0: number; y0: number; x1: number; y1: number; // in plane coordinates
  d: number; // plane distance along axis
  axis: 0 | 1 | 2; // 0=x,1=y,2=z
  material: MaterialId;
  flip: boolean; // face orientation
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


