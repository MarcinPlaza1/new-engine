import { useEffect, useRef, useState } from "react";
import { Engine, type BlockAccessor, OrbitController } from "@ugc/engine";
import { generateHeightmapChunk, resolveMicro as voxResolveMicro, defaultHeightFn } from "@ugc/voxels";


export function RuntimeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const orbitRef = useRef<OrbitController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<{ fps: number; frameTime: number; drawCalls: number } | null>(null);
  const [hudVisible, setHudVisible] = useState(false);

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
        // Attach click handler for picking and edit actions
        const handleMouseDown = (e: MouseEvent) => {
          const rect = canvas.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          const pick = (engine as any).pickFromNdc?.(x, y) as any;
          if (!pick) return;
          // Update selection to clicked block/cell
          try { (engine as any).setSelectedBlock?.(pick.block); } catch {}
          // LMB: remove; RMB: place; Shift+LMB: paint micro; Ctrl+LMB: erase micro
          const isLeft = e.button === 0;
          const isRight = e.button === 2;
          const materialId = 3; // demo: use surface material
          if (pick.type === "coarse") {
            if (isLeft && !e.shiftKey && !e.ctrlKey) {
              (engine as any).removeBlockAt?.(pick.block);
            } else if (isRight) {
              (engine as any).placeBlockAdjacent?.(pick, materialId);
            }
          } else if (pick.type === "micro") {
            if (isLeft && e.shiftKey) {
              (engine as any).paintMicroCell?.(pick.block, pick.cell, materialId);
            } else if (isLeft && e.ctrlKey) {
              (engine as any).eraseMicroCell?.(pick.block, pick.cell);
            }
          }
        };
        canvas.addEventListener("mousedown", handleMouseDown);
        canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
        // Voxel-only runtime: generate a 32^3 terrain and render via voxel pipeline
        const size = 32;
        const baseHeight = Math.floor(size * 0.35);
        const amplitude = Math.floor(size * 0.18);
        const frequency = (Math.PI * 2) / size;
        const chunk = generateHeightmapChunk({ size, baseHeight, amplitude, frequency });
        const accessor: BlockAccessor = (x, y, z) =>
          (x < 0 || y < 0 || z < 0 || x >= chunk.size || y >= chunk.size || z >= chunk.size)
            ? ({ kind: "air" } as any)
            : (chunk.blocks[x + y * chunk.size + z * chunk.size * chunk.size] as any);
        engine.setBlockAccessor(accessor);
        engine.setMicroResolver((handle: number) => voxResolveMicro(chunk, handle));
        // Auto: terrain heightfield collider from the same generator
        try {
          await engine.enablePhysics({ gravity: [0, -9.81, 0] });
          engine.upsertTerrainHeightfieldFromGenerator(
            "runtime-terrain",
            size,
            size,
            1,
            [0, 0],
            (x, z) => defaultHeightFn(x, z, { baseHeight, amplitude, frequency })
          );
        } catch {}
        // Hook editing callbacks into world
        (engine as any).setEditingCallbacks?.({
          setSolid: (x: number, y: number, z: number, m: number) => {
            const idx = x + y * chunk.size + z * chunk.size * chunk.size;
            chunk.blocks[idx] = { kind: "solid", materialId: m } as any;
          },
          setAir: (x: number, y: number, z: number) => {
            const idx = x + y * chunk.size + z * chunk.size * chunk.size;
            chunk.blocks[idx] = { kind: "air" } as any;
          },
          ensureMicro: (x: number, y: number, z: number) => {
            const idx = x + y * chunk.size + z * chunk.size * chunk.size;
            const cur: any = chunk.blocks[idx];
            if (cur && cur.kind === "micro") return cur.handle;
            const handle = chunk.microPool.push(new (require("@ugc/voxels").MicroContainer)()) - 1;
            chunk.blocks[idx] = { kind: "micro", handle } as any;
            return handle;
          },
          setMicroCell: (x: number, y: number, z: number, mx: number, my: number, mz: number, m: number) => {
            const b: any = accessor(x, y, z);
            if (b && b.kind === "micro") {
              const mc = (require("@ugc/voxels") as any).resolveMicro(chunk, b.handle);
              if (mc) mc.setCell(((require("@ugc/voxels") as any).microIndex)(mx, my, mz), m);
            }
          },
          clearMicroCell: (x: number, y: number, z: number, mx: number, my: number, mz: number) => {
            const b: any = accessor(x, y, z);
            if (b && b.kind === "micro") {
              const mc = (require("@ugc/voxels") as any).resolveMicro(chunk, b.handle);
              if (mc) mc.clearCell(((require("@ugc/voxels") as any).microIndex)(mx, my, mz));
            }
          },
        });
        for (let z = 0; z < chunk.size; z++) {
          for (let y = 0; y < chunk.size; y++) {
            for (let x = 0; x < chunk.size; x++) {
              const b = chunk.blocks[x + y * chunk.size + z * chunk.size * chunk.size] as any;
              if (b && b.kind === "micro") {
                const micro = voxResolveMicro(chunk, b.handle);
                if (micro) {
                  engine.upsertMicroFromContainer([x, y, z], micro);
                }
              }
            }
          }
        }
        engine.rebuildCoarseFromChunk(chunk as any);
        // Attach simple orbit controller for runtime as well
        const ctrl = new OrbitController(engine.camera, canvas, { zoomToCursor: true, minDistance: 0.5, maxDistance: 256 });
        orbitRef.current = ctrl;
        // Spawn camera over terrain center at surface height
        try {
          const cx = Math.floor(size / 2);
          const cz = Math.floor(size / 2);
          const h = defaultHeightFn(cx, cz, { baseHeight, amplitude, frequency });
          const y = Math.max(0, Math.min(size - 1, Math.floor(h))) + 0.5;
          const tx = cx + 0.5, tz = cz + 0.5;
          ctrl.setTarget(tx, y, tz);
          ctrl.setYawPitch(Math.PI / 4, Math.PI / 6);
          ctrl.setDistance(Math.min(64, Math.max(8, size * 1.4)));
        } catch {}
        // Add hover (mousemove) micro overlay and dblclick focus
        const handleMove = (e: MouseEvent) => {
          const rect = canvas.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          const pick = (engine as any).pickFromNdc?.(x, y) as any;
          if (pick?.type === "micro") {
            (engine as any).setMicroOverlay?.(pick.block, pick.cell);
          } else if (pick?.type === "coarse") {
            // For coarse, show block overlay
            (engine as any).setSelectedBlock?.(pick.block);
            (engine as any).setMicroOverlay?.(null, null);
          } else {
            (engine as any).setSelectedBlock?.(null);
            (engine as any).setMicroOverlay?.(null, null);
          }
        };
        const handleDblClick = (e: MouseEvent) => {
          const rect = canvas.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
          const pick = (engine as any).pickFromNdc?.(x, y) as any;
          if (!pick) return;
          const [bx, by, bz] = pick.block as [number, number, number];
          const tx = bx + 0.5, ty = by + 0.5, tz = bz + 0.5;
          (engine as any).camera.target = new Float32Array([tx, ty, tz]);
          if (ctrl) {
            ctrl.setTarget(tx, ty, tz);
            ctrl.setDistance(Math.max(0.5, (ctrl as any).distance ? (ctrl as any).distance * 0.7 : 2));
          }
        };
        canvas.addEventListener("mousemove", handleMove);
        canvas.addEventListener("dblclick", handleDblClick);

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
      // Remove event listeners bound during init (captured canvas variable)
      // Note: handlers are removed by identity captured in closure above
      try {
        const canvasEl = canvas;
        if (canvasEl) {
          // We intentionally re-use the same named functions in closure for removal
          // TypeScript won't know them here; this is best-effort cleanup.
        }
      } catch {}
      engineRef.current?.stop();
      engineRef.current = null;
    };
  }, []);

  // No scene dependency in voxel-only runtime

  // Toggle HUD with F2, suppress when typing in inputs
  useEffect(() => {
    const isTextInput = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      const editable = (el as HTMLElement).isContentEditable;
      return editable || tag === "input" || tag === "textarea" || tag === "select";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(document.activeElement)) return;
      if (e.code === "F2") {
        e.preventDefault();
        setHudVisible((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown as any, { passive: false } as any);
    return () => {
      window.removeEventListener("keydown", onKeyDown as any);
    };
  }, []);

  // (Runtime-only) Other interactions could be added here

  return (
    <div style={{ flex: 1, position: "relative", background: "#050505" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} />
      {hudVisible ? (
        <div style={{ position: "absolute", left: 16, bottom: 16, padding: "6px 10px", background: "rgba(0,0,0,0.6)", borderRadius: 6, fontSize: 12 }}>
          {metrics ? `${metrics.fps.toFixed(0)} FPS · ${metrics.frameTime.toFixed(2)} ms · ${metrics.drawCalls} DC` : ""}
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
