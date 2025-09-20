import type { MeshAssetData } from "@ugc/types";
import { mat3, mat4, vec3 } from "gl-matrix";

function normalize(x: number, y: number, z: number): [number, number, number] {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export interface MeshGeometry {
  /** Interleaved buffer: position (xyz), normal (xyz), uv (uv). */
  vertices: Float32Array;
  indices: Uint16Array | Uint32Array;
  /** Size of a single vertex in bytes. */
  stride: number;
  indexFormat: GPUIndexFormat;
}

export const VERTEX_BYTE_STRIDE = 32; // 8 * 4 bytes

function interleaveVertexData(
  positions: number[],
  normals: number[],
  uvs: number[]
): Float32Array {
  const vertexCount = positions.length / 3;
  const result = new Float32Array(vertexCount * 8);
  for (let i = 0; i < vertexCount; i++) {
    const base = i * 8;
    result[base + 0] = positions[i * 3 + 0];
    result[base + 1] = positions[i * 3 + 1];
    result[base + 2] = positions[i * 3 + 2];
    result[base + 3] = normals[i * 3 + 0];
    result[base + 4] = normals[i * 3 + 1];
    result[base + 5] = normals[i * 3 + 2];
    result[base + 6] = uvs[i * 2 + 0] ?? 0;
    result[base + 7] = uvs[i * 2 + 1] ?? 0;
  }
  return result;
}

function toIndexArray(values: number[]): Uint16Array | Uint32Array {
  return values.some((value) => value > 65535)
    ? new Uint32Array(values)
    : new Uint16Array(values);
}

function buildGeometry(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[]
): MeshGeometry {
  const typed = toIndexArray(indices);
  return {
    vertices: interleaveVertexData(positions, normals, uvs),
    indices: typed,
    stride: VERTEX_BYTE_STRIDE,
    indexFormat: typed instanceof Uint32Array ? "uint32" : "uint16",
  };
}

function ensureUvArray(positions: number[], uvs: number[] | undefined): number[] {
  if (uvs && uvs.length) {
    return uvs;
  }
  const vertexCount = positions.length / 3;
  const generated: number[] = new Array(vertexCount * 2).fill(0);
  return generated;
}

export function createGeometryFromAsset(data: MeshAssetData): MeshGeometry {
  const { positions, normals, uvs, indices } = data;
  if (!positions?.length || !normals?.length || !indices?.length) {
    throw new Error("Mesh asset is missing required arrays (positions/normals/indices)");
  }
  if (positions.length !== normals.length) {
    throw new Error("Positions and normals arrays must be the same length");
  }
  const uvArray = ensureUvArray(positions, uvs);
  return buildGeometry(positions, normals, uvArray, indices);
}

export function createCubeGeometry(width = 1, height = 1, depth = 1): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hx = width * 0.5;
  const hy = height * 0.5;
  const hz = depth * 0.5;

  const faces: Array<{
    normal: [number, number, number];
    tangent: [number, number, number];
    bitangent: [number, number, number];
    offset: [number, number, number];
  }> = [
    { normal: [0, 0, 1], tangent: [width, 0, 0], bitangent: [0, height, 0], offset: [0, 0, hz] },
    { normal: [0, 0, -1], tangent: [-width, 0, 0], bitangent: [0, height, 0], offset: [0, 0, -hz] },
    { normal: [0, 1, 0], tangent: [width, 0, 0], bitangent: [0, 0, -depth], offset: [0, hy, 0] },
    { normal: [0, -1, 0], tangent: [width, 0, 0], bitangent: [0, 0, depth], offset: [0, -hy, 0] },
    { normal: [1, 0, 0], tangent: [0, 0, -depth], bitangent: [0, height, 0], offset: [hx, 0, 0] },
    { normal: [-1, 0, 0], tangent: [0, 0, depth], bitangent: [0, height, 0], offset: [-hx, 0, 0] },
  ];

  for (const face of faces) {
    const baseIndex = positions.length / 3;
    const corners: Array<[number, number]> = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ];
    const uvCorners: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];

    for (let i = 0; i < 4; i++) {
      const corner = corners[i];
      const position = [
        face.offset[0] + face.tangent[0] * corner[0] + face.bitangent[0] * corner[1],
        face.offset[1] + face.tangent[1] * corner[0] + face.bitangent[1] * corner[1],
        face.offset[2] + face.tangent[2] * corner[0] + face.bitangent[2] * corner[1],
      ];
      positions.push(...position);
      normals.push(...face.normal);
      uvs.push(...uvCorners[i]);
    }

    indices.push(
      baseIndex + 0,
      baseIndex + 1,
      baseIndex + 2,
      baseIndex + 0,
      baseIndex + 2,
      baseIndex + 3
    );
  }

  return buildGeometry(positions, normals, uvs, indices);
}

