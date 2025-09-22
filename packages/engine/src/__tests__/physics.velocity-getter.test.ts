import { describe, it, expect, vi } from "vitest";
import { Engine } from "../engine";

describe("Engine.getBodyLinearVelocity calls physics.getLinearVelocity with proper binding", () => {
  it("returns value from physics instance without losing this", () => {
    const engine: any = new Engine();
    engine["physicsEnabled"] = true;
    const ret = [1, 2, 3];
    engine["physics"] = { getLinearVelocity: vi.fn().mockReturnValue(ret) };
    const out = engine.getBodyLinearVelocity("player");
    expect(out).toEqual(ret);
    expect(engine["physics"].getLinearVelocity).toHaveBeenCalledWith("player");
  });
});


