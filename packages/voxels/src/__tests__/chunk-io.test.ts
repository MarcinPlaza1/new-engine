import { describe, it, expect } from "vitest";
import { createChunk, ensureMicro, resolveMicro } from "../world";
import { encodeChunk, decodeChunk } from "../serialize";

describe("chunk io", () => {
  it("round-trips a chunk with solids and micro blocks", () => {
    const c = createChunk(8);
    // solid
    (c.blocks as any)[0] = { kind: "solid", materialId: 5 };
    // micro at (1,0,0)
    const h = ensureMicro(c, 1, 0, 0);
    const mc = resolveMicro(c, h)!;
    mc.setCell(0, 2);
    mc.setCell(10, 3);

    const bytes = encodeChunk(c);
    const d = decodeChunk(bytes);
    expect(d.size).toBe(8);
    expect((d.blocks as any)[0]).toMatchObject({ kind: "solid", materialId: 5 });
    const dh = (d.blocks as any)[1] as any;
    expect(dh.kind).toBe("micro");
    const dmc = resolveMicro(d, (dh as any).handle)!;
    expect(dmc.getMaterialAt(0)).toBe(2);
    expect(dmc.getMaterialAt(10)).toBe(3);
  });
});


