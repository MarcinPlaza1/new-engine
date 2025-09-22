export type EditorShortcutAction =
  | "addCube"
  | "deleteSelected"
  | "deleteSelectedForce"
  | "duplicateSelected"
  | "groupSelected"
  | "renameSelected";

function isTypingTarget(target: EventTarget | null): boolean {
  const anyTarget = target as any;
  if (!anyTarget || typeof anyTarget !== "object") return false;
  const tag = typeof anyTarget.tagName === "string" ? anyTarget.tagName : undefined;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (anyTarget.isContentEditable === true) return true;
  const hasClosest = typeof anyTarget.closest === "function";
  if (hasClosest) {
    try {
      if (anyTarget.closest('[data-editor="text-input"], .monaco-editor, .input, .textarea')) return true;
    } catch {}
  }
  return false;
}

export function getEditorShortcutAction(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "target">): EditorShortcutAction | null {
  if (isTypingTarget(e.target)) {
    return null;
  }

  // Delete selected
  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "Delete") {
    return e.shiftKey ? "deleteSelectedForce" : "deleteSelected";
  }

  // Ctrl/Cmd + D => duplicate selected
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "d") {
    return "duplicateSelected";
  }

  // Ctrl/Cmd + N => add cube
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "n") {
    return "addCube";
  }

  // Ctrl/Cmd + G => group selected (scaffold)
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "g") {
    return "groupSelected";
  }

  // Ctrl/Cmd + R => rename selected
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "r") {
    return "renameSelected";
  }

  return null;
}


