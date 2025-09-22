import { describe, it, expect } from "vitest";
import { mesh } from "../mesh";

describe("voxels.mesh unified API", () => {
  it("meshes a simple micro voxel and returns typed arrays", () => {
    const MICRO_RES = 8;
    const materials = new Uint16Array(MICRO_RES * MICRO_RES * MICRO_RES);
    const idx = (x: number, y: number, z: number) => x + y * MICRO_RES + z * MICRO_RES * MICRO_RES;
    materials[idx(3,3,3)] = 1; // single filled voxel
    const geo = mesh({ materials }, "micro");
    expect(geo.positions).toBeInstanceOf(Float32Array);
    expect(geo.normals).toBeInstanceOf(Float32Array);
    expect(geo.uvs).toBeInstanceOf(Float32Array);
    expect(geo.indices instanceof Uint16Array || geo.indices instanceof Uint32Array).toBe(true);
    expect(geo.indices.length).toBeGreaterThan(0);
  });

  it("meshes a simple coarse chunk and returns typed arrays", () => {
    const size = 2;
    const blocks: any[] = new Array(size * size * size).fill({ kind: "air" });
    const id = (x: number, y: number, z: number) => x + y * size + z * size * size;
    const solid = { kind: "solid", materialId: 1 } as const;
    blocks[id(0,0,0)] = solid;
    const geo = mesh({ size, blocks }, "coarse");
    expect(geo.positions).toBeInstanceOf(Float32Array);
    expect(geo.normals).toBeInstanceOf(Float32Array);
    expect(geo.uvs).toBeInstanceOf(Float32Array);
    expect(geo.indices instanceof Uint16Array || geo.indices instanceof Uint32Array).toBe(true);
    expect(geo.indices.length).toBeGreaterThan(0);
  });
});


