import { beforeEach, describe, expect, it } from "vitest";
import {
  selectActiveScene,
  selectSelectedEntity,
  selectEntityById,
  selectSceneById,
  selectActiveSceneEntities,
  useEditorStore,
  type Euler,
  type SceneEntity,
  type SceneState,
  type Vec3,
} from "./index";

const cloneVec3 = (value: Vec3): Vec3 => [...value] as Vec3;

const cloneEntity = (entity: SceneEntity): SceneEntity => ({
  ...entity,
  transform: {
    position: cloneVec3(entity.transform.position),
    rotation: [...entity.transform.rotation] as Euler,
    scale: cloneVec3(entity.transform.scale),
  },
  material: entity.material
    ? {
        ...entity.material,
        baseColor: cloneVec3(entity.material.baseColor),
        emissiveColor: entity.material.emissiveColor
          ? cloneVec3(entity.material.emissiveColor)
          : undefined,
      }
    : undefined,
  mesh: entity.mesh ? { ...entity.mesh } : undefined,
  color: entity.color ? cloneVec3(entity.color) : undefined,
});

const cloneScenes = (scenes: SceneState[]): SceneState[] =>
  scenes.map((scene) => ({
    ...scene,
    entities: scene.entities.map(cloneEntity),
  }));

const initialState = useEditorStore.getState();
const baseData = {
  scenes: cloneScenes(initialState.scenes),
  activeSceneId: initialState.activeSceneId,
  selectedEntityId: initialState.selectedEntityId,
  isPlaying: initialState.isPlaying,
};
const resetStore = () => {
  // Preserve existing action functions; reset only data fields
  useEditorStore.setState({
    scenes: cloneScenes(baseData.scenes),
    activeSceneId: baseData.activeSceneId,
    selectedEntityId: baseData.selectedEntityId,
    isPlaying: baseData.isPlaying,
  });
};

beforeEach(() => {
  resetStore();
});