export function createPlaneGeometry(width = 1, depth = 1): MeshGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const positions = [
    -hw, 0, hd,
    hw, 0, hd,
    hw, 0, -hd,
    -hw, 0, -hd,
  ];
  const normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const uvs = [0, 0, 1, 0, 1, 1, 0, 1];
  const indices = [0, 1, 2, 0, 2, 3];
  return buildGeometry(positions, normals, uvs, indices);
}

export function createSphereGeometry(segments = 32, rings = 16, radius = 0.5): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let y = 0; y <= rings; y++) {
    const v = y / rings;
    const theta = v * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    for (let x = 0; x <= segments; x++) {
      const u = x / segments;
      const phi = u * 2 * Math.PI;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const nx = cosPhi * sinTheta;
      const ny = cosTheta;
      const nz = sinPhi * sinTheta;

      positions.push(nx * radius, ny * radius, nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(u, 1 - v);
    }
  }

  const columns = segments + 1;
  for (let y = 0; y < rings; y++) {
    for (let x = 0; x < segments; x++) {
      const i0 = y * columns + x;
      const i1 = i0 + columns;
      const i2 = i0 + 1;
      const i3 = i1 + 1;

      indices.push(i0, i1, i2);
      indices.push(i2, i1, i3);
    }
  }

  return buildGeometry(positions, normals, uvs, indices);
}

export function createCylinderGeometry(
  segments = 32,
  radiusTop = 0.5,
  radiusBottom = 0.5,
  height = 1,
  capTop = true,
  capBottom = true
): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);

    const xTop = cosTheta * radiusTop;
    const zTop = sinTheta * radiusTop;
    const xBot = cosTheta * radiusBottom;
    const zBot = sinTheta * radiusBottom;

    const ny = (radiusBottom - radiusTop) / Math.max(1e-6, height);
    const invLen = 1 / Math.hypot(1, ny);
    const nx = cosTheta * invLen;
    const nz = sinTheta * invLen;
    const nny = ny * invLen;

    positions.push(xTop, height * 0.5, zTop);
    normals.push(nx, nny, nz);
    uvs.push(u, 0);

    positions.push(xBot, -height * 0.5, zBot);
    normals.push(nx, nny, nz);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const topCurrent = i * 2;
    const bottomCurrent = topCurrent + 1;
    const topNext = topCurrent + 2;
    const bottomNext = bottomCurrent + 2;

    indices.push(topCurrent, bottomCurrent, topNext);
    indices.push(topNext, bottomCurrent, bottomNext);
  }

  if (capTop && radiusTop > 0) {
    const topCenterIndex = positions.length / 3;
    positions.push(0, height * 0.5, 0);
    normals.push(0, 1, 0);
    uvs.push(0.5, 0.5);

    const topRingStart = positions.length / 3;
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * 2 * Math.PI;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      positions.push(cosTheta * radiusTop, height * 0.5, sinTheta * radiusTop);
      normals.push(0, 1, 0);
      uvs.push(0.5 + cosTheta * 0.5, 0.5 - sinTheta * 0.5);
    }

    for (let i = 0; i < segments; i++) {
      const current = topRingStart + i;
      const next = topRingStart + ((i + 1) % segments);
      indices.push(topCenterIndex, current, next);
    }
  }

  if (capBottom && radiusBottom > 0) {
    const bottomCenterIndex = positions.length / 3;
    positions.push(0, -height * 0.5, 0);
    normals.push(0, -1, 0);
    uvs.push(0.5, 0.5);

    const bottomRingStart = positions.length / 3;
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * 2 * Math.PI;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      positions.push(cosTheta * radiusBottom, -height * 0.5, sinTheta * radiusBottom);
      normals.push(0, -1, 0);
      uvs.push(0.5 + cosTheta * 0.5, 0.5 + sinTheta * 0.5);
    }

    for (let i = 0; i < segments; i++) {
      const current = bottomRingStart + i;
      const next = bottomRingStart + ((i + 1) % segments);
      indices.push(bottomCenterIndex, next, current);
    }
  }

  return buildGeometry(positions, normals, uvs, indices);
}

