import Editor from "@monaco-editor/react";
import { useEditorStore, selectSelectedEntity } from "@ugc/state";

export function ScriptEditor() {
  const entity = useEditorStore(selectSelectedEntity);
  const updateScript = useEditorStore((state) => state.updateEntityScript);

  if (!entity) {
    return (
      <div style={{ padding: 16, fontSize: 12, color: "#8a8a8a" }}>
        Select an object to edit its behaviour script.
      </div>
    );
  }

  return (
    <Editor
      height="100%"
      defaultLanguage="typescript"
      theme="vs-dark"
      value={entity.script}
      onChange={(value) => updateScript(entity.id, value ?? "")}
      options={{
        fontSize: 13,
        minimap: { enabled: false },
        smoothScrolling: true,
        automaticLayout: true,
      }}
    />
  );
}