describe("useEditorStore", () => {
  it("keeps the active scene unchanged when an unknown id is provided", () => {
    const { activeSceneId, setActiveScene } = useEditorStore.getState();

    setActiveScene("does-not-exist");

    expect(useEditorStore.getState().activeSceneId).toBe(activeSceneId);
  });

  it("merges partial transform updates", () => {
    const { scenes, updateEntityTransform } = useEditorStore.getState();
    const target = cloneEntity(scenes[0].entities[0]);

    updateEntityTransform(target.id, { position: [1, 2, 3] });

    const updated = selectSelectedEntity(useEditorStore.getState());
    expect(updated?.transform.position).toEqual([1, 2, 3]);
    expect(updated?.transform.rotation).toEqual(target.transform.rotation);
    expect(updated?.transform.scale).toEqual(target.transform.scale);
  });

  it("creates a material from legacy color data when none exists", () => {
    const scene: SceneState = {
      id: "legacy-material-scene",
      name: "Legacy",
      entities: [
        {
          id: "legacy-entity",
          name: "Legacy",
          mesh: { uri: "meshes/legacy.mesh.json" },
          transform: {
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
          script: "",
          color: [0.1, 0.2, 0.3],
        },
      ],
    };

    useEditorStore.getState().setScenes([scene]);
    useEditorStore.getState().updateEntityMaterial("legacy-entity", { roughness: 0.25 });

    const updated = useEditorStore.getState().scenes[0].entities[0];
    expect(updated.material).toMatchObject({
      baseColor: [0.1, 0.2, 0.3],
      roughness: 0.25,
      metallic: 0,
      ambientOcclusion: 1,
      baseColorAlpha: 1,
      emissiveColor: [0, 0, 0],
    });
    expect(updated.color).toBeUndefined();
  });

  it("restores a primitive when clearing a mesh reference", () => {
    const scene: SceneState = {
      id: "mesh-only-scene",
      name: "Mesh Only",
      entities: [
        {
          id: "mesh-only-entity",
          name: "Mesh Only",
          mesh: { uri: "meshes/only.mesh.json" },
          transform: {
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
          script: "",
        },
      ],
    };

    useEditorStore.getState().setScenes([scene]);
    useEditorStore.getState().setEntityMesh("mesh-only-entity", null);

    const updated = useEditorStore.getState().scenes[0].entities[0];
    expect(updated.mesh).toBeUndefined();
    expect(updated.primitive).toBe("cube");
  });

  it("tracks the selected entity for the active scene", () => {
    const state = useEditorStore.getState();
    const active = selectActiveScene(state);
    expect(active).not.toBeNull();
    const targetId = active?.entities[1]?.id;
    expect(targetId).toBeTruthy();

    state.selectEntity(targetId ?? null);

    const selected = selectSelectedEntity(useEditorStore.getState());
    expect(selected?.id).toBe(targetId);
  });

  it("resets active and selected identifiers when providing new scenes", () => {
    const scenes: SceneState[] = [
      {
        id: "scene-a",
        name: "Scene A",
        entities: [
          {
            id: "entity-a",
            name: "Entity A",
            primitive: "cube",
            transform: {
              position: [0, 0, 0],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
            },
            script: "",
          },
        ],
      },
      {
        id: "scene-b",
        name: "Scene B",
        entities: [
          {
            id: "entity-b",
            name: "Entity B",
            primitive: "sphere",
            transform: {
              position: [1, 0, 0],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
            },
            script: "",
          },
        ],
      },
    ];

    useEditorStore.getState().setScenes(scenes);

    const nextState = useEditorStore.getState();
    expect(nextState.activeSceneId).toBe("scene-a");
    expect(nextState.selectedEntityId).toBe("entity-a");
  });

  it("toggles playback state", () => {
    const { togglePlay } = useEditorStore.getState();
    expect(useEditorStore.getState().isPlaying).toBe(false);

    togglePlay();
    expect(useEditorStore.getState().isPlaying).toBe(true);

    togglePlay();
    expect(useEditorStore.getState().isPlaying).toBe(false);
  });

  it("adds and removes entities in the active scene", () => {
    const state = useEditorStore.getState();
    const active = selectActiveScene(state);
    expect(active).not.toBeNull();
    const sceneId = active?.id as string;
    const initialCount = active?.entities.length ?? 0;

    const newEntity: SceneEntity = {
      id: "unit-test-cube",
      name: "Unit Cube",
      primitive: "cube",
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      script: "export function onUpdate() {}",
    } as SceneEntity;

    state.addEntity(sceneId, newEntity);
    const afterAdd = selectActiveScene(useEditorStore.getState());
    expect(afterAdd?.entities.some((e) => e.id === "unit-test-cube")).toBe(true);
    expect(afterAdd?.entities.length).toBe(initialCount + 1);

    state.removeEntity(sceneId, "unit-test-cube");
    const afterRemove = selectActiveScene(useEditorStore.getState());
    expect(afterRemove?.entities.some((e) => e.id === "unit-test-cube")).toBe(false);
    expect(afterRemove?.entities.length).toBe(initialCount);
  });

  it("adds and removes scenes and updates active/selected accordingly", () => {
    const store = useEditorStore.getState();
    const initialCount = store.scenes.length;
    const newScene: SceneState = {
      id: "scene-extra",
      name: "Extra",
      assetBaseUrl: "/assets",
      entities: [
        {
          id: "extra-entity",
          name: "Extra Entity",
          primitive: "cube",
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          script: "",
        },
      ],
    };
    store.addScene(newScene);
    expect(useEditorStore.getState().scenes.length).toBe(initialCount + 1);
    // active remains unchanged because it was already set
    expect(useEditorStore.getState().activeSceneId).toBe(baseData.activeSceneId);

    // Remove the active scene; should move to the first remaining or null
    const toRemove = useEditorStore.getState().activeSceneId!;
    useEditorStore.getState().removeScene(toRemove);
    const afterRemove = useEditorStore.getState();
    if (initialCount + 1 - 1 > 0) {
      expect(afterRemove.activeSceneId).toBe(afterRemove.scenes[0].id);
      expect(afterRemove.selectedEntityId).toBe(afterRemove.scenes[0].entities[0]?.id ?? null);
    } else {
      expect(afterRemove.activeSceneId).toBeNull();
      expect(afterRemove.selectedEntityId).toBeNull();
    }
  });

  it("renames scene and sets asset base URL (including clearing)", () => {
    const store = useEditorStore.getState();
    const scene = store.scenes[0];
    store.renameScene(scene.id, "Renamed Scene");
    expect(useEditorStore.getState().scenes[0].name).toBe("Renamed Scene");
    store.setSceneAssetBaseUrl(scene.id, "/new-assets");
    expect(useEditorStore.getState().scenes[0].assetBaseUrl).toBe("/new-assets");
    store.setSceneAssetBaseUrl(scene.id, undefined);
    expect(useEditorStore.getState().scenes[0].assetBaseUrl).toBeUndefined();
  });

  it("adds, duplicates, renames, reorders and removes entities", () => {
    const s = useEditorStore.getState();
    const sceneId = s.activeSceneId!;
    const baseEntity = cloneEntity(s.scenes.find((x) => x.id === sceneId)!.entities[0]);
    const newEntity = { ...baseEntity, id: "new-entity", name: "New Entity" };
    s.addEntity(sceneId, newEntity);
    let scene = useEditorStore.getState().scenes.find((x) => x.id === sceneId)!;
    expect(scene.entities.some((e) => e.id === "new-entity")).toBe(true);

    s.duplicateEntity(sceneId, "new-entity");
    scene = useEditorStore.getState().scenes.find((x) => x.id === sceneId)!;
    const dup = scene.entities.find((e) => e.id.startsWith("new-entity-copy"));
    expect(dup?.name.endsWith("(Copy)")).toBe(true);

    s.renameEntity(sceneId, "new-entity", "Renamed Entity");
    scene = useEditorStore.getState().scenes.find((x) => x.id === sceneId)!;
    expect(scene.entities.find((e) => e.id === "new-entity")?.name).toBe("Renamed Entity");

    // Move renamed entity to index 0
    s.reorderEntity(sceneId, "new-entity", 0);
    scene = useEditorStore.getState().scenes.find((x) => x.id === sceneId)!;
    expect(scene.entities[0].id).toBe("new-entity");

    // Remove selected entity and ensure selection updates
    useEditorStore.getState().selectEntity("new-entity");
    s.removeEntity(sceneId, "new-entity");
    const next = useEditorStore.getState();
    const stillExists = next.scenes.find((x) => x.id === sceneId)!.entities.some((e) => e.id === "new-entity");
    expect(stillExists).toBe(false);
    // After removal selection should point to first entity or null
    const firstId = next.scenes.find((x) => x.id === sceneId)!.entities[0]?.id ?? null;
    expect(next.selectedEntityId).toBe(firstId);
  });

  it("updates entity physics and can clear it", () => {
    const store = useEditorStore.getState();
    const sceneId = store.activeSceneId!;
    const entityId = store.scenes.find((s) => s.id === sceneId)!.entities[0].id;
    store.updateEntityPhysics(sceneId, entityId, {
      body: "dynamic",
      collider: { kind: "box", halfExtents: [0.5, 0.5, 0.5], friction: 0.8 },
      groups: { membership: 0xffff, mask: 0xffff },
      material: { friction: 0.6, restitution: 0.1 },
    } as any);
    let entity = useEditorStore.getState().scenes.find((s) => s.id === sceneId)!.entities.find((e) => e.id === entityId)!;
    expect(entity.physics?.body).toBe("dynamic");
    store.updateEntityPhysics(sceneId, entityId, null);
    entity = useEditorStore.getState().scenes.find((s) => s.id === sceneId)!.entities.find((e) => e.id === entityId)!;
    expect(entity.physics).toBeUndefined();
  });

  it("provides selectors for scenes and entities", () => {
    const state = useEditorStore.getState();
    const active = selectActiveScene(state);
    expect(active).not.toBeNull();
    if (!active) return;
    const entity = active.entities[0];
    expect(selectSceneById(state, active.id)?.id).toBe(active.id);
    expect(selectEntityById(state, entity.id)?.id).toBe(entity.id);
    expect(selectActiveSceneEntities(state).length).toBe(active.entities.length);
  });
});