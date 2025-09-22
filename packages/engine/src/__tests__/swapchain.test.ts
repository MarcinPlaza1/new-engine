import { describe, it, expect, vi } from "vitest";
import { ensureTargets, createMainColorAttachment } from "../rendering/swapchain";
(globalThis as any).GPUTextureUsage = { RENDER_ATTACHMENT: 1 };

class FakeTexture { destroyed = false; createView(){ return {} as any; } destroy(){ this.destroyed = true; } }
class FakeDevice {
  createTexture(desc: any) { return new FakeTexture() as any as GPUTexture; }
}

describe("swapchain", () => {
  it("ensureTargets creates depth and msaa color when sampleCount>1", () => {
    const dev = new FakeDevice() as any as GPUDevice;
    const out = ensureTargets(dev, "rgba8unorm", 4, null, null, 800, 600);
    expect(out.depthTexture).toBeTruthy();
    expect(out.msaaColorTexture).toBeTruthy();
    expect(out.colorWidth).toBe(800);
    expect(out.colorHeight).toBe(600);
  });

  it("ensureTargets clears msaa color when sampleCount==1", () => {
    const dev = new FakeDevice() as any as GPUDevice;
    const prev = new FakeTexture() as any as GPUTexture;
    const out = ensureTargets(dev, "rgba8unorm", 1, null, prev, 320, 240);
    expect(out.msaaColorTexture).toBeNull();
  });

  it("createMainColorAttachment returns resolveTarget config for MSAA", () => {
    const msaa = new FakeTexture() as any as GPUTexture;
    const swap = {} as any as GPUTextureView;
    const att = createMainColorAttachment(4, msaa, swap, { r: 0, g: 0, b: 0, a: 1 });
    // @ts-ignore - type narrowing in test
    expect(att.resolveTarget).toBe(swap);
  });

  it("createMainColorAttachment returns direct view for non-MSAA", () => {
    const swap = {} as any as GPUTextureView;
    const att = createMainColorAttachment(1, null, swap, { r: 0, g: 0, b: 0, a: 1 });
    // @ts-ignore
    expect(att.view).toBe(swap);
  });
});