export function createConeGeometry(
  segments = 32,
  radius = 0.5,
  height = 1,
  cap = true
): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    const [nx, ny, nz] = normalize(cosTheta, radius / Math.max(1e-6, height), sinTheta);

    positions.push(cosTheta * radius, -height * 0.5, sinTheta * radius);
    normals.push(nx, ny, nz);
    uvs.push(u, 1);
  }

  const apexIndex = positions.length / 3;
  positions.push(0, height * 0.5, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0);

  for (let i = 0; i < segments; i++) {
    const base = i;
    const next = i + 1;
    indices.push(apexIndex, base, next);
  }

  if (cap) {
    const baseCenterIndex = positions.length / 3;
    positions.push(0, -height * 0.5, 0);
    normals.push(0, -1, 0);
    uvs.push(0.5, 0.5);

    const baseRingStart = positions.length / 3;
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * 2 * Math.PI;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      positions.push(cosTheta * radius, -height * 0.5, sinTheta * radius);
      normals.push(0, -1, 0);
      uvs.push(0.5 + cosTheta * 0.5, 0.5 + sinTheta * 0.5);
    }

    for (let i = 0; i < segments; i++) {
      const current = baseRingStart + i;
      const next = baseRingStart + ((i + 1) % segments);
      indices.push(baseCenterIndex, next, current);
    }
  }

  return buildGeometry(positions, normals, uvs, indices);
}

export function createTorusGeometry(
  radialSegments = 32,
  tubularSegments = 24,
  radius = 0.4,
  tube = 0.15
): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= radialSegments; j++) {
    const v = (j / radialSegments) * 2 * Math.PI;
    const cosV = Math.cos(v);
    const sinV = Math.sin(v);

    for (let i = 0; i <= tubularSegments; i++) {
      const u = (i / tubularSegments) * 2 * Math.PI;
      const cosU = Math.cos(u);
      const sinU = Math.sin(u);

      const x = (radius + tube * cosU) * cosV;
      const y = tube * sinU;
      const z = (radius + tube * cosU) * sinV;

      const [nx, ny, nz] = normalize(cosV * cosU, sinU, sinV * cosU);

      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      uvs.push(i / tubularSegments, j / radialSegments);
    }
  }

  const tubularStride = tubularSegments + 1;
  for (let j = 0; j < radialSegments; j++) {
    for (let i = 0; i < tubularSegments; i++) {
      const a = j * tubularStride + i;
      const b = (j + 1) * tubularStride + i;
      const c = (j + 1) * tubularStride + i + 1;
      const d = j * tubularStride + i + 1;

      indices.push(a, b, d);
      indices.push(d, b, c);
    }
  }

  return buildGeometry(positions, normals, uvs, indices);
}

// Utility helpers and geometry operations

function getVertexCount(geometry: MeshGeometry): number {
  const floatsPerVertex = VERTEX_BYTE_STRIDE / 4;
  return geometry.vertices.length / floatsPerVertex;
}

function cloneIndices(indices: Uint16Array | Uint32Array): Uint16Array | Uint32Array {
  return indices instanceof Uint32Array ? new Uint32Array(indices) : new Uint16Array(indices);
}

