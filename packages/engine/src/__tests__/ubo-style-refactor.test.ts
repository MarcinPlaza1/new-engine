import { describe, it, expect, vi } from "vitest";
vi.mock("../shaders/basic.wgsl?raw", () => ({ default: "" }));
import { writeSceneUniforms } from "../scene/scene-uniforms";
import { defaultStyleConfig, writeStyleBuffer } from "../scene/style-config";

class CapturingQueue implements GPUQueue {
  label = "";
  lastWrite?: ArrayBuffer | ArrayBufferView;
  submit(): void {}
  onSubmittedWorkDone(): Promise<void> { return Promise.resolve(); }
  writeBuffer(_buffer: GPUBuffer, _offsetOrData: number | ArrayBuffer | ArrayBufferView, _dataOrSize?: ArrayBuffer | ArrayBufferView | number, _size?: number): void {
    const data = (typeof _offsetOrData === "number" ? _dataOrSize : _offsetOrData) as ArrayBuffer | ArrayBufferView | undefined;
    if (data) this.lastWrite = data;
  }
  writeTexture(): void {}
  copyExternalImageToTexture(): void {}
}

class FakeBuffer implements GPUBuffer {
  size: number; usage: number; destroyed = false;
  constructor(size: number, usage: number) { this.size = size; this.usage = usage; }
  getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size); }
  unmap(): void {}
  destroy(): void { this.destroyed = true; }
}

describe("scene uniforms and style buffer writers", () => {
  it("writes 20 floats for scene and 16 floats for style", () => {
    const q = new CapturingQueue();
    const sceneBuf = new FakeBuffer(80, 0) as unknown as GPUBuffer;
    const styleBuf = new FakeBuffer(64, 0) as unknown as GPUBuffer;
    const vp = new Float32Array(16);
    const cam: [number, number, number] = [1,2,3];
    writeSceneUniforms(q, sceneBuf, cam, vp);
    const sceneWrite = q.lastWrite as ArrayBufferView;
    expect(sceneWrite.byteLength).toBe(80);
    writeStyleBuffer(q, styleBuf, defaultStyleConfig);
    const styleWrite = q.lastWrite as ArrayBufferView;
    expect(styleWrite.byteLength).toBe(64);
  });
});


