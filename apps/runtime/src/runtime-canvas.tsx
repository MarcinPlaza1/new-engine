import { useEffect, useRef, useState } from "react";
import { Engine } from "@ugc/engine";
import type { SceneDescriptor } from "@ugc/types";

const MAX_ASSET_ERRORS = 4;

export function RuntimeCanvas({ scene }: { scene: SceneDescriptor }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assetErrors, setAssetErrors] = useState<string[]>([]);
  const [metrics, setMetrics] = useState<{ fps: number; frameTime: number; drawCalls: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) {
      return;
    }
    if (!("gpu" in navigator)) {
      setError("WebGPU not supported");
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const engine = await Engine.create({
          canvas,
          hooks: {
            onAssetLoadFailed: ({ mesh, error: assetError }) => {
              if (cancelled) {
                return;
              }
              const message = `Failed to load mesh ${mesh.uri}: ${assetError.message}`;
              setAssetErrors((prev) => {
                if (prev.includes(message)) {
                  return prev;
                }
                const next = [...prev, message];
                return next.slice(-MAX_ASSET_ERRORS);
              });
            },
            onFrame: () => {
              const m = engineRef.current?.getMetrics();
              if (m) setMetrics(m);
            }
          },
        });
        if (cancelled) {
          engine.stop();
          return;
        }
        engineRef.current = engine;
        try {
          setAssetErrors([]);
          await engine.loadScene(scene);
        } catch (err) {
          if (!cancelled) {
            console.error("Failed to load scene", err);
            setError(err instanceof Error ? err.message : "Scene load error");
          }
        }
        if (cancelled) {
          engine.stop();
          engineRef.current = null;
          return;
        }
        engine.start();
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setError(err instanceof Error ? err.message : "Engine initialization error");
        }
      }
    })();

    return () => {
      cancelled = true;
      engineRef.current?.stop();
      engineRef.current = null;
      setAssetErrors([]);
    };
  }, [scene]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !scene) {
      return;
    }
    let cancelled = false;
    setError(null);
    setAssetErrors([]);
    engine
      .loadScene(scene)
      .then(() => {
        if (!cancelled) {
          setAssetErrors([]);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Failed to load scene", err);
          setError(err instanceof Error ? err.message : "Scene load error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scene]);

  return (
    <div style={{ flex: 1, position: "relative", background: "#050505" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} />
      <div style={{ position: "absolute", left: 16, bottom: 16, padding: "6px 10px", background: "rgba(0,0,0,0.6)", borderRadius: 6, fontSize: 12 }}>
        {metrics ? `${metrics.fps.toFixed(0)} FPS · ${metrics.frameTime.toFixed(2)} ms · ${metrics.drawCalls} DC` : ""}
      </div>
      {assetErrors.length > 0 ? (
        <div
          style={{
            position: "absolute",
            right: 16,
            bottom: 16,
            maxWidth: 280,
            padding: "10px 12px",
            background: "rgba(40, 16, 16, 0.82)",
            borderRadius: 6,
            fontSize: 11,
            color: "#ffb27f",
            boxShadow: "0 0 12px rgba(0,0,0,0.35)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <strong style={{ fontSize: 11, color: "#ffd3a1" }}>Asset issues</strong>
          {assetErrors.map((message) => (
            <div key={message}>{message}</div>
          ))}
        </div>
      ) : null}
      {error ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.8)",
            color: "#ff7676",
            fontSize: 14,
            padding: 24,
            textAlign: "center",
          }}
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
