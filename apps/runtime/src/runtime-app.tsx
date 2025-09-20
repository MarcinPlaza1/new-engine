import { RuntimeCanvas } from "./runtime-canvas";

export function RuntimeApp() {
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
      <RuntimeCanvas />
    </div>
  );
}

