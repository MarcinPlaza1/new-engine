import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { RuntimeFollowCanvas } from "../runtime-canvas.follow";

// Mock @ugc/engine to avoid real WebGPU usage and to capture calls
let latestEngine: any = null;
vi.mock("@ugc/engine", () => {
  class MockEngine {
    static async create(opts: any) {
      const e = new MockEngine();
      (e as any).__hooks = opts.hooks;
      latestEngine = e;
      return e;
    }
    // stubs used by component
    async loadScene() {}
    async enablePhysics() {}
    async addEntity() {}
    addRigidBody() {}
    setCameraFollowTarget = vi.fn();
    setCameraFollowParams = vi.fn();
    setGridEnabled = vi.fn();
    setShowChunkBounds = vi.fn();
    setMicroMeshingEnabled = vi.fn();
    getMetrics() { return { fps: 60, frameTime: 16.6, drawCalls: 2 }; }
    getBodyLinearVelocity() { return [0, 0, 0]; }
    setBodyLinearVelocity() {}
    start = vi.fn(() => { /* simulate one frame tick */ (this as any).__hooks?.onFrame?.(1/60); });
    stop = vi.fn();
  }
  return { Engine: MockEngine };
});

// JSDOM doesn't have navigator.gpu
Object.defineProperty(global.navigator as any, "gpu", { value: {}, configurable: true });

function dispatchKey(code: string, type: "keydown" | "keyup" = "keydown", opts: any = {}) {
  if (type === "keydown") {
    fireEvent.keyDown(window, { code, ...opts } as any);
  } else {
    fireEvent.keyUp(window, { code, ...opts } as any);
  }
}

describe("RuntimeFollowCanvas toggles", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    cleanup();
    latestEngine = null;
  });

  it("shows HUD on F2 and updates metrics", async () => {
    const { queryByTestId } = render(<RuntimeFollowCanvas />);
    await waitFor(() => expect(latestEngine).toBeTruthy());
    expect(queryByTestId("hud")).toBeNull();
    // Toggle HUD on
    dispatchKey("F2");
    // Trigger a frame to update metrics after HUD visible
    (latestEngine as any).__hooks?.onFrame?.(1/60);
    await waitFor(() => expect(queryByTestId("hud")).toBeTruthy());
  });

  it("toggles grid, bounds, and worker on keys G/B/M", async () => {
    render(<RuntimeFollowCanvas />);
    await waitFor(() => expect(latestEngine).toBeTruthy());
    // Initial apply on init
    expect(latestEngine.setGridEnabled).toHaveBeenCalledWith(true);
    expect(latestEngine.setShowChunkBounds).toHaveBeenCalledWith(false, 32);
    expect(latestEngine.setMicroMeshingEnabled).toHaveBeenCalledWith(false);

    // Toggle grid -> false
    dispatchKey("KeyG");
    await waitFor(() => expect(latestEngine.setGridEnabled).toHaveBeenLastCalledWith(false));

    // Toggle bounds -> true
    dispatchKey("KeyB");
    await waitFor(() => expect(latestEngine.setShowChunkBounds).toHaveBeenLastCalledWith(true, 32));

    // Toggle worker -> true
    dispatchKey("KeyM");
    await waitFor(() => expect(latestEngine.setMicroMeshingEnabled).toHaveBeenLastCalledWith(true));
  });

  it("pauses and resumes on P", async () => {
    render(<RuntimeFollowCanvas />);
    await waitFor(() => expect(latestEngine).toBeTruthy());
    // Started once on init
    expect(latestEngine.start).toHaveBeenCalledTimes(1);
    // Pause
    dispatchKey("KeyP");
    await waitFor(() => expect(latestEngine.stop).toHaveBeenCalledTimes(1));
    // Resume
    dispatchKey("KeyP");
    await waitFor(() => expect(latestEngine.start).toHaveBeenCalledTimes(2));
  });

  it("locks pointer on L and updates follow offset on mousemove when locked", async () => {
    render(<RuntimeFollowCanvas />);
    await waitFor(() => expect(latestEngine).toBeTruthy());
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    // Simulate pointer lock sequence
    dispatchKey("KeyL");
    // JSDOM: manually set pointerLockElement
    Object.defineProperty(document, "pointerLockElement", { value: canvas, configurable: true });
    // Fire pointerlockchange to update internal state
    document.dispatchEvent(new Event("pointerlockchange"));
    // Move mouse: should call setCameraFollowParams
    fireEvent.mouseMove(document, { movementX: 10, movementY: -5 } as any);
    await waitFor(() => expect(latestEngine.setCameraFollowParams).toHaveBeenCalled());
    // Wheel zoom when locked
    fireEvent.wheel(canvas, { deltaY: -1 } as any);
    await waitFor(() => expect(latestEngine.setCameraFollowParams).toHaveBeenCalledTimes(2));
    // Unlock
    Object.defineProperty(document, "pointerLockElement", { value: null, configurable: true });
    document.dispatchEvent(new Event("pointerlockchange"));
  });

  it("shows and hides Help overlay via '?' and toolbar button", async () => {
    const { queryByTestId, getByTestId } = render(<RuntimeFollowCanvas />);
    await waitFor(() => expect(latestEngine).toBeTruthy());
    expect(queryByTestId("help")).toBeNull();
    // Toggle help with '?' (Shift + '/')
    dispatchKey("Slash", "keydown", { shiftKey: true });
    await waitFor(() => expect(queryByTestId("help")).toBeTruthy());
    // Close via toolbar button click sequence
    const btn = getByTestId("btn-help");
    fireEvent.click(btn);
    await waitFor(() => expect(queryByTestId("help")).toBeNull());
  });

  it("toolbar buttons toggle grid/bounds/worker/pause/lock", async () => {
    const { getByTestId } = render(<RuntimeFollowCanvas />);
    await waitFor(() => expect(latestEngine).toBeTruthy());
    fireEvent.click(getByTestId("btn-grid"));
    await waitFor(() => expect(latestEngine.setGridEnabled).toHaveBeenLastCalledWith(false));
    fireEvent.click(getByTestId("btn-bounds"));
    await waitFor(() => expect(latestEngine.setShowChunkBounds).toHaveBeenLastCalledWith(true, 32));
    fireEvent.click(getByTestId("btn-worker"));
    await waitFor(() => expect(latestEngine.setMicroMeshingEnabled).toHaveBeenLastCalledWith(true));
    // Pause
    fireEvent.click(getByTestId("btn-running"));
    await waitFor(() => expect(latestEngine.stop).toHaveBeenCalled());
    // Resume
    fireEvent.click(getByTestId("btn-running"));
    await waitFor(() => expect(latestEngine.start).toHaveBeenCalledTimes(2));
    // Lock toggles requestPointerLock/exitPointerLock depending on state; simulate by toggling pointerLockElement
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    // Initially unlocked -> click should request lock
    fireEvent.click(getByTestId("btn-lock"));
    Object.defineProperty(document, "pointerLockElement", { value: canvas, configurable: true });
    document.dispatchEvent(new Event("pointerlockchange"));
    // Click again to unlock
    fireEvent.click(getByTestId("btn-lock"));
    Object.defineProperty(document, "pointerLockElement", { value: null, configurable: true });
    document.dispatchEvent(new Event("pointerlockchange"));
  });
});


