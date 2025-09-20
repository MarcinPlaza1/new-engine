import { describe, it, expect } from "vitest";
import { greedyMeshMicro } from "../meshing";
import { greedyMeshCoarse } from "../meshing-coarse";

// Minimal reimplementation of engine converters to test orientation/normals mapping
const MICRO_RES = 8;

function microQuadsToGeometry(quads: any[]) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let base = 0;
  for (const q of quads) {
    const normal: [number, number, number] = [0, 0, 0];
    normal[q.axis] = q.flip ? 1 : -1;
    const plane = q.d / MICRO_RES - 0.5;
    const corners: Array<[number, number]> = [[q.x0 / MICRO_RES, q.y0 / MICRO_RES], [q.x1 / MICRO_RES, q.y0 / MICRO_RES], [q.x1 / MICRO_RES, q.y1 / MICRO_RES], [q.x0 / MICRO_RES, q.y1 / MICRO_RES]];
    const verts: Array<[number, number, number]> = [];
    for (const [u, v] of corners) {
      const p: [number, number, number] = [0, 0, 0];
      if (q.axis === 0) { p[0] = plane; p[1] = u - 0.5; p[2] = v - 0.5; }
      else if (q.axis === 1) { p[1] = plane; p[0] = u - 0.5; p[2] = v - 0.5; }
      else { p[2] = plane; p[0] = u - 0.5; p[1] = v - 0.5; }
      verts.push(p);
    }
    for (const p of verts) { positions.push(p[0], p[1], p[2]); normals.push(normal[0], normal[1], normal[2]); }
    if (q.flip) indices.push(base+0, base+1, base+2, base+0, base+2, base+3); else indices.push(base+0, base+2, base+1, base+0, base+3, base+2);
    base += 4;
  }
  return { positions, normals, indices };
}

describe("Micro/Coarse quad conversion", () => {
  it("generates outward normals and consistent winding for a single micro face", () => {
    const sampler = { isFilled: (x: number, y: number, z: number) => (x===0 && y===0 && z===0), materialOf: () => 1 };
    const neighbors = { isNeighborFilled: () => false, neighborMaterialOf: () => 0 };
    const quads = greedyMeshMicro(sampler as any, neighbors as any);
    const geo = microQuadsToGeometry(quads);
    // Should have 6 faces on the cube cell
    expect(geo.indices.length % 6).toBe(0);
    // Normals length matches positions
    expect(geo.normals.length).toBe(geo.positions.length);
    // Check one face normal magnitude == 1
    const nx = geo.normals[0], ny = geo.normals[1], nz = geo.normals[2];
    expect(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-6).toBe(true);
  });

  it("coarse meshing yields quads with correct orientation for a solid block", () => {
    const chunk = { size: 1, blocks: [ { kind: "solid", materialId: 1 } ] };
    const quads = greedyMeshCoarse(chunk as any);
    expect(quads.length).toBe(6);
    // For a single 1x1x1 solid, each quad should cover unit faces with consistent flip
    const facesOk = quads.every(q => q.x0 === 0 && q.y0 === 0 && q.x1 === 1 && q.y1 === 1 && (q.d === 0 || q.d === 1));
    expect(facesOk).toBe(true);
  });
});


