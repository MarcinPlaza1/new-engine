/* @vitest-environment jsdom */
import { describe, it, expect } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { useEditorStore } from "@ugc/state";
import { SceneOutline } from "../components/SceneOutline";

describe("SceneOutline Add Cube UX", () => {
  it("auto-increments name and auto-selects the new entity", async () => {
    // Ensure store is in a clean state per test runner defaults
    const { container } = render(<SceneOutline />);

    // Click Add Cube twice
    const addBtn = screen.getByRole("button", { name: /Add Cube/i });
    fireEvent.click(addBtn);
    fireEvent.click(addBtn);

    // Expect both names to exist (Cube and Cube 2)
    expect(await screen.findByRole("button", { name: /^Cube$/ }));
    expect(await screen.findByRole("button", { name: /^Cube 2$/ }));

    // The second add should be selected now
    const state = useEditorStore.getState();
    const selectedId = state.selectedEntityId;
    const active = state.scenes.find((s) => s.id === state.activeSceneId)!;
    const selected = active.entities.find((e) => e.id === selectedId);
    expect(selected?.name).toBe("Cube 2");
  });
});