function chooseIndexArray(totalVertexCount: number, prefer32: boolean): (length: number) => Uint16Array | Uint32Array {
  const use32 = prefer32 || totalVertexCount > 65535;
  return (length: number) => (use32 ? new Uint32Array(length) : new Uint16Array(length));
}

export function deinterleaveGeometry(geometry: MeshGeometry): {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
} {
  const floatsPerVertex = VERTEX_BYTE_STRIDE / 4; // 8
  const vertexCount = getVertexCount(geometry);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const v = geometry.vertices;
  for (let i = 0; i < vertexCount; i++) {
    const base = i * floatsPerVertex;
    positions[i * 3 + 0] = v[base + 0];
    positions[i * 3 + 1] = v[base + 1];
    positions[i * 3 + 2] = v[base + 2];
    normals[i * 3 + 0] = v[base + 3];
    normals[i * 3 + 1] = v[base + 4];
    normals[i * 3 + 2] = v[base + 5];
    uvs[i * 2 + 0] = v[base + 6];
    uvs[i * 2 + 1] = v[base + 7];
  }
  return { positions, normals, uvs, indices: cloneIndices(geometry.indices) };
}

export function fromDeinterleaved(
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
  uvs: ArrayLike<number>,
  indices: Uint16Array | Uint32Array
): MeshGeometry {
  const vertexCount = positions.length / 3;
  const floatsPerVertex = VERTEX_BYTE_STRIDE / 4;
  const vertices = new Float32Array(vertexCount * floatsPerVertex);
  for (let i = 0; i < vertexCount; i++) {
    const base = i * floatsPerVertex;
    vertices[base + 0] = positions[i * 3 + 0];
    vertices[base + 1] = positions[i * 3 + 1];
    vertices[base + 2] = positions[i * 3 + 2];
    vertices[base + 3] = normals[i * 3 + 0] ?? 0;
    vertices[base + 4] = normals[i * 3 + 1] ?? 0;
    vertices[base + 5] = normals[i * 3 + 2] ?? 1;
    vertices[base + 6] = uvs[i * 2 + 0] ?? 0;
    vertices[base + 7] = uvs[i * 2 + 1] ?? 0;
  }
  return {
    vertices,
    indices: indices instanceof Uint32Array ? new Uint32Array(indices) : new Uint16Array(indices),
    stride: VERTEX_BYTE_STRIDE,
    indexFormat: indices instanceof Uint32Array ? "uint32" : "uint16",
  };
}

export function transformGeometry(geometry: MeshGeometry, matrix: mat4, normalMatrix?: mat3): MeshGeometry {
  const floatsPerVertex = VERTEX_BYTE_STRIDE / 4;
  const v = geometry.vertices;
  const vertexCount = getVertexCount(geometry);
  const out = new Float32Array(v.length);
  const m = matrix;
  const n = normalMatrix ?? (() => { const mm = mat3.create(); mat3.normalFromMat4(mm, m); return mm; })();
  for (let i = 0; i < vertexCount; i++) {
    const base = i * floatsPerVertex;
    const x = v[base + 0], y = v[base + 1], z = v[base + 2];
    const nx = v[base + 3], ny = v[base + 4], nz = v[base + 5];
    const tx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const ty = m[1] * x + m[5] * y + m[9] * z + m[13];
    const tz = m[2] * x + m[6] * y + m[10] * z + m[14];
    out[base + 0] = tx;
    out[base + 1] = ty;
    out[base + 2] = tz;
    const nnx = n[0] * nx + n[3] * ny + n[6] * nz;
    const nny = n[1] * nx + n[4] * ny + n[7] * nz;
    const nnz = n[2] * nx + n[5] * ny + n[8] * nz;
    const invLen = 1 / (Math.hypot(nnx, nny, nnz) || 1);
    out[base + 3] = nnx * invLen;
    out[base + 4] = nny * invLen;
    out[base + 5] = nnz * invLen;
    out[base + 6] = v[base + 6];
    out[base + 7] = v[base + 7];
  }
  return { vertices: out, indices: cloneIndices(geometry.indices), stride: VERTEX_BYTE_STRIDE, indexFormat: geometry.indexFormat };
}

