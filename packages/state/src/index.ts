import { createWithEqualityFn } from "zustand/traditional";
import { immer } from "zustand/middleware/immer";
import type {
  MaterialDescriptor,
  MeshReference,
  PrimitiveType,
  SceneDescriptor,
  SceneEntityDescriptor,
  TransformData,
} from "@ugc/types";

export type Vec3 = TransformData["position"];
export type Euler = TransformData["rotation"];
export type SceneEntity = SceneEntityDescriptor;
export type SceneState = SceneDescriptor;

export interface EditorState {
  scenes: SceneState[];
  activeSceneId: string | null;
  selectedEntityId: string | null;
  isPlaying: boolean;
  setActiveScene: (sceneId: string) => void;
  selectEntity: (entityId: string | null) => void;
  updateEntityTransform: (entityId: string, transform: Partial<TransformData>) => void;
  updateEntityMaterial: (
    entityId: string,
    material: Partial<MaterialDescriptor> & {
      baseColor?: Vec3;
      emissiveColor?: Vec3;
    }
  ) => void;
  setEntityPrimitive: (entityId: string, primitive: PrimitiveType | undefined) => void;
  setEntityMesh: (entityId: string, mesh: MeshReference | null) => void;
  updateEntityScript: (entityId: string, script: string) => void;
  setScenes: (scenes: SceneState[]) => void;
  togglePlay: () => void;
}

function createDefaultMaterial(entity: SceneEntityDescriptor): MaterialDescriptor {
  const fallbackColor = entity.material?.baseColor ?? entity.color ?? ([0.8, 0.8, 0.8] as Vec3);
  return {
    baseColor: [...fallbackColor] as Vec3,
    baseColorAlpha: entity.material?.baseColorAlpha ?? 1,
    metallic: entity.material?.metallic ?? 0,
    roughness: entity.material?.roughness ?? 0.7,
    ambientOcclusion: entity.material?.ambientOcclusion ?? 1,
    emissiveColor: entity.material?.emissiveColor ? ([...entity.material.emissiveColor] as Vec3) : [0, 0, 0],
  };
}

const starterScene: SceneState = {
  id: "scene-main",
  name: "Starter Space",
  assetBaseUrl: "/assets",
  entities: [
    {
      id: "entity-cube",
      name: "Radiant Cube",
      primitive: "cube" satisfies PrimitiveType,
      transform: {
        position: [-2, 0.6, 0],
        rotation: [0, 0, 0],
        scale: [1.2, 1.2, 1.2],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.6);\n  const pulse = (Math.sin(Date.now() * 0.001) + 1) * 0.5;\n  entity.setBaseColor([0.92, 0.32 + 0.2 * pulse, 0.2]);\n}`,
      material: {
        baseColor: [0.92, 0.32, 0.2],
        baseColorAlpha: 1,
        metallic: 0.18,
        roughness: 0.35,
        ambientOcclusion: 1,
        emissiveColor: [0.04, 0.02, 0.02],
      },
    },
    {
      id: "entity-sphere",
      name: "Chrome Sphere",
      primitive: "sphere" satisfies PrimitiveType,
      transform: {
        position: [0, 0.75, -1.2],
        rotation: [0, 0, 0],
        scale: [1.1, 1.1, 1.1],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.3);\n}`,
      material: {
        baseColor: [0.25, 0.6, 0.95],
        baseColorAlpha: 1,
        metallic: 0.92,
        roughness: 0.18,
        ambientOcclusion: 1,
        emissiveColor: [0.01, 0.02, 0.08],
      },
    },
    {
      id: "entity-cylinder",
      name: "Matte Column",
      primitive: "cylinder" satisfies PrimitiveType,
      transform: {
        position: [2, 0.5, 0.8],
        rotation: [0, 0, 0],
        scale: [0.8, 1.4, 0.8],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.15);\n}`,
      material: {
        baseColor: [0.38, 0.85, 0.62],
        baseColorAlpha: 1,
        metallic: 0.05,
        roughness: 0.58,
        ambientOcclusion: 1,
        emissiveColor: [0, 0, 0],
      },
    },
    {
      id: "entity-imported",
      name: "Imported Torus",
      mesh: { uri: "meshes/torus.mesh.json" },
      transform: {
        position: [0, 0.35, 1.6],
        rotation: [1.5708, 0, 0],
        scale: [1.4, 1.4, 1.4],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.9);\n}`,
      material: {
        baseColor: [0.98, 0.85, 0.45],
        baseColorAlpha: 1,
        metallic: 0.54,
        roughness: 0.24,
        ambientOcclusion: 1,
        emissiveColor: [0.08, 0.06, 0.01],
      },
    },
    {
      id: "entity-ground",
      name: "Ground",
      primitive: "plane" satisfies PrimitiveType,
      transform: {
        position: [0, -0.5, 0],
        rotation: [0, 0, 0],
        scale: [10, 0.1, 10],
      },
      script: "",
      material: {
        baseColor: [0.08, 0.09, 0.1],
        baseColorAlpha: 1,
        metallic: 0,
        roughness: 0.95,
        ambientOcclusion: 1,
        emissiveColor: [0, 0, 0],
      },
    },
  ],
};

