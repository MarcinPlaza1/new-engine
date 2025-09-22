import { describe, it, expect, vi } from "vitest";
import { placeBlockAdjacent, removeBlockAt, paintMicroCell, eraseMicroCell, collapseMicroIfUniformAt, type EditingCallbacks } from "../voxels/editing";

describe("voxels editing", () => {
  it("placeBlockAdjacent sets solid on adjacent cell and requests rebuilds", () => {
    const calls: Array<string> = [];
    const cbs: EditingCallbacks = {
      setSolid: (x, y, z, mat) => calls.push(`solid:${x},${y},${z},${mat}`),
    };
    const rebuild = (b: [number, number, number]) => calls.push(`rebuild:${b.join(",")}`);
    placeBlockAdjacent({ block: [1,2,3], face: "px" }, 7, cbs, rebuild);
    expect(calls).toEqual([
      "solid:2,2,3,7",
      "rebuild:1,2,3",
      "rebuild:2,2,3",
    ]);
  });

  it("removeBlockAt sets air and rebuilds and optionally rebuilds physics", () => {
    const calls: Array<string> = [];
    const cbs: EditingCallbacks = {
      setAir: (x, y, z) => calls.push(`air:${x},${y},${z}`),
    };
    const rebuild = (b: [number, number, number]) => calls.push(`rebuild:${b.join(",")}`);
    const phys = (b: [number, number, number]) => calls.push(`phys:${b.join(",")}`);
    removeBlockAt([0,0,0], cbs, rebuild, phys, true);
    expect(calls).toEqual(["air:0,0,0", "rebuild:0,0,0", "phys:0,0,0"]);
  });

  it("paintMicroCell ensures micro and sets cell then rebuilds", () => {
    const calls: Array<string> = [];
    const cbs: EditingCallbacks = {
      ensureMicro: () => 1,
      setMicroCell: (x,y,z,mx,my,mz,mat) => calls.push(`micro:${x},${y},${z}:${mx},${my},${mz},${mat}`),
    };
    const rebuild = (b: [number, number, number]) => calls.push(`rebuild:${b.join(",")}`);
    paintMicroCell([0,0,0], 0, 5, cbs, rebuild);
    expect(calls).toEqual(["micro:0,0,0:0,0,0,5", "rebuild:0,0,0"]);
  });

  it("eraseMicroCell clears cell then rebuilds", () => {
    const calls: Array<string> = [];
    const cbs: EditingCallbacks = {
      clearMicroCell: (x,y,z,mx,my,mz) => calls.push(`clear:${x},${y},${z}:${mx},${my},${mz}`),
    };
    const rebuild = (b: [number, number, number]) => calls.push(`rebuild:${b.join(",")}`);
    eraseMicroCell([0,0,0], 0, cbs, rebuild);
    expect(calls).toEqual(["clear:0,0,0:0,0,0", "rebuild:0,0,0"]);
  });

  it("collapseMicroIfUniformAt collapses and rebuilds", () => {
    const calls: Array<string> = [];
    const cbs: EditingCallbacks = {
      collapseMicroIfUniform: (x,y,z) => calls.push(`collapse:${x},${y},${z}`),
    };
    const rebuild = (b: [number, number, number]) => calls.push(`rebuild:${b.join(",")}`);
    collapseMicroIfUniformAt([2,3,4], cbs, rebuild);
    expect(calls).toEqual(["collapse:2,3,4", "rebuild:2,3,4"]);
  });
});


