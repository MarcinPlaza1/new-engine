import { useEffect, useRef, useState } from "react";
import { Engine, type SceneEntityDescriptor } from "@ugc/engine";

export function RuntimeFollowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) return;
    if (!("gpu" in navigator)) { setError("WebGPU not supported"); return; }
    let cancelled = false;
    (async () => {
      try {
        // Input-driven movement: WASD (XZ), Space jump on ground (naive)
        const moveSpeed = 6; // m/s
        const hooks = {
          onFrame: (dt?: number) => {
            if (typeof dt !== "number") return;
            const k = keysRef.current;
            let x = 0, z = 0;
            if (k["KeyW"]) z -= 1;
            if (k["KeyS"]) z += 1;
            if (k["KeyA"]) x -= 1;
            if (k["KeyD"]) x += 1;
            const len = Math.hypot(x, z) || 1;
            const vx = (x / len) * moveSpeed;
            const vz = (z / len) * moveSpeed;
            const pid = (engineRef.current as any)?._playerId as string | undefined;
            if (!pid || !engineRef.current) return;
            const v = (engineRef.current.getBodyLinearVelocity(pid) ?? [0, 0, 0]) as [number, number, number];
            const next: [number, number, number] = [vx, v[1], vz];
            if (k["Space"] && Math.abs(v[1]) < 0.05) {
              next[1] = 5;
            }
            engineRef.current.setBodyLinearVelocity(pid, next);
          }
        } as const;
        const engine = await Engine.create({ canvas, hooks });
        if (cancelled) { engine.stop(); return; }
        engineRef.current = engine;
        await engine.enablePhysics({ gravity: [0, -9.81, 0] });

        // Spawn ground plane collider (fixed)
        const ground: SceneEntityDescriptor = {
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
        const player: SceneEntityDescriptor = {
          id: playerId,
          name: "Player",
          transform: { position: [0, 2, 0], rotation: [0, 0, 0], scale: [0.4, 1.0, 0.4] },
          primitive: "cube",
          color: [0.95, 0.9, 0.2],
        } as any;
        await engine.addEntity(player as any);
        engine.addRigidBody(playerId, { type: "dynamic", lockRotations: true, linearDamping: 0.0, angularDamping: 0.9 }, { shape: { kind: "box", halfExtents: [0.4, 1.0, 0.4] }, friction: 0.8, restitution: 0.0 });
        (engine as any)._playerId = playerId;

        // Follow player with third-person offset
        engine.setCameraFollowTarget(playerId, { offset: [0, 2, -6], smooth: 10 });

        // Keyboard
        const isTextInput = (el: Element | null) => {
          if (!el) return false; const tag = el.tagName?.toLowerCase();
          return (el as HTMLElement).isContentEditable || tag === "input" || tag === "textarea" || tag === "select";
        };
        const onKeyDown = (e: KeyboardEvent) => { if (isTextInput(document.activeElement)) return; if (e.code === "Space") e.preventDefault(); keysRef.current[e.code] = true; };
        const onKeyUp = (e: KeyboardEvent) => { keysRef.current[e.code] = false; };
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
    };
  }, []);

  return (
    <div style={{ flex: 1, position: "relative", background: "#050505" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} />
      {error ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.8)", color: "#ff7676", fontSize: 14, padding: 24, textAlign: "center" }}>{error}</div>
      ) : null}
    </div>
  );
}


