import { useEffect, useRef, useState } from "react";
import { Engine, type BlockAccessor, OrbitController } from "@ugc/engine";
import { resolveMicro as voxResolveMicro, ensureMicro as voxEnsureMicro, defaultHeightFn, type Chunk } from "@ugc/voxels";
import type { SceneDescriptor, EngineMetrics } from "@ugc/types";
import { MICRO_RES } from "@ugc/types";
import { useEditorStore } from "@ugc/state";

export interface ViewportProps {
  scene?: SceneDescriptor;
}

const MAX_ASSET_ERRORS = 4;

export function Viewport({ scene }: ViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const orbitRef = useRef<OrbitController | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const isPlaying = useEditorStore((state) => state.isPlaying);
  const [error, setError] = useState<string | null>(null);
  const [assetErrors, setAssetErrors] = useState<string[]>([]);
  const [metrics, setMetrics] = useState<EngineMetrics | null>(null);
  const [hoverBlock, setHoverBlock] = useState<[number, number, number] | null>(null);
  const worldRef = useRef<Chunk | null>(null);
  const [microMode, setMicroMode] = useState(false);
  const [showScene, setShowScene] = useState(false);
  const [hoverMicroCell, setHoverMicroCell] = useState<number | null>(null);
  const [brushMaterialId, setBrushMaterialId] = useState<number>(1);
  const [gridOn, setGridOn] = useState(true);
  const [engineReady, setEngineReady] = useState(false);
  const lastMicroBlockRef = useRef<[number, number, number] | null>(null);
  const microBlocksRef = useRef<Array<[number, number, number]>>([]);
  const aabbAnchorRef = useRef<{ block: [number, number, number]; face: "px"|"nx"|"py"|"ny"|"pz"|"nz" } | null>(null);
  // Terrain controls
  const [terrainBaseHeight, setTerrainBaseHeight] = useState(32 * 0.35);
  const [terrainAmplitude, setTerrainAmplitude] = useState(32 * 0.18);
  const [terrainFrequency, setTerrainFrequency] = useState(Math.PI * 2 / 32);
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
  const [terrainMetallic, setTerrainMetallic] = useState(0.15);
  const [terrainRoughness, setTerrainRoughness] = useState(0.5);
  const [stressRunning, setStressRunning] = useState(false);
  const [stressResult, setStressResult] = useState<{ beforeFps: number; afterFps: number; buildMs?: number; uploadMs?: number } | null>(null);
  const showDebugUi = useEditorStore((state) => state.showDebugUi);

  // Performance refs/state
  const showDebugUiRef = useRef(showDebugUi);
  useEffect(() => { showDebugUiRef.current = showDebugUi; }, [showDebugUi]);
  const microModeRef = useRef(microMode);
  useEffect(() => { microModeRef.current = microMode; }, [microMode]);
  const metricsRefLive = useRef<EngineMetrics | null>(null);
  const hoverBlockPendingRef = useRef<[number, number, number] | null>(null);
  const hoverMicroCellPendingRef = useRef<number | null>(null);
  const hoverBlockLastRef = useRef<[number, number, number] | null>(null);
  const hoverMicroCellLastRef = useRef<number | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const singleClickTimerRef = useRef<number | null>(null);

  // Publish throttled UI state (metrics + hover) ~10 Hz
  useEffect(() => {
    const intervalMs = 100; // 10 Hz
    let lastPublishedBlock: [number, number, number] | null = null;
    let lastPublishedCell: number | null = null;
    const id = window.setInterval(() => {
      // Metrics: only publish when debug UI is visible
      if (showDebugUiRef.current) {
        const m = metricsRefLive.current;
        if (m) setMetrics(m);
      }
      // Hover block
      const nextBlock = hoverBlockPendingRef.current;
      if (nextBlock !== lastPublishedBlock) {
        lastPublishedBlock = nextBlock as any;
        setHoverBlock(nextBlock as any);
      }
      // Hover micro cell
      const nextCell = hoverMicroCellPendingRef.current;
      if (nextCell !== lastPublishedCell) {
        lastPublishedCell = nextCell as any;
        setHoverMicroCell(nextCell as any);
      }
    }, intervalMs);
    return () => { clearInterval(id); };
  }, []);

  // Debounced terrain params
  const [debBase, setDebBase] = useState(terrainBaseHeight);
  const [debAmp, setDebAmp] = useState(terrainAmplitude);
  const [debFreq, setDebFreq] = useState(terrainFrequency);
  useEffect(() => { const t = setTimeout(() => setDebBase(terrainBaseHeight), 150); return () => clearTimeout(t); }, [terrainBaseHeight]);
  useEffect(() => { const t = setTimeout(() => setDebAmp(terrainAmplitude), 150); return () => clearTimeout(t); }, [terrainAmplitude]);
  useEffect(() => { const t = setTimeout(() => setDebFreq(terrainFrequency), 150); return () => clearTimeout(t); }, [terrainFrequency]);

  useEffect(() => {
    if (engineRef.current) {
      return;
    }
    const mountedRef = { current: true };
    const canvas = canvasRef.current;
    if (!canvas) {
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
            onFrame: (dt?: number) => {
              const m = engineRef.current?.getMetrics();
              if (m) {
                metricsRefLive.current = m;
              }
              const ctrl = orbitRef.current;
              if (!ctrl || typeof dt !== "number") return;
              const k = keysRef.current;
              let f = 0, r = 0, u = 0;
              if (k["KeyW"]) f += 1;
              if (k["KeyS"]) f -= 1;
              if (k["KeyD"]) r += 1;
              if (k["KeyA"]) r -= 1;
              if (k["Space"]) u += 1;
              if (k["ShiftLeft"] || k["ShiftRight"]) u -= 1;
              if (f !== 0 || r !== 0 || u !== 0) {
                const len = Math.hypot(f, r, u) || 1;
                const nf = f / len, nr = r / len, nu = u / len;
                const moveSpeed = 6.0; // units per second
                ctrl.moveLocal(nf * moveSpeed * dt, nr * moveSpeed * dt, nu * moveSpeed * dt);
              }
            }
          },
        });
        if (!mountedRef.current || cancelled) {
          engine.stop();
          return;
        }
        engineRef.current = engine;
        // Attach orbit controller to canvas
        const controller = new OrbitController(engine.camera, canvas, {
          minDistance: 0.5,
          maxDistance: 256,
          rotateSpeed: 0.3,
          panSpeed: 0.9,
          zoomScale: 1.06,
        });
        orbitRef.current = controller;
        // Initialize stylized shading defaults (expose later via UI)
        try {
          engine.setStyleAmbient([0.65, 0.75, 0.95], [0.05, 0.07, 0.10], 2.0, 8.0);
          engine.setStyleRim([0.75, 0.85, 1.0], 0.5, 0.65);
          engine.setStyleToonSteps(6);
        } catch {}
        // Defer scene loading to the dedicated effect to avoid duplicate loads
        setAssetErrors([]);
        if (cancelled) {
          engine.stop();
          engineRef.current = null;
          return;
        }
        // World adapter: generate a 32^3 terrain chunk with micro-detailed surface (offloaded to worker)
        const size = 32;
        const { default: ChunkWorker } = await import("../workers/chunk-gen.worker?worker&inline" as any);
        const worker: Worker = new (ChunkWorker as any)();
        const reqId = Math.random().toString(36).slice(2);
        const chunkBytes: Uint8Array = await new Promise((resolve, reject) => {
          const onMsg = (ev: MessageEvent) => {
            const msg = ev.data as any;
            if (msg?.id !== reqId) return;
            if (msg?.type === "chunkReady") { worker.removeEventListener("message", onMsg); resolve(msg.bytes as Uint8Array); worker.terminate(); }
            else if (msg?.type === "chunkError") { worker.removeEventListener("message", onMsg); reject(new Error(msg.error || "chunkError")); worker.terminate(); }
          };
          worker.addEventListener("message", onMsg);
          worker.postMessage({ type: "genHeightmapChunk", id: reqId, params: { size, baseHeight: terrainBaseHeight, amplitude: terrainAmplitude, frequency: terrainFrequency } });
        });
        const { decodeChunk } = await import("@ugc/voxels");
        const chunk = decodeChunk(chunkBytes);
        worldRef.current = chunk as any;
        // Accessors wired into Engine
        const accessor: BlockAccessor = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= chunk.size || y >= chunk.size || z >= chunk.size)
          ? ({ kind: "air" } as any)
          : (chunk.blocks[x + y * chunk.size + z * chunk.size * chunk.size] as any);
        engine.setBlockAccessor(accessor);
        engine.setMicroResolver((handle: number) => voxResolveMicro(chunk, handle));
        // Upsert micro blocks for non-uniform surface renderables
        let remembered: [number, number, number] | null = null;
        microBlocksRef.current = [];
        for (let z = 0; z < chunk.size; z++) {
          for (let y = 0; y < chunk.size; y++) {
            for (let x = 0; x < chunk.size; x++) {
              const b = chunk.blocks[x + y * chunk.size + z * chunk.size * chunk.size] as any;
              if (b && b.kind === "micro") {
                const micro = voxResolveMicro(chunk, b.handle);
                if (micro) {
                  engine.upsertMicroFromContainer([x, y, z], micro);
                  microBlocksRef.current.push([x, y, z]);
                  if (!remembered) remembered = [x, y, z];
                }
              }
            }
          }
        }
        // Remember one micro block for overlay toggles
        lastMicroBlockRef.current = remembered;
        // Build coarse mesh (solid blocks + uniform micro)
        engine.rebuildCoarseFromChunk(chunk as any);
        // Initial camera spawn: focus center of terrain at surface height
        try {
          const cx = Math.floor(size / 2);
          const cz = Math.floor(size / 2);
          const h = defaultHeightFn(cx, cz, { baseHeight: terrainBaseHeight, amplitude: terrainAmplitude, frequency: terrainFrequency });
          const y = Math.max(0, Math.min(size - 1, Math.floor(h))) + 0.5;
          const tx = cx + 0.5, tz = cz + 0.5;
          controller.setTarget(tx, y, tz);
          controller.setYawPitch(Math.PI / 4, Math.PI / 6);
          controller.setDistance(Math.min(64, Math.max(8, size * 1.4)));
        } catch {}
        engine.setPlaybackActive(isPlaying);
        engine.start();
        setEngineReady(true);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to initialize engine", err);
          setError(err instanceof Error ? err.message : "Unknown WebGPU error");
        }
      }
    })();

    return () => {
      mountedRef.current = false;
      cancelled = true;
      engineRef.current?.stop();
      engineRef.current = null;
      orbitRef.current?.dispose();
      orbitRef.current = null;
      setAssetErrors([]);
    };
  }, []);

  // Keyboard listeners (global), ignore when typing in inputs/contentEditable
  useEffect(() => {
    const isTextInput = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      const editable = (el as HTMLElement).isContentEditable;
      return editable || tag === "input" || tag === "textarea" || tag === "select";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(document.activeElement)) return;
      if (e.code === "Space") e.preventDefault();
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener("keydown", onKeyDown as any, { passive: false } as any);
    window.addEventListener("keyup", onKeyUp as any, { passive: true } as any);
    return () => {
      window.removeEventListener("keydown", onKeyDown as any);
      window.removeEventListener("keyup", onKeyUp as any);
    };
  }, []);

  useEffect(() => {
    // Load or clear scene when engine is ready and scene/showScene changes
    if (!engineReady) return;
    const engine = engineRef.current;
    if (!engine) return;
    let cancelled = false;
    setError(null);
    setAssetErrors([]);
    (async () => {
      try {
        if (showScene && scene) {
          await engine.loadScene(scene);
        } else {
          const empty: SceneDescriptor = { id: "empty", name: "Empty", entities: [] };
          await engine.loadScene(empty);
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load scene", err);
          setError(err instanceof Error ? err.message : "Scene load error");
        }
      }
    })();
    return () => { cancelled = true; };
  }, [engineReady, scene, showScene]);

  useEffect(() => {
    engineRef.current?.setPlaybackActive(isPlaying);
  }, [isPlaying]);

  // Mouse picking: left click selects block; in micro mode, toggles cell
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleClick = (e: MouseEvent) => {
      // Debounce single-click so it doesn't fire when a double-click happens
      if (singleClickTimerRef.current != null) {
        clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = null;
      }
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      singleClickTimerRef.current = window.setTimeout(() => {
        singleClickTimerRef.current = null;
        const engine = engineRef.current;
        if (!engine) return;
        const pick = engine.pickFromNdc(x, y) as any;
        if (!pick) {
          engine.setSelectedBlock(null);
          return;
        }
        engine.setSelectedBlock(pick.block);
        if (microModeRef.current && worldRef.current && pick.type === "micro") {
          const chunk = worldRef.current;
          const block = pick.block as [number, number, number];
          const b = chunk.blocks[block[0] + block[1] * chunk.size + block[2] * chunk.size * chunk.size] as any;
          if (b.kind === "micro") {
            const mc = voxResolveMicro(chunk, b.handle)!;
            const current = mc.getMaterialAt(pick.cell);
            if (current == null) mc.setCell(pick.cell, brushMaterialId); else mc.clearCell(pick.cell);
            const allFilled = (mc as any).isUniform === true && (mc as any).getFilledCount && (mc as any).getFilledCount() === MICRO_RES * MICRO_RES * MICRO_RES;
            const filledMat = (mc as any).getUniformMaterial?.() ?? null;
            if (allFilled && filledMat != null) {
              (chunk.blocks as any)[block[0] + block[1] * chunk.size + block[2] * chunk.size * chunk.size] = { kind: "solid", materialId: filledMat };
              engine.removeMicroRenderable(block);
              try { engine.rebuildCoarseFromChunk(chunk as any); } catch {}
            } else {
              engine.upsertMicroFromContainer(block, mc);
            }
          }
        }
      }, 250);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (microModeRef.current || !e.shiftKey) return;
      const engine = engineRef.current;
      if (!engine) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const pick = engine.pickFromNdc(x, y) as any;
      if (pick?.type === "coarse") {
        aabbAnchorRef.current = { block: pick.block as [number, number, number], face: pick.face };
        engine.setOverlayAabb({ min: pick.block, max: pick.block });
      }
    };
    const handleMouseUp = () => {
      const engine = engineRef.current;
      if (!engine) return;
      aabbAnchorRef.current = null;
      engine.setOverlayAabb(null);
    };
    const handleDblClick = (e: MouseEvent) => {
      // Cancel pending single-click action
      if (singleClickTimerRef.current != null) {
        clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = null;
      }
      const engine = engineRef.current;
      if (!engine) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const pick = engine.pickFromNdc(x, y) as any;
      if (!pick) return;
      const [bx, by, bz] = pick.block as [number, number, number];
      const tx = bx + 0.5;
      const ty = by + 0.5;
      const tz = bz + 0.5;
      engine.camera.target = new Float32Array([tx, ty, tz]) as any;
      const controller = orbitRef.current;
      if (controller) {
        controller.setTarget(tx, ty, tz);
        controller.setDistance(Math.max(0.5, (controller as any).distance * 0.7));
      }
    };
    const handleMove = (e: MouseEvent) => {
      if (moveRafRef.current != null) return;
      moveRafRef.current = requestAnimationFrame(() => {
        moveRafRef.current = null;
        const engine = engineRef.current;
        if (!engine) return;
        const rect = canvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
        const pick = engine.pickFromNdc(x, y) as any;
        // AABB selection preview when Shift is pressed in coarse mode
        if (!microModeRef.current && aabbAnchorRef.current && pick?.type === "coarse") {
          const anchor = aabbAnchorRef.current;
          const end = computeExtrudeEnd(anchor, pick.block as [number, number, number]);
          const [min, max] = rangeAlongNormal(anchor, end);
          engine.setOverlayAabb({ min, max });
        }
        if (pick?.type === "micro") {
          if (hoverMicroCellLastRef.current !== (pick.cell as number)) {
            hoverMicroCellLastRef.current = pick.cell as number;
            hoverMicroCellPendingRef.current = pick.cell as number;
          }
          const b = pick.block as [number, number, number];
          const hb = hoverBlockLastRef.current;
          if (!hb || hb[0] !== b[0] || hb[1] !== b[1] || hb[2] !== b[2]) {
            hoverBlockLastRef.current = b;
            hoverBlockPendingRef.current = b;
          }
          lastMicroBlockRef.current = b;
          engine.setMicroOverlay(pick.block, pick.cell as number);
        } else {
          if (hoverMicroCellLastRef.current != null) {
            hoverMicroCellLastRef.current = null;
            hoverMicroCellPendingRef.current = null;
          }
          if (hoverBlockLastRef.current != null) {
            hoverBlockLastRef.current = null;
            hoverBlockPendingRef.current = null;
          }
          engine.setMicroOverlay(null, null);
        }
      });
    };
    canvas.addEventListener("click", handleClick);
    canvas.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mouseup", handleMouseUp);
    canvas.addEventListener("mousemove", handleMove);
    canvas.addEventListener("dblclick", handleDblClick);
    return () => {
      canvas.removeEventListener("click", handleClick);
      canvas.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mouseup", handleMouseUp);
      canvas.removeEventListener("mousemove", handleMove);
      canvas.removeEventListener("dblclick", handleDblClick);
      if (moveRafRef.current != null) { cancelAnimationFrame(moveRafRef.current); moveRafRef.current = null; }
      if (singleClickTimerRef.current != null) { clearTimeout(singleClickTimerRef.current); singleClickTimerRef.current = null; }
    };
  }, []);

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

  // Apply initial UI-driven rendering params once engine is ready
  useEffect(() => {
    if (!engineReady) return;
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const bo = hexToRgbFloats(blockOverlayHex);
      engine.setOverlayColor?.([bo[0], bo[1], bo[2], blockOverlayAlpha]);
      engine.setOverlayThickness?.(blockOverlayThickness);

      const mo = hexToRgbFloats(microCellHex);
      engine.setMicroCellOverlayColor?.([mo[0], mo[1], mo[2], microCellAlpha]);
      engine.setMicroCellOverlayThickness?.(microCellThickness);

      const gc = hexToRgbFloats(gridHex);
      engine.setGridColor?.([gc[0], gc[1], gc[2], gridAlpha]);
      engine.setGridEnabled?.(gridOn);
    } catch {}
  }, [engineReady]);

  // Rebuild terrain when parameters change (offloaded to worker)
  useEffect(() => {
    const engine = engineRef.current;
    const chunk = worldRef.current;
    if (!engine) return;
    // Remove previous micro geometry
    engine.setMicroOverlay(null, null);
    for (const b of microBlocksRef.current) engine.removeMicroRenderable(b);
    microBlocksRef.current = [];
    // Generate and upload new terrain
    const size = 32;
    let cancelled = false;
    (async () => {
      try {
        const { default: ChunkWorker } = await import("../workers/chunk-gen.worker?worker&inline" as any);
        const worker: Worker = new (ChunkWorker as any)();
        const reqId = Math.random().toString(36).slice(2);
        const bytes: Uint8Array = await new Promise((resolve, reject) => {
          const onMsg = (ev: MessageEvent) => {
            const msg = ev.data as any;
            if (msg?.id !== reqId) return;
            worker.removeEventListener("message", onMsg);
            if (msg?.type === "chunkReady") resolve(msg.bytes as Uint8Array);
            else if (msg?.type === "chunkError") reject(new Error(msg.error || "chunkError"));
          };
          worker.addEventListener("message", onMsg);
          worker.postMessage({ type: "genHeightmapChunk", id: reqId, params: { size, baseHeight: debBase, amplitude: debAmp, frequency: debFreq } });
        });
        if (cancelled) return;
        const { decodeChunk, resolveMicro: rx } = await import("@ugc/voxels");
        const newChunk = decodeChunk(bytes);
    worldRef.current = newChunk;
    const accessor: BlockAccessor = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= newChunk.size || y >= newChunk.size || z >= newChunk.size)
      ? ({ kind: "air" } as any)
      : (newChunk.blocks[x + y * newChunk.size + z * newChunk.size * newChunk.size] as any);
    engine.setBlockAccessor(accessor);
    engine.setMicroResolver((handle: number) => rx(newChunk as any, handle));
    let remembered: [number, number, number] | null = null;
    for (let z = 0; z < newChunk.size; z++) {
      for (let y = 0; y < newChunk.size; y++) {
        for (let x = 0; x < newChunk.size; x++) {
          const b = newChunk.blocks[x + y * newChunk.size + z * newChunk.size * newChunk.size] as any;
          if (b && b.kind === "micro") {
            const micro = rx(newChunk as any, b.handle);
            if (micro) {
              engine.upsertMicroFromContainer([x, y, z], micro);
              microBlocksRef.current.push([x, y, z]);
              if (!remembered) remembered = [x, y, z];
            }
          }
        }
      }
    }
    lastMicroBlockRef.current = remembered;
    engine.rebuildCoarseFromChunk(newChunk as any);
    // Recenter camera on terrain center if user nie przeciąga myszą
    try {
      const ctrl = orbitRef.current;
      if (ctrl && !ctrl.isInteracting()) {
        const cx = Math.floor(size / 2);
        const cz = Math.floor(size / 2);
        const h = defaultHeightFn(cx, cz, { baseHeight: debBase, amplitude: debAmp, frequency: debFreq });
        const y = Math.max(0, Math.min(size - 1, Math.floor(h))) + 0.5;
        const tx = cx + 0.5, tz = cz + 0.5;
        ctrl.setTarget(tx, y, tz);
        ctrl.setYawPitch(Math.PI / 4, Math.PI / 6);
        ctrl.setDistance(Math.min(64, Math.max(8, size * 1.4)));
      }
    } catch {}
      } catch (e) {
        console.error("Chunk worker failed", e);
      } finally {
        cancelled = true;
      }
    })();
  }, [debBase, debAmp, debFreq]);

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
      {/* Utility: color helpers removed (SSR no-op) */}
      {showDebugUi ? (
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
            }}
          /> Micro grid
        </label>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={showScene}
            onChange={(e) => {
              const on = e.currentTarget.checked;
              setShowScene(on);
            }}
          /> Scene meshes
        </label>
        <div style={{ width: 1, height: 16, background: "#444", margin: "0 4px" }} />
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Style
          <span style={{ color: "#9c9c9c" }}>Toon</span>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            defaultValue={6}
            onChange={(e) => {
              const steps = parseInt(e.currentTarget.value, 10);
              engineRef.current?.setStyleToonSteps?.(steps);
            }}
            title="Toon steps"
          />
          <span style={{ color: "#9c9c9c", marginLeft: 8 }}>Rim Int</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.5}
            onChange={(e) => {
              const intensity = parseFloat(e.currentTarget.value);
              engineRef.current?.setStyleRim?.([0.75, 0.85, 1.0], intensity, 0.65);
            }}
            title="Rim intensity"
          />
          <span style={{ color: "#9c9c9c", marginLeft: 8 }}>Rim Mix</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.65}
            onChange={(e) => {
              const mix = parseFloat(e.currentTarget.value);
              // Keep intensity from previous slider by reading a cached value is more complex; use 0.5 baseline
              engineRef.current?.setStyleRim?.([0.75, 0.85, 1.0], 0.5, mix);
            }}
            title="Rim mix"
          />
          <span style={{ color: "#9c9c9c", marginLeft: 8 }}>Metallic</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={terrainMetallic}
            onChange={(e) => {
              const metallic = parseFloat(e.currentTarget.value);
              setTerrainMetallic(metallic);
              engineRef.current?.setTerrainMaterialParams?.(metallic, terrainRoughness);
            }}
            title="Terrain metallic"
          />
          <span style={{ color: "#9c9c9c", marginLeft: 8 }}>Rough</span>
          <input
            type="range"
            min={0.04}
            max={1}
            step={0.01}
            value={terrainRoughness}
            onChange={(e) => {
              const rough = parseFloat(e.currentTarget.value);
              setTerrainRoughness(rough);
              engineRef.current?.setTerrainMaterialParams?.(terrainMetallic, rough);
            }}
            title="Terrain roughness"
          />
        </label>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Debug
          <select
            onChange={(e) => {
              const v = parseInt(e.currentTarget.value, 10) as 0|1|2;
              engineRef.current?.setDebugMode?.(v);
            }}
            defaultValue={0 as any}
            title="Debug overlay"
          >
            <option value={0 as any}>Off</option>
            <option value={1 as any}>AO</option>
            <option value={2 as any}>Normals</option>
          </select>
          <label style={{ display: "inline-flex", gap: 6, alignItems: "center", marginLeft: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              onChange={(e) => {
                engineRef.current?.setShowChunkBounds?.(e.currentTarget.checked, 32);
              }}
            /> Chunk bounds
          </label>
        </label>
        <div style={{ width: 1, height: 16, background: "#444", margin: "0 4px" }} />
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Voxel Material
          {(["stone","grass","sand","metal","wood","emissive"] as const).map((name, i) => (
            <button
              key={name}
              onClick={() => setBrushMaterialId(i + 1)}
              style={{
                padding: "4px 8px",
                borderRadius: 4,
                border: brushMaterialId === i + 1 ? "1px solid #32d399" : "1px solid #2f2f2f",
                background: brushMaterialId === i + 1 ? "rgba(50,211,153,0.14)" : "#1f1f1f",
                color: "#cacaca",
                cursor: "pointer",
              }}
              title={`${name} (id ${i + 1})`}
            >{name}</button>
          ))}
        </label>
        <button
          style={{
            padding: "6px 10px",
            background: "#32d399",
            color: "#0a0a0a",
            border: 0,
            borderRadius: 4,
            cursor: "pointer",
          }}
          onClick={() => {
            const engine = engineRef.current;
            const chunk = worldRef.current;
            const block = lastMicroBlockRef.current;
            if (!engine || !chunk || !block) return;
            // Ensure micro exists
            const idx = block[0] + block[1] * chunk.size + block[2] * chunk.size * chunk.size;
            const b: any = chunk.blocks[idx];
            if (!b || b.kind !== "micro") {
              const handle = voxEnsureMicro(chunk, block[0], block[1], block[2]);
              if (handle < 0) return;
            }
            const bb: any = chunk.blocks[idx];
            const mc = voxResolveMicro(chunk, bb.handle)!;
            // Spherical mask fill: radius in cells
            const res = MICRO_RES;
            const center = (MICRO_RES - 1) / 2;
            const cx = center, cy = center, cz = center;
            const radius = Math.max(0, center - 0.3);
            const r2 = radius * radius;
            for (let z = 0; z < res; z++) {
              for (let y = 0; y < res; y++) {
                for (let x = 0; x < res; x++) {
                  const dx = x - cx, dy = y - cy, dz = z - cz;
                  const inside = (dx*dx + dy*dy + dz*dz) <= r2;
                  if (!inside) continue;
                  const cell = x + y * res + z * res * res;
                  if (mc.getMaterialAt(cell) == null) mc.setCell(cell, brushMaterialId);
                }
              }
            }
            const allFilled = (mc as any).isUniform === true && (mc as any).getFilledCount && (mc as any).getFilledCount() === MICRO_RES * MICRO_RES * MICRO_RES;
            const filledMat = (mc as any).getUniformMaterial?.() ?? null;
            if (allFilled && filledMat != null) {
              (chunk.blocks as any)[idx] = { kind: "solid", materialId: filledMat };
              engine.removeMicroRenderable(block);
              try { engine.rebuildCoarseFromChunk(chunk as any); } catch {}
            } else {
              engine.upsertMicroFromContainer(block, mc);
            }
          }}
          title="Fill hovered micro block with a spherical mask"
        >Micro Fill</button>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          Terrain
          <span style={{ color: "#9c9c9c" }}>Base</span>
          <input
            type="range"
            min={0}
            max={31.9}
            step={0.1}
            value={terrainBaseHeight}
            onChange={(e) => setTerrainBaseHeight(parseFloat(e.currentTarget.value))}
            title="Base height"
          />
          <span style={{ width: 36, textAlign: "right" }}>{terrainBaseHeight.toFixed(1)}</span>
          <span style={{ color: "#9c9c9c", marginLeft: 8 }}>Amp</span>
          <input
            type="range"
            min={0}
            max={16}
            step={0.1}
            value={terrainAmplitude}
            onChange={(e) => setTerrainAmplitude(parseFloat(e.currentTarget.value))}
            title="Amplitude"
          />
          <span style={{ width: 36, textAlign: "right" }}>{terrainAmplitude.toFixed(1)}</span>
          <span style={{ color: "#9c9c9c", marginLeft: 8 }}>Freq</span>
          <input
            type="range"
            min={0.05}
            max={1.0}
            step={0.005}
            value={terrainFrequency}
            onChange={(e) => setTerrainFrequency(parseFloat(e.currentTarget.value))}
            title="Frequency"
          />
          <span style={{ width: 48, textAlign: "right" }}>{terrainFrequency.toFixed(3)}</span>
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
      ) : null}
      {showDebugUi && assetErrors.length > 0 ? (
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
      {showDebugUi && error ? (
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

function computeExtrudeEnd(anchor: { block: [number, number, number]; face: "px"|"nx"|"py"|"ny"|"pz"|"nz" }, currentBlock: [number, number, number]): [number, number, number] {
  const [ax, ay, az] = anchor.block;
  const [cx, cy, cz] = currentBlock;
  switch (anchor.face) {
    case "px": return [Math.max(ax, cx), ay, az];
    case "nx": return [Math.min(ax, cx), ay, az];
    case "py": return [ax, Math.max(ay, cy), az];
    case "ny": return [ax, Math.min(ay, cy), az];
    case "pz": return [ax, ay, Math.max(az, cz)];
    case "nz": return [ax, ay, Math.min(az, cz)];
  }
}

function rangeAlongNormal(anchor: { block: [number, number, number]; face: "px"|"nx"|"py"|"ny"|"pz"|"nz" }, end: [number, number, number]): [[number, number, number], [number, number, number]] {
  const n = faceNormal(anchor.face);
  const start: [number, number, number] = [anchor.block[0] + n[0], anchor.block[1] + n[1], anchor.block[2] + n[2]];
  const min: [number, number, number] = [
    Math.min(start[0], end[0]),
    Math.min(start[1], end[1]),
    Math.min(start[2], end[2])
  ];
  const max: [number, number, number] = [
    Math.max(start[0], end[0]),
    Math.max(start[1], end[1]),
    Math.max(start[2], end[2])
  ];
  return [min, max];
}

function faceNormal(face: "px"|"nx"|"py"|"ny"|"pz"|"nz"): [number, number, number] {
  switch (face) {
    case "px": return [1, 0, 0];
    case "nx": return [-1, 0, 0];
    case "py": return [0, 1, 0];
    case "ny": return [0, -1, 0];
    case "pz": return [0, 0, 1];
    case "nz": return [0, 0, -1];
  }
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
