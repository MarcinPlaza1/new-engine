import { useCallback, useMemo } from "react";
import { useEditorStore, type SceneEntity } from "@ugc/state";

export function SceneOutline() {
  const scenes = useEditorStore((state) => state.scenes);
  const selectedEntityId = useEditorStore((state) => state.selectedEntityId);
  const selectEntity = useEditorStore((state) => state.selectEntity);
  const setActiveScene = useEditorStore((state) => state.setActiveScene);
  const addEntity = useEditorStore((state) => state.addEntity);
  const removeEntity = useEditorStore((state) => state.removeEntity);
  const activeSceneId = useEditorStore((state) => state.activeSceneId);
  const activeScene = useMemo(() => scenes.find((s) => s.id === activeSceneId) ?? null, [scenes, activeSceneId]);
  const isSelectedInActiveScene = useMemo(() => {
    if (!activeScene || !selectedEntityId) return false;
    return activeScene.entities.some((e) => e.id === selectedEntityId);
  }, [activeScene, selectedEntityId]);

  const handleAddCube = useCallback(() => {
    if (!activeScene) return;
    const idBase = ((globalThis as any).crypto?.randomUUID?.() ?? `cube-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`) as string;
    const baseName = "Cube";
    const count = activeScene.entities.filter((e) => e.name.startsWith(baseName)).length;
    const nextName = count ? `${baseName} ${count + 1}` : baseName;
    const entity: SceneEntity = {
      id: idBase,
      name: nextName,
      primitive: "cube",
      transform: {
        position: [0, 0.5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      script: "export function onUpdate() {}",
    } as SceneEntity;
    addEntity(activeScene.id, entity);
    selectEntity(idBase);
  }, [activeScene, addEntity]);

  const handleDeleteSelected = useCallback(() => {
    if (!activeScene || !selectedEntityId) return;
    const belongs = activeScene.entities.some((e) => e.id === selectedEntityId);
    if (!belongs) return;
    removeEntity(activeScene.id, selectedEntityId);
  }, [activeScene, selectedEntityId, removeEntity]);

  return (
    <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        {scenes.map((scene) => (
          <button
            key={scene.id}
            onClick={() => setActiveScene(scene.id)}
            style={{
              width: "100%",
              textAlign: "left",
              padding: "6px 8px",
              marginBottom: 6,
              borderRadius: 6,
              border: scene.id === activeScene?.id ? "1px solid #3cd3a7" : "1px solid transparent",
              background: scene.id === activeScene?.id ? "rgba(50, 211, 153, 0.12)" : "rgba(255,255,255,0.03)",
              color: "#f4f4f4",
              cursor: "pointer",
            }}
          >
            {scene.name}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={handleAddCube}
          style={{
            padding: "6px 10px",
            borderRadius: 6,
            border: "1px solid #2a2a2a",
            background: "rgba(255,255,255,0.04)",
            color: "#eaeaea",
            cursor: "pointer",
          }}
        >
          Add Cube
        </button>
        <button
          onClick={handleDeleteSelected}
          disabled={!isSelectedInActiveScene}
          style={{
            padding: "6px 10px",
            borderRadius: 6,
            border: "1px solid #2a2a2a",
            background: isSelectedInActiveScene ? "rgba(255, 85, 85, 0.12)" : "rgba(255,255,255,0.02)",
            color: isSelectedInActiveScene ? "#ff9a9a" : "#8a8a8a",
            cursor: isSelectedInActiveScene ? "pointer" : "not-allowed",
          }}
        >
          Delete Selected
        </button>
      </div>
      <div style={{
        borderTop: "1px solid #1f1f1f",
        paddingTop: 8,
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}>
        {activeScene?.entities.map((entity) => (
          <button
            key={entity.id}
            onClick={() => selectEntity(entity.id)}
            style={{
              width: "100%",
              textAlign: "left",
              padding: "6px 8px",
              borderRadius: 6,
              border: entity.id === selectedEntityId ? "1px solid #32d399" : "1px solid transparent",
              background: entity.id === selectedEntityId ? "rgba(50, 211, 153, 0.18)" : "rgba(255,255,255,0.02)",
              color: "#dcdcdc",
              cursor: "pointer",
            }}
          >
            {entity.name}
          </button>
        ))}
      </div>
    </div>
  );
}
