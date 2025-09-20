import { useEffect, useState } from "react";
import { RuntimeCanvas } from "./runtime-canvas";
import { RuntimeFollowCanvas } from "./runtime-canvas.follow";

export function RuntimeApp() {
  const [mode, setMode] = useState<"orbit" | "follow">("follow");
  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <header
        style={{
          padding: "12px 18px",
          borderBottom: "1px solid #1f1f1f",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "rgba(0,0,0,0.6)",
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Voxel Runtime</div>
          <div style={{ fontSize: 11, color: "#9c9c9c" }}>Voxel-only preview build</div>
        </div>
        <div style={{ fontSize: 12, color: "#9c9c9c" }}>Latency: ~24ms</div>
      </header>
      <div style={{ display: "flex", gap: 8, padding: "8px 12px", alignItems: "center", background: "rgba(0,0,0,0.6)", borderBottom: "1px solid #1f1f1f" }}>
        <ModeToggle mode={mode} onChangeMode={setMode} />
      </div>
      <Content mode={mode} />
    </div>
  );
}

function ModeToggle({ mode, onChangeMode }: { mode: "orbit" | "follow"; onChangeMode: (m: "orbit" | "follow") => void }) {
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span style={{ fontSize: 12, color: "#9c9c9c" }}>Mode</span>
      <select value={mode} onChange={(e) => onChangeMode(e.currentTarget.value as any)}>
        <option value="orbit">Editor (Orbit)</option>
        <option value="follow">Runtime (Follow)</option>
      </select>
    </label>
  );
}

function Content({ mode }: { mode: "orbit" | "follow" }) {
  return mode === "follow" ? <RuntimeFollowCanvas /> : <RuntimeCanvas />;
}

