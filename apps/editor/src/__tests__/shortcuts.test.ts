import { describe, it, expect } from "vitest";
import { getEditorShortcutAction } from "../shortcuts";

const target: any = { tagName: "DIV" };

describe("getEditorShortcutAction", () => {
  it("returns null when typing into inputs", () => {
    const input: any = { tagName: "INPUT" };
    expect(getEditorShortcutAction({ key: "Delete", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: input })).toBeNull();
  });

  it("detects Delete key", () => {
    expect(getEditorShortcutAction({ key: "Delete", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target })).toBe("deleteSelected");
    expect(getEditorShortcutAction({ key: "Delete", ctrlKey: false, metaKey: false, altKey: false, shiftKey: true, target })).toBe("deleteSelectedForce");
  });

  it("detects Ctrl/Cmd+D", () => {
    expect(getEditorShortcutAction({ key: "d", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target })).toBe("duplicateSelected");
    expect(getEditorShortcutAction({ key: "D", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false, target })).toBe("duplicateSelected");
  });

  it("detects Ctrl/Cmd+N", () => {
    expect(getEditorShortcutAction({ key: "n", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target })).toBe("addCube");
    expect(getEditorShortcutAction({ key: "N", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false, target })).toBe("addCube");
  });

  it("detects Ctrl/Cmd+G and Ctrl/Cmd+R", () => {
    expect(getEditorShortcutAction({ key: "g", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target })).toBe("groupSelected");
    expect(getEditorShortcutAction({ key: "G", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false, target })).toBe("groupSelected");
    expect(getEditorShortcutAction({ key: "r", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target })).toBe("renameSelected");
    expect(getEditorShortcutAction({ key: "R", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false, target })).toBe("renameSelected");
  });
});


