import { describe, it, expect } from "vitest";
import { MicroContainer, microIndex } from "../micro-container";
const MICRO_CELL_COUNT = 8 * 8 * 8;

describe("MicroContainer", () => {
  it("packs and retrieves materials correctly", () => {
    const mc = new MicroContainer();
    const a = 3;
    const b = 7;
    const i0 = microIndex(0, 0, 0);
    const i1 = microIndex(1, 2, 3);
    mc.setCell(i0, a);
    mc.setCell(i1, b);
    expect(mc.getMaterialAt(i0)).toBe(a);
    expect(mc.getMaterialAt(i1)).toBe(b);
  });

  it("becomes uniform when fully filled with one material", () => {
    const mc = new MicroContainer();
    for (let i = 0; i < MICRO_CELL_COUNT; i++) mc.setCell(i, 5);
    expect(mc.getFilledCount()).toBe(MICRO_CELL_COUNT);
    expect(mc.getUniformMaterial()).toBe(5);
    expect(mc.isUniform).toBe(true);
  });

  it("clears and updates packed indices", () => {
    const mc = new MicroContainer();
    const idxs = [0, 1, 2, 3, 10, 100, 200, 300, 400, 511];
    for (const i of idxs) mc.setCell(i, 2);
    expect(mc.getFilledCount()).toBe(idxs.length);
    for (const i of idxs) mc.clearCell(i);
    expect(mc.getFilledCount()).toBe(0);
    expect(mc.isEmpty).toBe(true);
  });
});