export const useEditorStore = createWithEqualityFn<EditorState>()(
  immer((set) => ({
    scenes: [starterScene],
    activeSceneId: starterScene.id,
    selectedEntityId: starterScene.entities[0].id,
    isPlaying: false,
    setActiveScene: (sceneId) =>
      set((state) => {
        if (state.scenes.some((scene) => scene.id === sceneId)) {
          state.activeSceneId = sceneId;
        }
      }),
    selectEntity: (entityId) =>
      set((state) => {
        state.selectedEntityId = entityId;
      }),
    updateEntityTransform: (entityId, transform) =>
      set((state) => {
        for (const scene of state.scenes) {
          const entity = scene.entities.find((e) => e.id === entityId);
          if (entity) {
            entity.transform = {
              position: transform.position ?? entity.transform.position,
              rotation: transform.rotation ?? entity.transform.rotation,
              scale: transform.scale ?? entity.transform.scale,
            };
            break;
          }
        }
      }),
    updateEntityMaterial: (entityId, material) =>
      set((state) => {
        for (const scene of state.scenes) {
          const entity = scene.entities.find((e) => e.id === entityId);
          if (entity) {
            const baseMaterial: MaterialDescriptor = entity.material
              ? {
                  baseColor: [...entity.material.baseColor] as Vec3,
                  baseColorAlpha: entity.material.baseColorAlpha ?? 1,
                  metallic: entity.material.metallic ?? 0,
                  roughness: entity.material.roughness ?? 0.7,
                  ambientOcclusion: entity.material.ambientOcclusion ?? 1,
                  emissiveColor: entity.material.emissiveColor
                    ? ([...entity.material.emissiveColor] as Vec3)
                    : [0, 0, 0],
                }
              : createDefaultMaterial(entity);
            const next: MaterialDescriptor = {
              ...baseMaterial,
              baseColor: material.baseColor
                ? ([...material.baseColor] as Vec3)
                : baseMaterial.baseColor,
              emissiveColor: material.emissiveColor
                ? ([...material.emissiveColor] as Vec3)
                : baseMaterial.emissiveColor,
              metallic: material.metallic ?? baseMaterial.metallic,
              roughness: material.roughness ?? baseMaterial.roughness,
              ambientOcclusion: material.ambientOcclusion ?? baseMaterial.ambientOcclusion,
              baseColorAlpha: material.baseColorAlpha ?? baseMaterial.baseColorAlpha,
            };
            entity.material = next;
            entity.color = undefined;
            break;
          }
        }
      }),
    setEntityPrimitive: (entityId, primitive) =>
      set((state) => {
        for (const scene of state.scenes) {
          const entity = scene.entities.find((e) => e.id === entityId);
          if (entity) {
            entity.primitive = primitive;
            break;
          }
        }
      }),
    setEntityMesh: (entityId, mesh) =>
      set((state) => {
        for (const scene of state.scenes) {
          const entity = scene.entities.find((e) => e.id === entityId);
          if (entity) {
            entity.mesh = mesh ? { ...mesh } : undefined;
            if (!mesh && !entity.primitive) {
              entity.primitive = "cube" as PrimitiveType;
            }
            break;
          }
        }
      }),
    updateEntityScript: (entityId, script) =>
      set((state) => {
        for (const scene of state.scenes) {
          const entity = scene.entities.find((e) => e.id === entityId);
          if (entity) {
            entity.script = script;
            break;
          }
        }
      }),
    setScenes: (scenes) =>
      set((state) => {
        state.scenes = scenes;
        state.activeSceneId = scenes[0]?.id ?? null;
        state.selectedEntityId = scenes[0]?.entities[0]?.id ?? null;
      }),
    togglePlay: () =>
      set((state) => {
        state.isPlaying = !state.isPlaying;
      }),
  }))
);

export const selectActiveScene = (state: EditorState) =>
  state.scenes.find((scene) => scene.id === state.activeSceneId) ?? null;

export const selectSelectedEntity = (state: EditorState) => {
  const activeScene = selectActiveScene(state);
  if (!activeScene) {
    return null;
  }
  return activeScene.entities.find((entity) => entity.id === state.selectedEntityId) ?? null;
};
