import { useEffect, useRef, useState } from "react";
import { Engine } from "@ugc/engine";
import { rotateVectorByYaw, normalize2, accelerateTowardsXZ, moveTowards, moveTowardsAngle } from "./utils/movement";

export function RuntimeFollowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const [metrics, setMetrics] = useState<{ fps: number; frameTime: number; drawCalls: number } | null>(null);
  const [running, setRunning] = useState(true);
  const runningRef = useRef(true);
  const hudVisibleRef = useRef(false);
  const gridEnabledRef = useRef(true);
  const boundsEnabledRef = useRef(false);
  const workerEnabledRef = useRef(false);
  const [gridEnabled, setGridEnabled] = useState<boolean>(gridEnabledRef.current);
  const [boundsEnabled, setBoundsEnabled] = useState<boolean>(boundsEnabledRef.current);
  const [workerEnabled, setWorkerEnabled] = useState<boolean>(workerEnabledRef.current);
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  const orbitRef = useRef({ yaw: Math.PI, pitch: 0.0, distance: 6, baseHeight: 2 });
  const orbitTargetRef = useRef({ yaw: Math.PI, pitch: 0.0, distance: 6 });
  const [helpVisible, setHelpVisible] = useState(false);
  const helpVisibleRef = useRef(false);

  const applyFollowOffset = () => {
    const o = orbitRef.current;
    const cp = Math.cos(o.pitch);
    const sp = Math.sin(o.pitch);
    const sy = Math.sin(o.yaw);
    const cy = Math.cos(o.yaw);
    const dx = cp * sy * o.distance;
    const dy = o.baseHeight + sp * o.distance;
    const dz = cp * cy * o.distance;
    try { engineRef.current?.setCameraFollowParams({ offset: [dx, dy, dz] as any }); } catch {}
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) return;
    if (!("gpu" in navigator)) { setError("WebGPU not supported"); return; }
    let cancelled = false;
    // Handlers assigned after engine init so we can remove them on cleanup
    let onPointerLockChange: any;
    let onCanvasClick: any;
    let onMouseMove: any;
    let onWheel: any;
    let onKeyDown: any;
    let onKeyUp: any;
    (async () => {
      try {
        // Input-driven movement: WASD (XZ), Space jump on ground (with smoothing)
        const moveSpeed = 6; // m/s target
        const accel = 28; // m/s^2
        const decel = 36; // m/s^2
        const hooks = {
          onFrame: (dt?: number) => {
            if (typeof dt !== "number") return;
            // Update HUD metrics if visible
            const m = engineRef.current?.getMetrics?.();
            if (m && hudVisibleRef.current) setMetrics(m as any);
            // Smooth orbit towards target (yaw/pitch/distance)
            {
              const yawRate = 8.0; // rad/s
              const pitchRate = 8.0; // rad/s
              const zoomRate = 24.0; // units/s
              const o = orbitRef.current;
              const t = orbitTargetRef.current;
              const ny = moveTowardsAngle(o.yaw, t.yaw, yawRate * dt);
              const np = moveTowardsAngle(o.pitch, t.pitch, pitchRate * dt);
              const nd = moveTowards(o.distance, t.distance, zoomRate * dt);
              if (Math.abs(ny - o.yaw) > 1e-5 || Math.abs(np - o.pitch) > 1e-5 || Math.abs(nd - o.distance) > 1e-4) {
                o.yaw = ny;
                o.pitch = Math.max(-1.3, Math.min(1.3, np));
                o.distance = Math.max(1, Math.min(40, nd));
                applyFollowOffset();
              }
            }
            // Movement when running only
            if (!runningRef.current) return;
            const k = keysRef.current;
            let x = 0, z = 0;
            if (k["KeyW"]) z -= 1;
            if (k["KeyS"]) z += 1;
            if (k["KeyA"]) x -= 1;
            if (k["KeyD"]) x += 1;
            const { x: nx, z: nz } = normalize2(x, z);
            const { worldX, worldZ } = rotateVectorByYaw(nx, nz, orbitRef.current.yaw);
            const targetVx = worldX * moveSpeed;
            const targetVz = worldZ * moveSpeed;
            const pid = (engineRef.current as any)?._playerId as string | undefined;
            if (!pid || !engineRef.current) return;
            const v = (engineRef.current.getBodyLinearVelocity(pid) ?? [0, 0, 0]) as [number, number, number];
            const horiz = accelerateTowardsXZ(v[0], v[2], targetVx, targetVz, dt, accel, decel);
            const next: [number, number, number] = [horiz.x, v[1], horiz.z];
            if (k["Space"] && Math.abs(v[1]) < 0.05) {
              next[1] = 5;
            }
            engineRef.current.setBodyLinearVelocity(pid, next);
          }
        } as const;
        const engine = await Engine.create({ canvas, hooks });
        if (cancelled) { engine.stop(); return; }
        engineRef.current = engine;
        // Initialize an empty scene before adding any entities
        await engine.loadScene({ id: "runtime", name: "Runtime", entities: [] } as any);
        await engine.enablePhysics({ gravity: [0, -9.81, 0] });

        // Spawn ground plane collider (fixed)
        const ground = {
          id: "ground",
          name: "Ground",
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [10, 0.1, 10] },
          primitive: "cube",
          color: [0.4, 0.6, 0.8],
        } as any;
        await engine.addEntity(ground as any);
        engine.addRigidBody("ground", { type: "fixed" }, { shape: { kind: "box", halfExtents: [5, 0.05, 5] }, friction: 0.9, restitution: 0.0 });

        // Spawn player capsule approximated by a box (simple)
        const playerId = "player";
        const player = {
          id: playerId,
          name: "Player",
          transform: { position: [0, 2, 0], rotation: [0, 0, 0], scale: [0.4, 1.0, 0.4] },
          primitive: "cube",
          color: [0.95, 0.9, 0.2],
        } as any;
        await engine.addEntity(player as any);
        engine.addRigidBody(playerId, { type: "dynamic", lockRotations: true, linearDamping: 0.0, angularDamping: 0.9 }, { shape: { kind: "box", halfExtents: [0.4, 1.0, 0.4] }, friction: 0.8, restitution: 0.0 });
        (engine as any)._playerId = playerId;

        // Follow player with third-person offset computed from orbit state
        {
          const o = orbitRef.current;
          orbitTargetRef.current = { yaw: o.yaw, pitch: o.pitch, distance: o.distance };
          const cp = Math.cos(o.pitch);
          const sp = Math.sin(o.pitch);
          const sy = Math.sin(o.yaw);
          const cy = Math.cos(o.yaw);
          const dx = cp * sy * o.distance;
          const dy = o.baseHeight + sp * o.distance;
          const dz = cp * cy * o.distance;
          engine.setCameraFollowTarget(playerId, { offset: [dx, dy, dz] as any, smooth: 10, collide: { enabled: true, radius: 0.25, minDistance: 0.8, backoff: 0.05 } as any });
        }

        // Apply initial toggles
        engine.setGridEnabled(gridEnabledRef.current);
        engine.setShowChunkBounds(boundsEnabledRef.current, 32);
        engine.setMicroMeshingEnabled(workerEnabledRef.current);

        // Pointer lock + orbit controls
        const sensitivity = 0.002;
        const clampPitch = (v: number) => Math.max(-1.3, Math.min(1.3, v));
        onPointerLockChange = () => {
          const canvasEl = canvasRef.current;
          const isLocked = !!canvasEl && document.pointerLockElement === canvasEl;
          lockedRef.current = isLocked;
          setLocked(isLocked);
        };
        onCanvasClick = () => {
          if (!lockedRef.current) {
            try { (canvas as any).requestPointerLock?.(); } catch {}
          }
        };
        onMouseMove = (e: MouseEvent) => {
          if (!lockedRef.current) return;
          orbitTargetRef.current.yaw += (e as any).movementX * sensitivity;
          orbitTargetRef.current.pitch = clampPitch(orbitTargetRef.current.pitch - (e as any).movementY * sensitivity);
          // Immediate preview: apply follow offset from target orbit values
          try {
            const ot = orbitTargetRef.current;
            const cp = Math.cos(ot.pitch);
            const sp = Math.sin(ot.pitch);
            const sy = Math.sin(ot.yaw);
            const cy = Math.cos(ot.yaw);
            const dx = cp * sy * orbitRef.current.distance;
            const dy = orbitRef.current.baseHeight + sp * orbitRef.current.distance;
            const dz = cp * cy * orbitRef.current.distance;
            engineRef.current?.setCameraFollowParams({ offset: [dx, dy, dz] as any });
          } catch {}
        };
        onWheel = (e: WheelEvent) => {
          if (!lockedRef.current) return;
          e.preventDefault();
          const d = orbitTargetRef.current.distance * (1 + Math.sign(e.deltaY) * 0.1);
          orbitTargetRef.current.distance = Math.max(1, Math.min(40, d));
          // Immediate preview: apply follow offset from target orbit values
          try {
            const ot = orbitTargetRef.current;
            const cp = Math.cos(ot.pitch);
            const sp = Math.sin(ot.pitch);
            const sy = Math.sin(ot.yaw);
            const cy = Math.cos(ot.yaw);
            const dx = cp * sy * ot.distance;
            const dy = orbitRef.current.baseHeight + sp * ot.distance;
            const dz = cp * cy * ot.distance;
            engineRef.current?.setCameraFollowParams({ offset: [dx, dy, dz] as any });
          } catch {}
        };
        document.addEventListener("pointerlockchange", onPointerLockChange as any);
        canvas.addEventListener("click", onCanvasClick);
        document.addEventListener("mousemove", onMouseMove);
        canvas.addEventListener("wheel", onWheel as any, { passive: false } as any);

        // Keyboard
        const isTextInput = (el: Element | null) => {
          if (!el) return false; const tag = el.tagName?.toLowerCase();
          return (el as HTMLElement).isContentEditable || tag === "input" || tag === "textarea" || tag === "select";
        };
        onKeyDown = (e: KeyboardEvent) => {
          if (isTextInput(document.activeElement)) return;
          if (e.code === "Space") e.preventDefault();
          // Handle one-shot toggles (ignore repeats)
          if (!e.repeat) {
            if (e.code === "F2") {
              hudVisibleRef.current = !hudVisibleRef.current;
              setHudVisible(hudVisibleRef.current);
            } else if ((e.code === "Slash" && e.shiftKey) || (e.key === "?")) {
              // Toggle Help overlay with '?' key (Shift + '/'), prevent browser help
              e.preventDefault();
              helpVisibleRef.current = !helpVisibleRef.current;
              setHelpVisible(helpVisibleRef.current);
            } else if (e.code === "KeyG") {
              gridEnabledRef.current = !gridEnabledRef.current;
              setGridEnabled(gridEnabledRef.current);
              try { engineRef.current?.setGridEnabled(gridEnabledRef.current); } catch {}
            } else if (e.code === "KeyB") {
              boundsEnabledRef.current = !boundsEnabledRef.current;
              setBoundsEnabled(boundsEnabledRef.current);
              try { engineRef.current?.setShowChunkBounds(boundsEnabledRef.current, 32); } catch {}
            } else if (e.code === "KeyM") {
              workerEnabledRef.current = !workerEnabledRef.current;
              setWorkerEnabled(workerEnabledRef.current);
              try { engineRef.current?.setMicroMeshingEnabled(workerEnabledRef.current); } catch {}
            } else if (e.code === "KeyL") {
              const c = canvasRef.current;
              if (!c) return;
              if (!lockedRef.current) {
                try { (c as any).requestPointerLock?.(); } catch {}
              } else {
                try { (document as any).exitPointerLock?.(); } catch {}
              }
            } else if (e.code === "KeyP") {
              // Pause/Resume: stop/start engine render loop
              if (runningRef.current) {
                try { engineRef.current?.stop(); } catch {}
                runningRef.current = false;
                setRunning(false);
              } else {
                try { engineRef.current?.start(); } catch {}
                runningRef.current = true;
                setRunning(true);
              }
            }
          }
          keysRef.current[e.code] = true;
        };
        onKeyUp = (e: KeyboardEvent) => { keysRef.current[e.code] = false; };
        window.addEventListener("keydown", onKeyDown as any, { passive: false } as any);
        window.addEventListener("keyup", onKeyUp as any, { passive: true } as any);

        engine.start();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Runtime init error");
      }
    })();
    return () => {
      cancelled = true;
      engineRef.current?.stop();
      engineRef.current = null;
      try {
        document.removeEventListener("pointerlockchange", onPointerLockChange as any);
        if (canvas) {
          canvas.removeEventListener("click", onCanvasClick as any);
          canvas.removeEventListener("wheel", onWheel as any);
        }
        document.removeEventListener("mousemove", onMouseMove as any);
        // Remove keyboard listeners
        window.removeEventListener("keydown", onKeyDown as any);
        window.removeEventListener("keyup", onKeyUp as any);
      } catch {}
    };
  }, []);

  // Toolbar actions (clickable UI)
  const onToggleGrid = () => {
    gridEnabledRef.current = !gridEnabledRef.current;
    setGridEnabled(gridEnabledRef.current);
    try { engineRef.current?.setGridEnabled(gridEnabledRef.current); } catch {}
  };
  const onToggleBounds = () => {
    boundsEnabledRef.current = !boundsEnabledRef.current;
    setBoundsEnabled(boundsEnabledRef.current);
    try { engineRef.current?.setShowChunkBounds(boundsEnabledRef.current, 32); } catch {}
  };
  const onToggleWorker = () => {
    workerEnabledRef.current = !workerEnabledRef.current;
    setWorkerEnabled(workerEnabledRef.current);
    try { engineRef.current?.setMicroMeshingEnabled(workerEnabledRef.current); } catch {}
  };
  const onToggleRunning = () => {
    if (runningRef.current) {
      try { engineRef.current?.stop(); } catch {}
      runningRef.current = false;
      setRunning(false);
    } else {
      try { engineRef.current?.start(); } catch {}
      runningRef.current = true;
      setRunning(true);
    }
  };
  const onToggleLock = () => {
    const c = canvasRef.current;
    if (!c) return;
    if (!lockedRef.current) {
      try { (c as any).requestPointerLock?.(); } catch {}
    } else {
      try { (document as any).exitPointerLock?.(); } catch {}
    }
  };
  const onToggleHelp = () => {
    helpVisibleRef.current = !helpVisibleRef.current;
    setHelpVisible(helpVisibleRef.current);
  };

  return (
    <div style={{ flex: 1, position: "relative", background: "#050505" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} />

      {/* Toolbar */}
      <div
        data-testid="toolbar"
        style={{ position: "absolute", left: 16, top: 16, display: "flex", gap: 8, alignItems: "center", padding: "6px 10px", background: "rgba(0,0,0,0.6)", borderRadius: 6, fontSize: 12, color: "#ddd" }}
      >
        <button data-testid="btn-grid" onClick={onToggleGrid} style={{ background: "#1a1a1a", color: "#ddd", border: "1px solid #333", borderRadius: 4, padding: "4px 8px", cursor: "pointer" }}>Grid: {gridEnabled ? "ON" : "OFF"}</button>
        <button data-testid="btn-bounds" onClick={onToggleBounds} style={{ background: "#1a1a1a", color: "#ddd", border: "1px solid #333", borderRadius: 4, padding: "4px 8px", cursor: "pointer" }}>Bounds: {boundsEnabled ? "ON" : "OFF"}</button>
        <button data-testid="btn-worker" onClick={onToggleWorker} style={{ background: "#1a1a1a", color: "#ddd", border: "1px solid #333", borderRadius: 4, padding: "4px 8px", cursor: "pointer" }}>Worker: {workerEnabled ? "ON" : "OFF"}</button>
        <button data-testid="btn-running" onClick={onToggleRunning} style={{ background: running ? "#1f3a1f" : "#3a1f1f", color: "#ddd", border: "1px solid #333", borderRadius: 4, padding: "4px 8px", cursor: "pointer" }}>{running ? "Pause" : "Resume"}</button>
        <button data-testid="btn-lock" onClick={onToggleLock} style={{ background: locked ? "#1f3a1f" : "#1a1a1a", color: "#ddd", border: "1px solid #333", borderRadius: 4, padding: "4px 8px", cursor: "pointer" }}>Lock: {locked ? "ON" : "OFF"}</button>
        <button data-testid="btn-help" onClick={onToggleHelp} title="Show help (?)" style={{ background: "#1a1a1a", color: "#ddd", border: "1px solid #333", borderRadius: 4, padding: "4px 8px", cursor: "pointer" }}>?</button>
      </div>

      {/* HUD */}
      {hudVisible ? (
        <div data-testid="hud" style={{ position: "absolute", left: 16, bottom: 16, padding: "6px 10px", background: "rgba(0,0,0,0.6)", borderRadius: 6, fontSize: 12, color: "#ddd", display: "flex", flexDirection: "column", gap: 6 }}>
          <div>{metrics ? `${metrics.fps.toFixed(0)} FPS · ${metrics.frameTime.toFixed(2)} ms · ${metrics.drawCalls} DC` : ""}</div>
          <div style={{ fontSize: 11, color: "#9c9c9c" }}>
            G: Grid {gridEnabled ? "ON" : "OFF"} · B: Bounds {boundsEnabled ? "ON" : "OFF"} · M: Worker {workerEnabled ? "ON" : "OFF"} · P: {running ? "Pause" : "Resume"} · L: Lock {locked ? "ON" : "OFF"}
          </div>
        </div>
      ) : null}

      {/* Help Overlay */}
      {helpVisible ? (
        <div data-testid="help" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.7)", color: "#ddd", fontSize: 14, padding: 24 }}>
          <div style={{ background: "#111", border: "1px solid #333", borderRadius: 8, padding: 16, maxWidth: 640, width: "90%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontWeight: 600 }}>Skróty (Follow Mode)</div>
              <button onClick={onToggleHelp} style={{ background: "transparent", color: "#bbb", border: "none", cursor: "pointer", fontSize: 16 }}>✕</button>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", color: "#aaa", padding: "6px 4px", borderBottom: "1px solid #333" }}>Klawisz</th>
                  <th style={{ textAlign: "left", color: "#aaa", padding: "6px 4px", borderBottom: "1px solid #333" }}>Akcja</th>
                </tr>
              </thead>
              <tbody>
                <tr><td style={{ padding: "6px 4px" }}>W / A / S / D</td><td style={{ padding: "6px 4px" }}>Ruch gracza (względem kamery)</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>Spacja</td><td style={{ padding: "6px 4px" }}>Skok</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>Mysz (zablokowana)</td><td style={{ padding: "6px 4px" }}>Obrót kamery</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>Kółko (zablokowana)</td><td style={{ padding: "6px 4px" }}>Zoom kamery</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>L</td><td style={{ padding: "6px 4px" }}>Blokada wskaźnika ON/OFF</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>G</td><td style={{ padding: "6px 4px" }}>Siatka ON/OFF</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>B</td><td style={{ padding: "6px 4px" }}>Granice chunków ON/OFF</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>M</td><td style={{ padding: "6px 4px" }}>Worker micro‑mesh ON/OFF</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>P</td><td style={{ padding: "6px 4px" }}>Pauza / Wznów</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>F2</td><td style={{ padding: "6px 4px" }}>HUD ON/OFF</td></tr>
                <tr><td style={{ padding: "6px 4px" }}>?</td><td style={{ padding: "6px 4px" }}>Pomoc ON/OFF</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Error overlay */}
      {error ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.8)", color: "#ff7676", fontSize: 14, padding: 24, textAlign: "left" }}>
          <div style={{ maxWidth: 560 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{error}</div>
            <div style={{ color: "#ddd", marginBottom: 10 }}>
              Twoja przeglądarka nie udostępnia API WebGPU (navigator.gpu). Spróbuj:
            </div>
            <ul style={{ color: "#bbb", lineHeight: 1.7, paddingLeft: 18, margin: 0 }}>
              <li>Użyj najnowszego Chrome/Edge (113+) z włączonym WebGPU</li>
              <li>Na Windows: włącz Direct3D 12 i zaktualizuj sterowniki GPU</li>
              <li>Chrome: włącz flagę WebGPU i WebGPU Developer Features</li>
            </ul>
            <div style={{ marginTop: 10 }}>
              <a href="https://developer.chrome.com/docs/web-platform/webgpu/" target="_blank" rel="noreferrer" style={{ color: "#79b8ff" }}>Dokumentacja WebGPU</a>
              <span style={{ color: "#888" }}> · </span>
              <a href="chrome://flags/#enable-unsafe-webgpu" target="_blank" rel="noreferrer" style={{ color: "#79b8ff" }}>chrome://flags/#enable-unsafe-webgpu</a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}


