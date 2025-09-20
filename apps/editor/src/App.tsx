import { useMemo } from "react";
import { Toolbar, ToolbarGroup, Button, Panel } from "@ugc/ui";
import { useEditorStore } from "@ugc/state";
import type { SceneDescriptor } from "@ugc/types";
import { Viewport } from "./components/Viewport";
import { SceneOutline } from "./components/SceneOutline";
import { Inspector } from "./components/Inspector";
import { ScriptEditor } from "./components/ScriptEditor";
import { usePublisher } from "./hooks/usePublisher";
import { useSimulationRunner } from "./hooks/useSimulationRunner";

export function App() {
  const scenes = useEditorStore((state) => state.scenes);
  const activeSceneId = useEditorStore((state) => state.activeSceneId);
  const togglePlay = useEditorStore((state) => state.togglePlay);
  const isPlaying = useEditorStore((state) => state.isPlaying);
  const showDebugUi = useEditorStore((state) => state.showDebugUi);
  const toggleDebugUi = useEditorStore((state) => state.toggleDebugUi);

  const activeScene = useMemo<SceneDescriptor | null>(
    () => scenes.find((scene) => scene.id === activeSceneId) ?? null,
    [scenes, activeSceneId]
  );

  const { publishScene, status: publishStatus, lastResult } = usePublisher();
  const { runSimulation, status: simulationStatus, job: simulationJob, error: simulationError, isBusy: isSimulationBusy } = useSimulationRunner();

  const simulationStatusColor =
    simulationStatus === "passed"
      ? "#32d399"
      : simulationStatus === "failed" || simulationStatus === "error"
      ? "#ff7676"
      : "#8c8c8c";

  const simulationAverageTick =
    typeof simulationJob?.metrics?.averageTickMs === "number"
      ? simulationJob.metrics.averageTickMs
      : undefined;
  const simulationDuration =
    typeof simulationJob?.metrics?.durationMs === "number"
      ? simulationJob.metrics.durationMs
      : undefined;
  const simulationTicks =
    typeof simulationJob?.metrics?.ticks === "number"
      ? simulationJob.metrics.ticks
      : undefined;

  const simulationMetricsSummary = (() => {
    const parts: string[] = [];
    if (simulationAverageTick !== undefined) {
      parts.push(`Avg tick ${simulationAverageTick.toFixed(2)} ms`);
    }
    if (simulationDuration !== undefined) {
      parts.push(`Duration ${simulationDuration.toFixed(1)} ms`);
    }
    if (simulationTicks !== undefined) {
      parts.push(`Ticks ${simulationTicks}`);
    }
    return parts.length ? parts.join(" | ") : undefined;
  })();

  const simulationLinksColor = "#4da6ff";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        width: "100vw",
        background: "#050505",
      }}
    >
      <Toolbar>
        <ToolbarGroup title="Project">
          <Button
            onClick={() => {
              if (activeScene) {
                runSimulation(activeScene).catch(() => undefined);
              }
            }}
            variant="ghost"
            style={{ opacity: activeScene ? 1 : 0.5 }}
            disabled={!activeScene || isSimulationBusy}
          >
            {isSimulationBusy ? "Running..." : "Run Tests"}
          </Button>
          <Button
            onClick={() => {
              if (activeScene) {
                publishScene(activeScene).catch(() => undefined);
              }
            }}
            variant="primary"
            style={{ opacity: activeScene ? 1 : 0.5 }}
            disabled={!activeScene || publishStatus === "publishing"}
          >
            {publishStatus === "publishing" ? "Publishing..." : "Publish"}
          </Button>
          <div style={{ fontSize: 12, color: publishStatus === "error" ? "#ff7676" : "#8c8c8c" }}>
            {publishStatus === "success" && lastResult
              ? `Build ${lastResult.buildId} queued`
              : publishStatus === "error"
              ? "Publishing failed"
              : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, color: simulationStatusColor }}>
              {simulationStatus === "passed" && simulationJob
                ? `Simulation ${simulationJob.id} passed`
                : simulationStatus === "failed"
                ? simulationError
                  ? `Simulation failed: ${simulationError}`
                  : "Simulation failed"
                : simulationStatus === "error"
                ? simulationError
                : simulationStatus === "queued"
                ? "Simulation queued..."
                : simulationStatus === "running"
                ? "Simulation running..."
                : null}
            </span>
            {simulationJob?.logsUrl ? (
              <a
                href={simulationJob.logsUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12, color: simulationLinksColor }}
              >
                View logs
              </a>
            ) : null}
            {simulationJob?.metricsUrl ? (
              <a
                href={simulationJob.metricsUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12, color: simulationLinksColor }}
              >
                Metrics JSON
              </a>
            ) : null}
            {simulationJob?.snapshotUrl ? (
              <a
                href={simulationJob.snapshotUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12, color: simulationLinksColor }}
              >
                Snapshot JSON
              </a>
            ) : null}
            {simulationMetricsSummary ? (
              <span style={{ fontSize: 12, color: "#8c8c8c" }}>{simulationMetricsSummary}</span>
            ) : null}
          </div>
        </ToolbarGroup>
        <ToolbarGroup title="Playback">
          <Button variant="ghost" onClick={togglePlay}>
            {isPlaying ? "Stop" : "Play"}
          </Button>
        </ToolbarGroup>
        <ToolbarGroup title="View">
          <Button variant="ghost" onClick={toggleDebugUi}>
            {showDebugUi ? "Hide Debug" : "Show Debug"}
          </Button>
        </ToolbarGroup>
      </Toolbar>
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <aside style={{ width: 280, padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          <Panel title="Scenes">
            <SceneOutline />
          </Panel>
          <Panel title="Inspector" style={{ flex: 1 }}>
            <Inspector />
          </Panel>
        </aside>
        <main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <Viewport scene={activeScene ?? undefined} />
          <div style={{ height: 240, borderTop: "1px solid #1f1f1f" }}>
            <ScriptEditor />
          </div>
        </main>
      </div>
    </div>
  );
}
