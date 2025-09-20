import { describe, it, expect } from "vitest";
import {
  VERTEX_BYTE_STRIDE,
  createCubeGeometry,
  createPlaneGeometry,
  createSphereGeometry,
  createCylinderGeometry,
  createConeGeometry,
  createTorusGeometry,
  deinterleaveGeometry,
  fromDeinterleaved,
  mergeGeometries,
  transformGeometry,
  translateGeometry,
  scaleGeometry,
  recomputeVertexNormals,
} from "../src/geometry";

function extractPositions(verts: Float32Array): number[] {
  const out: number[] = [];
  const stride = VERTEX_BYTE_STRIDE / 4; // floats
  for (let i = 0; i < verts.length; i += stride) {
    out.push(verts[i + 0], verts[i + 1], verts[i + 2]);
  }
  return out;
}

function computeBounds(positions: number[]): { min: [number, number, number]; max: [number, number, number] } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i + 0];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

describe("geometry primitives", () => {
  it("cube respects width/height/depth", () => {
    const g = createCubeGeometry(2, 4, 6);
    expect(g.stride).toBe(VERTEX_BYTE_STRIDE);
    expect(g.indexFormat === "uint16" || g.indexFormat === "uint32").toBe(true);
    const p = extractPositions(g.vertices);
    const b = computeBounds(p);
    expect(b.min).toEqual([-1, -2, -3]);
    expect(b.max).toEqual([1, 2, 3]);
  });

  it("plane respects width/depth", () => {
    const g = createPlaneGeometry(10, 2);
    const p = extractPositions(g.vertices);
    const b = computeBounds(p);
    expect(b.min).toEqual([-5, 0, -1]);
    expect(b.max).toEqual([5, 0, 1]);
  });

  it("sphere respects radius and segment settings", () => {
    const g = createSphereGeometry(8, 4, 2);
    const p = extractPositions(g.vertices);
    const b = computeBounds(p);
    // approx bounds in [-2, 2]
    expect(Math.abs(b.min[0]) <= 2.001).toBe(true);
    expect(Math.abs(b.max[0]) <= 2.001).toBe(true);
  });

  it("cylinder supports tapered radii and caps toggles", () => {
    const seg = 16;
    const noCaps = createCylinderGeometry(seg, 1, 0.5, 2, false, false);
    // side produces seg * 2 triangles = seg * 6 indices
    expect(noCaps.indices.length).toBe(seg * 6);
    const withCaps = createCylinderGeometry(seg, 1, 0.5, 2, true, true);
    expect(withCaps.indices.length).toBeGreaterThan(noCaps.indices.length);
  });

  it("cone supports radius/height and optional cap", () => {
    const seg = 12;
    const open = createConeGeometry(seg, 1, 2, false);
    const closed = createConeGeometry(seg, 1, 2, true);
    expect(closed.indices.length).toBeGreaterThan(open.indices.length);
  });

  it("torus builds without errors", () => {
    const g = createTorusGeometry();
    expect(g.vertices.length).toBeGreaterThan(0);
    expect(g.indices.length).toBeGreaterThan(0);
  });
});

describe("geometry utilities", () => {
  it("deinterleave and fromDeinterleaved round-trip", () => {
    const g = createCubeGeometry(1, 1, 1);
    const d = deinterleaveGeometry(g);
    const g2 = fromDeinterleaved(d.positions, d.normals, d.uvs, d.indices);
    expect(g2.vertices.length).toBe(g.vertices.length);
    expect(g2.indices.length).toBe(g.indices.length);
    // sampling a few values for equality
    expect(g2.vertices[0]).toBeCloseTo(g.vertices[0]);
    expect(g2.vertices[7]).toBeCloseTo(g.vertices[7]);
  });

  it("mergeGeometries concatenates vertices and offsets indices", () => {
    const a = createPlaneGeometry(1, 1);
    const b = translateGeometry(createPlaneGeometry(1, 1), 0, 1, 0);
    const m = mergeGeometries([a, b]);
    const floatsPerVertex = VERTEX_BYTE_STRIDE / 4;
    const vertexCountA = a.vertices.length / floatsPerVertex;
    const vertexCountB = b.vertices.length / floatsPerVertex;
    expect(m.vertices.length).toBe((vertexCountA + vertexCountB) * floatsPerVertex);
  });

  it("transform/translate/scale affect positions and preserve stride", () => {
    const g = createPlaneGeometry(2, 2);
    const translated = translateGeometry(g, 1, 2, 3);
    expect(translated.stride).toBe(VERTEX_BYTE_STRIDE);
    const p = extractPositions(translated.vertices);
    const b = computeBounds(p);
    expect(b.min).toEqual([0, 2, 2]);
    expect(b.max).toEqual([2, 2, 4]);

    const scaled = scaleGeometry(g, 2, 3, 4);
    const ps = extractPositions(scaled.vertices);
    const bs = computeBounds(ps);
    expect(bs.min).toEqual([-2, 0, -4]);
    expect(bs.max).toEqual([2, 0, 4]);
  });

  it("recomputeVertexNormals produces normalized, non-zero normals", () => {
    const g = createPlaneGeometry(2, 2);
    const h = recomputeVertexNormals(g);
    const stride = VERTEX_BYTE_STRIDE / 4;
    for (let i = 0; i < h.vertices.length; i += stride) {
      const nx = h.vertices[i + 3];
      const ny = h.vertices[i + 4];
      const nz = h.vertices[i + 5];
      const len = Math.hypot(nx, ny, nz);
      expect(len).toBeCloseTo(1, 5);
    }
  });
});


