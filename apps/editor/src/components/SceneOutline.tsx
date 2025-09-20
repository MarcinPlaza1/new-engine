import { useMemo } from "react";
import { useEditorStore, selectActiveScene } from "@ugc/state";

export function SceneOutline() {
  const scenes = useEditorStore((state) => state.scenes);
  const selectedEntityId = useEditorStore((state) => state.selectedEntityId);
  const selectEntity = useEditorStore((state) => state.selectEntity);
  const setActiveScene = useEditorStore((state) => state.setActiveScene);
  const activeScene = useEditorStore(selectActiveScene, (a, b) => a?.id === b?.id);

  const sceneItems = useMemo(() => scenes, [scenes]);

  return (
    <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        {sceneItems.map((scene) => (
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
