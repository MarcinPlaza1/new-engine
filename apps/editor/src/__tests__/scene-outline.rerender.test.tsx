/* @vitest-environment jsdom */
import { describe, it, expect } from "vitest";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { useEditorStore, type SceneEntity } from "@ugc/state";
import { SceneOutline } from "../components/SceneOutline";

function addEntityHelper(name: string) {
  const state = useEditorStore.getState();
  const sceneId = state.activeSceneId!;
  const entity: SceneEntity = {
    id: `e-${Math.random().toString(36).slice(2, 7)}`,
    name,
    primitive: "cube",
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    script: "export function onUpdate(){}",
  } as SceneEntity;
  state.addEntity(sceneId, entity);
}

describe("SceneOutline rerender on entities change", () => {
  it("updates list when entities are added without changing scene id", async () => {
    render(<SceneOutline />);

    // Initial entities count
    const beforeButtons = screen.getAllByRole("button");

    addEntityHelper("Foo");

    // Re-query; list should include new entity name
    const afterFoo = await screen.findByRole("button", { name: /Foo/ });
    expect(afterFoo).toBeTruthy();

    addEntityHelper("Bar");
    const afterBar = await screen.findByRole("button", { name: /Bar/ });
    expect(afterBar).toBeTruthy();

    // Ensure count increased at least by 2 among buttons (cannot be exact because there are scene and action buttons too)
    const afterButtons = screen.getAllByRole("button");
    expect(afterButtons.length).toBeGreaterThan(beforeButtons.length);
  });
});

describe("SceneOutline Delete button guard", () => {
  it("disables Delete when selected entity isn't in active scene", async () => {
    // Ensure two scenes exist
    const store = useEditorStore.getState();
    const firstSceneId = store.activeSceneId!;
    const otherSceneId = "temp-scene";
    if (!store.scenes.some((s) => s.id === otherSceneId)) {
      store.addScene({ id: otherSceneId, name: "Temp", entities: [] } as any);
    }

    // Add entity to the other scene and select it
    const foreignEntityId = "foreign-entity";
    store.addEntity(otherSceneId, {
      id: foreignEntityId,
      name: "Foreign",
      primitive: "cube",
      transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
      script: "",
    } as any);
    store.selectEntity(foreignEntityId);

    // Keep active scene as the first
    store.setActiveScene(firstSceneId);

    const { container } = render(<SceneOutline />);

    const deleteBtns = within(container).getAllByRole("button", { name: /Delete Selected/i });
    expect((deleteBtns[0] as HTMLButtonElement).disabled).toBe(true);
  });
});