export function translateGeometry(geometry: MeshGeometry, dx: number, dy: number, dz: number): MeshGeometry {
  const m = mat4.create();
  mat4.translate(m, m, vec3.fromValues(dx, dy, dz));
  return transformGeometry(geometry, m);
}

export function scaleGeometry(geometry: MeshGeometry, sx: number, sy: number, sz: number): MeshGeometry {
  const m = mat4.create();
  mat4.scale(m, m, vec3.fromValues(sx, sy, sz));
  return transformGeometry(geometry, m);
}

export function mergeGeometries(geometries: MeshGeometry[]): MeshGeometry {
  if (geometries.length === 0) {
    return { vertices: new Float32Array(0), indices: new Uint16Array(0), stride: VERTEX_BYTE_STRIDE, indexFormat: "uint16" };
  }
  const floatsPerVertex = VERTEX_BYTE_STRIDE / 4;
  const vertexCounts = geometries.map(getVertexCount);
  const totalVertexCount = vertexCounts.reduce((a, b) => a + b, 0);
  const totalFloats = totalVertexCount * floatsPerVertex;
  const vertices = new Float32Array(totalFloats);

  let prefer32 = false;
  let totalIndexCount = 0;
  for (const g of geometries) {
    totalIndexCount += g.indices.length;
    if (g.indices instanceof Uint32Array) prefer32 = true;
  }
  const makeIdx = chooseIndexArray(totalVertexCount, prefer32);
  const indices = makeIdx(totalIndexCount);

  let vOffsetFloats = 0;
  let indexOffset = 0;
  let baseVertex = 0;
  for (let gi = 0; gi < geometries.length; gi++) {
    const g = geometries[gi];
    vertices.set(g.vertices, vOffsetFloats);
    const idx = g.indices;
    for (let i = 0; i < idx.length; i++) {
      indices[indexOffset + i] = (idx[i] as number) + baseVertex;
    }
    vOffsetFloats += g.vertices.length;
    indexOffset += idx.length;
    baseVertex += getVertexCount(g);
  }

  return {
    vertices,
    indices,
    stride: VERTEX_BYTE_STRIDE,
    indexFormat: indices instanceof Uint32Array ? "uint32" : "uint16",
  };
}

export function recomputeVertexNormals(geometry: MeshGeometry): MeshGeometry {
  const floatsPerVertex = VERTEX_BYTE_STRIDE / 4;
  const vertexCount = getVertexCount(geometry);
  const v = geometry.vertices;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  for (let i = 0; i < vertexCount; i++) {
    const base = i * floatsPerVertex;
    positions[i * 3 + 0] = v[base + 0];
    positions[i * 3 + 1] = v[base + 1];
    positions[i * 3 + 2] = v[base + 2];
    uvs[i * 2 + 0] = v[base + 6];
    uvs[i * 2 + 1] = v[base + 7];
  }

  const idx = geometry.indices;
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] as number;
    const ib = idx[i + 1] as number;
    const ic = idx[i + 2] as number;
    const ax = positions[ia * 3 + 0], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3 + 0], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3 + 0], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[ia * 3 + 0] += nx; normals[ia * 3 + 1] += ny; normals[ia * 3 + 2] += nz;
    normals[ib * 3 + 0] += nx; normals[ib * 3 + 1] += ny; normals[ib * 3 + 2] += nz;
    normals[ic * 3 + 0] += nx; normals[ic * 3 + 1] += ny; normals[ic * 3 + 2] += nz;
  }

  for (let i = 0; i < vertexCount; i++) {
    const nx = normals[i * 3 + 0];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    const invLen = 1 / (Math.hypot(nx, ny, nz) || 1);
    normals[i * 3 + 0] = nx * invLen;
    normals[i * 3 + 1] = ny * invLen;
    normals[i * 3 + 2] = nz * invLen;
  }

  return fromDeinterleaved(positions, normals, uvs, cloneIndices(geometry.indices));
}
