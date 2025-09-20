import type { MeshAssetData } from "@ugc/types";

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

export function createCubeGeometry(): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const faces: Array<{
    normal: [number, number, number];
    tangent: [number, number, number];
    bitangent: [number, number, number];
    offset: [number, number, number];
  }> = [
    { normal: [0, 0, 1], tangent: [1, 0, 0], bitangent: [0, 1, 0], offset: [0, 0, 0.5] },
    { normal: [0, 0, -1], tangent: [-1, 0, 0], bitangent: [0, 1, 0], offset: [0, 0, -0.5] },
    { normal: [0, 1, 0], tangent: [1, 0, 0], bitangent: [0, 0, -1], offset: [0, 0.5, 0] },
    { normal: [0, -1, 0], tangent: [1, 0, 0], bitangent: [0, 0, 1], offset: [0, -0.5, 0] },
    { normal: [1, 0, 0], tangent: [0, 0, -1], bitangent: [0, 1, 0], offset: [0.5, 0, 0] },
    { normal: [-1, 0, 0], tangent: [0, 0, 1], bitangent: [0, 1, 0], offset: [-0.5, 0, 0] },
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

export function createPlaneGeometry(): MeshGeometry {
  const positions = [
    -0.5, 0, 0.5,
    0.5, 0, 0.5,
    0.5, 0, -0.5,
    -0.5, 0, -0.5,
  ];
  const normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const uvs = [0, 0, 1, 0, 1, 1, 0, 1];
  const indices = [0, 1, 2, 0, 2, 3];
  return buildGeometry(positions, normals, uvs, indices);
}

export function createSphereGeometry(segments = 32, rings = 16): MeshGeometry {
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

      positions.push(nx * 0.5, ny * 0.5, nz * 0.5);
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

export function createCylinderGeometry(segments = 32): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);

    positions.push(cosTheta * 0.5, 0.5, sinTheta * 0.5);
    normals.push(cosTheta, 0, sinTheta);
    uvs.push(u, 0);

    positions.push(cosTheta * 0.5, -0.5, sinTheta * 0.5);
    normals.push(cosTheta, 0, sinTheta);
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

  const sideVertexCount = positions.length / 3;
  const topCenterIndex = sideVertexCount;
  positions.push(0, 0.5, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);

  const topRingStart = positions.length / 3;
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    positions.push(cosTheta * 0.5, 0.5, sinTheta * 0.5);
    normals.push(0, 1, 0);
    uvs.push(0.5 + cosTheta * 0.5, 0.5 - sinTheta * 0.5);
  }

  for (let i = 0; i < segments; i++) {
    const current = topRingStart + i;
    const next = topRingStart + ((i + 1) % segments);
    indices.push(topCenterIndex, current, next);
  }

  const bottomCenterIndex = positions.length / 3;
  positions.push(0, -0.5, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.5);

  const bottomRingStart = positions.length / 3;
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    positions.push(cosTheta * 0.5, -0.5, sinTheta * 0.5);
    normals.push(0, -1, 0);
    uvs.push(0.5 + cosTheta * 0.5, 0.5 + sinTheta * 0.5);
  }

  for (let i = 0; i < segments; i++) {
    const current = bottomRingStart + i;
    const next = bottomRingStart + ((i + 1) % segments);
    indices.push(bottomCenterIndex, next, current);
  }

  return buildGeometry(positions, normals, uvs, indices);
}

export function createConeGeometry(segments = 32): MeshGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const height = 1;
  const radius = 0.5;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    const [nx, ny, nz] = normalize(cosTheta, radius / height, sinTheta);

    positions.push(cosTheta * radius, -height / 2, sinTheta * radius);
    normals.push(nx, ny, nz);
    uvs.push(u, 1);
  }

  const apexIndex = positions.length / 3;
  positions.push(0, height / 2, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0);

  for (let i = 0; i < segments; i++) {
    const base = i;
    const next = i + 1;
    indices.push(apexIndex, base, next);
  }

  const baseCenterIndex = positions.length / 3;
  positions.push(0, -height / 2, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.5);

  const baseRingStart = positions.length / 3;
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * 2 * Math.PI;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    positions.push(cosTheta * radius, -height / 2, sinTheta * radius);
    normals.push(0, -1, 0);
    uvs.push(0.5 + cosTheta * 0.5, 0.5 + sinTheta * 0.5);
  }

  for (let i = 0; i < segments; i++) {
    const current = baseRingStart + i;
    const next = baseRingStart + ((i + 1) % segments);
    indices.push(baseCenterIndex, next, current);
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
