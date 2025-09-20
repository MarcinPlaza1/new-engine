import { describe, it, expect } from "vitest";
import {
  createChunk,
  setSolid,
  ensureMicro,
  getBlock,
  resolveMicro,
  getMicroContainer,
  setAir,
  setBlock,
  setMicroCell,
  clearMicroCell,
  collapseMicroIfUniform,
} from "../world";
import { microIndex } from "../micro-container";

describe("world helpers and micro behaviors", () => {
  it("ensureMicro preserves prior solid as uniform micro", () => {
    const c = createChunk(8);
    setSolid(c, 2, 3, 1, 7);
    const h = ensureMicro(c, 2, 3, 1);
    expect(h).toBeGreaterThanOrEqual(0);
    const b = getBlock(c, 2, 3, 1) as any;
    expect(b.kind).toBe("micro");
    const mc = resolveMicro(c, b.handle)!;
    expect(mc.getFilledCount()).toBe(512);
    expect(mc.getUniformMaterial()).toBe(7);
  });

  it("collapseMicroIfUniform collapses uniform micro back to solid", () => {
    const c = createChunk(8);
    setSolid(c, 1, 1, 1, 9);
    ensureMicro(c, 1, 1, 1); // becomes uniform micro of material 9
    const collapsed = collapseMicroIfUniform(c, 1, 1, 1);
    expect(collapsed).toBe(true);
    const b = getBlock(c, 1, 1, 1) as any;
    expect(b.kind).toBe("solid");
    expect(b.materialId).toBe(9);
  });

  it("setAir and setBlock work as expected", () => {
    const c = createChunk(8);
    setBlock(c, 0, 0, 0, { kind: "solid", materialId: 5 });
    let b = getBlock(c, 0, 0, 0) as any;
    expect(b.kind).toBe("solid");
    expect(b.materialId).toBe(5);
    setAir(c, 0, 0, 0);
    b = getBlock(c, 0, 0, 0) as any;
    expect(b.kind).toBe("air");
  });

  it("getMicroContainer resolves only for micro blocks", () => {
    const c = createChunk(8);
    expect(getMicroContainer(c, 0, 0, 0)).toBeUndefined();
    ensureMicro(c, 0, 0, 0);
    const mc = getMicroContainer(c, 0, 0, 0);
    expect(mc).toBeDefined();
  });

  it("setMicroCell and clearMicroCell modify micro occupancy", () => {
    const c = createChunk(8);
    ensureMicro(c, 3, 0, 0);
    setMicroCell(c, 3, 0, 0, 1, 2, 3, 4);
    const mc = getMicroContainer(c, 3, 0, 0)!;
    expect(mc.getMaterialAt(microIndex(1, 2, 3))).toBe(4);
    clearMicroCell(c, 3, 0, 0, 1, 2, 3);
    expect(mc.getMaterialAt(microIndex(1, 2, 3))).toBeNull();
    const collapsed = collapseMicroIfUniform(c, 3, 0, 0);
    // Not uniform (it's empty), should collapse to air
    expect(collapsed).toBe(true);
    const b = getBlock(c, 3, 0, 0) as any;
    expect(b.kind).toBe("air");
  });

  it("ensureMicro returns -1 for out-of-bounds and does not modify chunk", () => {
    const c = createChunk(4);
    const before = [...c.blocks];
    const h = ensureMicro(c, -1, 0, 0);
    expect(h).toBe(-1);
    expect(c.blocks).toEqual(before);
  });
});


