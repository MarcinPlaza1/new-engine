import { useEffect, useRef, useState } from "react";
import { Engine, type BlockAccessor } from "@ugc/engine";
import { createChunk, setSolid, ensureMicro, resolveMicro as voxResolveMicro } from "@ugc/voxels";
import type { SceneDescriptor, EngineMetrics } from "@ugc/types";
import { useEditorStore } from "@ugc/state";

export interface ViewportProps {
  scene?: SceneDescriptor;
}

const MAX_ASSET_ERRORS = 4;

export function Viewport({ scene }: ViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const isPlaying = useEditorStore((state) => state.isPlaying);
  const [error, setError] = useState<string | null>(null);
  const [assetErrors, setAssetErrors] = useState<string[]>([]);
  const [metrics, setMetrics] = useState<EngineMetrics | null>(null);
  const [hoverBlock, setHoverBlock] = useState<[number, number, number] | null>(null);
  const worldRef = useRef<ReturnType<typeof createChunk> | null>(null);
  const [microMode, setMicroMode] = useState(false);
  const [hoverMicroCell, setHoverMicroCell] = useState<number | null>(null);
  const [gridOn, setGridOn] = useState(true);
  const lastMicroBlockRef = useRef<[number, number, number] | null>(null);
  // UI controls for overlays
  const defaultBlockOverlay: [number, number, number, number] = [0.45, 0.85, 1.0, 0.25];
  const defaultMicroCellOverlay: [number, number, number, number] = [0.55, 0.9, 1.0, 0.35];
  const defaultGridColor: [number, number, number, number] = [0.6, 0.9, 1.0, 0.25];
  const [blockOverlayHex, setBlockOverlayHex] = useState(() => rgbFloatsToHex(defaultBlockOverlay[0], defaultBlockOverlay[1], defaultBlockOverlay[2]));
  const [blockOverlayAlpha, setBlockOverlayAlpha] = useState(defaultBlockOverlay[3]);
  const [blockOverlayThickness, setBlockOverlayThickness] = useState(1.001);
  const [microCellHex, setMicroCellHex] = useState(() => rgbFloatsToHex(defaultMicroCellOverlay[0], defaultMicroCellOverlay[1], defaultMicroCellOverlay[2]));
  const [microCellAlpha, setMicroCellAlpha] = useState(defaultMicroCellOverlay[3]);
  const [microCellThickness, setMicroCellThickness] = useState(1.02);
  const [gridHex, setGridHex] = useState(() => rgbFloatsToHex(defaultGridColor[0], defaultGridColor[1], defaultGridColor[2]));
  const [gridAlpha, setGridAlpha] = useState(defaultGridColor[3]);
  const [stressRunning, setStressRunning] = useState(false);
  const [stressResult, setStressResult] = useState<{ beforeFps: number; afterFps: number; buildMs?: number; uploadMs?: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) {
      return;
    }

    if (!("gpu" in navigator)) {
      setError("WebGPU is not available in this browser.");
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
        if (scene) {
          try {
            setAssetErrors([]);
            await engine.loadScene(scene);
          } catch (err) {
            if (!cancelled) {
              console.error("Failed to load scene", err);
              setError(err instanceof Error ? err.message : "Scene load error");
            }
          }
        }
        if (cancelled) {
          engine.stop();
          engineRef.current = null;
          return;
        }
        // World adapter: single 32^3 chunk with one solid and one micro block
        const chunk = createChunk(32);
        setSolid(chunk, 0, 0, 0, 1);
        const microHandle = ensureMicro(chunk, 1, 0, 0);
        const mc = voxResolveMicro(chunk, microHandle)!;
        // Remember initial micro block position for overlay toggles
        lastMicroBlockRef.current = [1, 0, 0];
        // Fill a few sub-voxels in micro block
        mc.setCell(0, 2);
        mc.setCell(1, 2);
        mc.setCell(2, 2);
        worldRef.current = chunk;
        // Accessors wired into Engine
        const accessor: BlockAccessor = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= chunk.size || y >= chunk.size || z >= chunk.size)
          ? ({ kind: "air" } as any)
          : (chunk.blocks[x + y * chunk.size + z * chunk.size * chunk.size] as any);
        engine.setBlockAccessor(accessor);
        engine.setMicroResolver((handle: number) => voxResolveMicro(chunk, handle));
        engine.upsertMicroFromContainer([1, 0, 0], mc);
        engine.rebuildCoarseFromChunk(chunk as any);
        engine.setPlaybackActive(isPlaying);
        engine.start();
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to initialize engine", err);
          setError(err instanceof Error ? err.message : "Unknown WebGPU error");
        }
      }
    })();

    return () => {
      cancelled = true;
      engineRef.current?.stop();
      engineRef.current = null;
      setAssetErrors([]);
    };
  }, []);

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

  useEffect(() => {
    engineRef.current?.setPlaybackActive(isPlaying);
  }, [isPlaying]);

  // Mouse picking: left click selects block; in micro mode, toggles cell
  useEffect(() => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    const handleClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const pick = engine.pickFromNdc(x, y) as any;
      if (!pick) {
        engine.setSelectedBlock(null);
        return;
      }
      engine.setSelectedBlock(pick.block);
      if (microMode && worldRef.current && pick.type === "micro") {
        const chunk = worldRef.current;
        const block = pick.block as [number, number, number];
        const b = chunk.blocks[block[0] + block[1] * chunk.size + block[2] * chunk.size * chunk.size] as any;
        if (b.kind === "micro") {
          const mc = voxResolveMicro(chunk, b.handle)!;
          const current = mc.getMaterialAt(pick.cell);
          if (current == null) mc.setCell(pick.cell, 2); else mc.clearCell(pick.cell);
          const allFilled = (mc as any).isUniform === true && (mc as any).getFilledCount && (mc as any).getFilledCount() === 512;
          const filledMat = (mc as any).getUniformMaterial?.() ?? null;
          if (allFilled && filledMat != null) {
            (chunk.blocks as any)[block[0] + block[1] * chunk.size + block[2] * chunk.size * chunk.size] = { kind: "solid", materialId: filledMat };
            engine.removeMicroRenderable(block);
          } else {
            engine.upsertMicroFromContainer(block, mc);
          }
        }
      }
    };
    const handleMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const pick = engine.pickFromNdc(x, y) as any;
      if (pick?.type === "micro") {
        setHoverMicroCell(pick.cell as number);
        lastMicroBlockRef.current = pick.block as [number, number, number];
        engine.setMicroOverlay(pick.block, pick.cell as number);
      } else {
        setHoverMicroCell(null);
        engine.setMicroOverlay(null, null);
      }
      setHoverBlock(pick ? pick.block : null);
    };
    canvas.addEventListener("click", handleClick);
    canvas.addEventListener("mousemove", handleMove);
    return () => {
      canvas.removeEventListener("click", handleClick);
      canvas.removeEventListener("mousemove", handleMove);
    };
  }, [canvasRef.current, engineRef.current, microMode]);

  // Toggle micro overlay visibility based on Micro mode
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (microMode) {
      const target = lastMicroBlockRef.current;
      if (target) {
        engine.setMicroOverlay(target, null);
      }
    } else {
      engine.setMicroOverlay(null, null);
    }
  }, [microMode]);

  // Ensure engine grid flag follows UI state
  useEffect(() => {
    engineRef.current?.setGridEnabled?.(gridOn);
  }, [gridOn]);

  return (
    <div
      style={{
        flex: 1,
        position: "relative",
        display: "flex",
        alignItems: "stretch",
        justifyContent: "stretch",
        background: "radial-gradient(circle at center, #1a1a21, #050505)",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          borderRadius: 8,
        }}
      />
      {/* Utility: color helpers */}
      <script suppressHydrationWarning>{`/* noop to keep file HTML-valid */`}</script>
      <div
        style={{
          position: "absolute",
          left: 16,
          bottom: 16,
          padding: "8px 12px",
          background: "rgba(0,0,0,0.6)",
          borderRadius: 6,
          fontSize: 12,
          display: "flex",
          gap: 8,
          alignItems: "center",
        }}
      >
        <span>
          WebGPU Viewport{metrics ? ` · ${metrics.fps.toFixed(0)} FPS · ${metrics.frameTime.toFixed(2)} ms · ${metrics.drawCalls} DC` : ""}
          {metrics?.drawMainMs != null ? ` · main ${metrics.drawMainMs.toFixed(2)} ms` : ""}
          {metrics?.overlayMs != null ? ` · overlay ${metrics.overlayMs.toFixed(2)} ms` : ""}
          {metrics?.microMeshBuildMs != null ? ` · micro build ${metrics.microMeshBuildMs.toFixed(2)} ms` : ""}
          {metrics?.microUploadMs != null ? ` · micro upload ${metrics.microUploadMs.toFixed(2)} ms` : ""}
          {metrics?.cullingVisible != null && metrics?.cullingCulled != null ? ` · culling ${metrics.cullingVisible}/${metrics.cullingVisible + metrics.cullingCulled}` : ""}
          {hoverBlock ? ` · hover [${hoverBlock[0]},${hoverBlock[1]},${hoverBlock[2]}]` : ""}
          {hoverMicroCell != null ? ` · micro ${hoverMicroCell}` : ""}
          {stressResult ? ` · stress ${stressResult.beforeFps.toFixed(0)}→${stressResult.afterFps.toFixed(0)} FPS` : ""}
        </span>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={microMode}
            onChange={(e) => {
              const on = e.currentTarget.checked;
              setMicroMode(on);
              setGridOn(on);
              engineRef.current?.setGridEnabled?.(on);
            }}
          /> Micro grid
        </label>
        <div style={{ width: 1, height: 16, background: "#444", margin: "0 4px" }} />
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Block
          <input
            type="color"
            value={blockOverlayHex}
            onChange={(e) => {
              const hex = e.currentTarget.value;
              setBlockOverlayHex(hex);
              const rgb = hexToRgbFloats(hex);
              engineRef.current?.setOverlayColor?.([rgb[0], rgb[1], rgb[2], blockOverlayAlpha]);
            }}
            title="Block highlight color"
          />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={blockOverlayAlpha}
            onChange={(e) => {
              const a = parseFloat(e.currentTarget.value);
              setBlockOverlayAlpha(a);
              const rgb = hexToRgbFloats(blockOverlayHex);
              engineRef.current?.setOverlayColor?.([rgb[0], rgb[1], rgb[2], a]);
            }}
            title="Block highlight alpha"
          />
          <input
            type="range"
            min={1.0001}
            max={1.05}
            step={0.0001}
            value={blockOverlayThickness}
            onChange={(e) => {
              const s = parseFloat(e.currentTarget.value);
              setBlockOverlayThickness(s);
              engineRef.current?.setOverlayThickness?.(s);
            }}
            title="Block outline thickness"
          />
        </label>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Micro
          <input
            type="color"
            value={microCellHex}
            onChange={(e) => {
              const hex = e.currentTarget.value;
              setMicroCellHex(hex);
              const rgb = hexToRgbFloats(hex);
              engineRef.current?.setMicroCellOverlayColor?.([rgb[0], rgb[1], rgb[2], microCellAlpha]);
            }}
            title="Micro cell highlight color"
          />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={microCellAlpha}
            onChange={(e) => {
              const a = parseFloat(e.currentTarget.value);
              setMicroCellAlpha(a);
              const rgb = hexToRgbFloats(microCellHex);
              engineRef.current?.setMicroCellOverlayColor?.([rgb[0], rgb[1], rgb[2], a]);
            }}
            title="Micro highlight alpha"
          />
          <input
            type="range"
            min={1.0}
            max={1.2}
            step={0.005}
            value={microCellThickness}
            onChange={(e) => {
              const s = parseFloat(e.currentTarget.value);
              setMicroCellThickness(s);
              engineRef.current?.setMicroCellOverlayThickness?.(s);
            }}
            title="Micro cell box thickness"
          />
        </label>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Grid
          <input
            type="color"
            value={gridHex}
            onChange={(e) => {
              const hex = e.currentTarget.value;
              setGridHex(hex);
              const rgb = hexToRgbFloats(hex);
              engineRef.current?.setGridColor?.([rgb[0], rgb[1], rgb[2], gridAlpha]);
            }}
            title="Micro grid color"
          />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={gridAlpha}
            onChange={(e) => {
              const a = parseFloat(e.currentTarget.value);
              setGridAlpha(a);
              const rgb = hexToRgbFloats(gridHex);
              engineRef.current?.setGridColor?.([rgb[0], rgb[1], rgb[2], a]);
            }}
            title="Micro grid alpha"
          />
        </label>
        <button
          style={{
            padding: "6px 10px",
            background: stressRunning ? "#333" : "#1f6feb",
            color: "white",
            border: 0,
            borderRadius: 4,
            cursor: stressRunning ? "default" : "pointer",
          }}
          disabled={stressRunning}
          onClick={async () => {
            const engine = engineRef.current;
            if (!engine) return;
            setStressRunning(true);
            try {
              const res = await engine.runMicroMeshingStressTest(1000);
              setStressResult(res);
            } finally {
              setStressRunning(false);
            }
          }}
          title="Run micro meshing worker stress (1000 blocks)"
        >
          {stressRunning ? "Running…" : "Run 1k Micro Stress"}
        </button>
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
            background: "rgba(0,0,0,0.74)",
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

function hexToRgbFloats(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return [1, 1, 1];
  const r = parseInt(m[1], 16) / 255;
  const g = parseInt(m[2], 16) / 255;
  const b = parseInt(m[3], 16) / 255;
  return [r, g, b];
}

function rgbFloatsToHex(r: number, g: number, b: number): string {
  const to = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
  const h = (n: number) => n.toString(16).padStart(2, "0");
  return `#${h(to(r))}${h(to(g))}${h(to(b))}`;
}
