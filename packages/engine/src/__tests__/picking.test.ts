import { describe, it, expect } from "vitest";
import { pickFromNdc } from "../picking/picking";
import { mat4 } from "gl-matrix";

function makePerspective(fovY = Math.PI / 2, aspect = 1, near = 0.1, far = 100) {
  const out = mat4.create();
  const f = 1.0 / Math.tan(fovY / 2);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function makeView(eye: [number, number, number], target: [number, number, number], up: [number, number, number]) {
  const out = mat4.create();
  const [ex, ey, ez] = eye;
  const [tx, ty, tz] = target;
  const [ux, uy, uz] = up;
  // Simple lookAt
  const zx = ex - tx, zy = ey - ty, zz = ez - tz;
  const zlen = Math.hypot(zx, zy, zz) || 1;
  const znx = zx / zlen, zny = zy / zlen, znz = zz / zlen;
  const xx = uy * znz - uz * zny;
  const xy = uz * znx - ux * znz;
  const xz = ux * zny - uy * znx;
  const xlen = Math.hypot(xx, xy, xz) || 1;
  const xnx = xx / xlen, xny = xy / xlen, xnz = xz / xlen;
  const yx = zny * xnz - znz * xny;
  const yy = znz * xnx - znx * xnz;
  const yz = znx * xny - zny * xnx;
  out[0] = xnx; out[1] = yx; out[2] = znx; out[3] = 0;
  out[4] = xny; out[5] = yy; out[6] = zny; out[7] = 0;
  out[8] = xnz; out[9] = yz; out[10] = znz; out[11] = 0;
  out[12] = -(xnx * ex + xny * ey + xnz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(znx * ex + zny * ey + znz * ez);
  out[15] = 1;
  return out;
}

describe("picking", () => {
  it("returns coarse hit when solid block under center ray", () => {
    const projectionMatrix = makePerspective();
    const viewMatrix = makeView([0, 0, 5], [0, 0, 0], [0, 1, 0]);
    const blocks = new Map<string, any>();
    blocks.set("0,0,0", { kind: "solid", materialId: 1 });
    const blockAccessor = (x: number, y: number, z: number) => {
      return (blocks.get(`${x},${y},${z}`) ?? { kind: "air" }) as any;
    };
    const result = pickFromNdc({ viewMatrix, projectionMatrix, blockAccessor }, 0, 0);
    expect(result && result.type).toBe("coarse");
    if (result && result.type === "coarse") {
      expect(result.block).toEqual([0, 0, 0]);
    }
  });

  it("returns micro hit when block is micro and cell filled", () => {
    const projectionMatrix = makePerspective();
    const viewMatrix = makeView([0, 0, 5], [0, 0, 0], [0, 1, 0]);
    const blocks = new Map<string, any>();
    blocks.set("0,0,0", { kind: "micro", handle: 42 });
    const blockAccessor = (x: number, y: number, z: number) => {
      return (blocks.get(`${x},${y},${z}`) ?? { kind: "air" }) as any;
    };
    // Fill all cells to guarantee hit regardless of entry cell
    const resolveMicro = () => ({ getMaterialAt: (_i: number) => 1 });
    const result = pickFromNdc({ viewMatrix, projectionMatrix, blockAccessor, resolveMicro }, 0, 0);
    expect(result && result.type).toBe("micro");
    if (result && result.type === "micro") {
      expect(result.block).toEqual([0, 0, 0]);
      expect(typeof result.cell).toBe("number");
    }
  });
});


