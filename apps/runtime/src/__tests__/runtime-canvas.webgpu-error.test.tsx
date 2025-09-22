import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, waitFor, cleanup } from "@testing-library/react";
import { RuntimeCanvas } from "../runtime-canvas";

// Mock @ugc/engine to throw adapter acquisition error
vi.mock("@ugc/engine", () => {
  class MockEngine {
    static async create() {
      const err = new Error("Unable to acquire GPU adapter. WebGPU may be disabled or unsupported.");
      throw err;
    }
  }
  return { Engine: MockEngine };
});

// Pretend navigator.gpu exists so code reaches Engine.create path
Object.defineProperty(global.navigator as any, "gpu", { value: {}, configurable: true });

describe("RuntimeCanvas WebGPU adapter failure overlay", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it("shows friendly tips when adapter acquisition fails", async () => {
    const { getByText } = render(<RuntimeCanvas />);
    await waitFor(() => {
      expect(getByText(/Unable to acquire GPU adapter/i)).toBeTruthy();
      expect(getByText(/Użyj najnowszego Chrome\/Edge/i)).toBeTruthy();
      expect(getByText(/Direct3D 12/i)).toBeTruthy();
    });
  });
});


