import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SceneDescriptor } from "@ugc/types";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api";

type SimulationJobStatus = "pending" | "running" | "passed" | "failed";

type RunnerStatus = "idle" | "queued" | "running" | "passed" | "failed" | "error";

interface SimulationMetrics {
  ticks?: number;
  averageTickMs?: number;
  durationMs?: number;
}

interface SimulationJobResponse {
  id: string;
  status: SimulationJobStatus;
  sessionId?: string;
  logsUrl?: string;
  metricsUrl?: string;
  snapshotUrl?: string;
  errorMessage?: string;
  metrics?: SimulationMetrics;
  createdAt: string;
  updatedAt: string;
}

export function useSimulationRunner() {
  const [job, setJob] = useState<SimulationJobResponse | null>(null);
  const [status, setStatus] = useState<RunnerStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<number | null>(null);

  const clearPoll = useCallback(() => {
    if (pollTimer.current !== null) {
      window.clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  const mapStatus = useCallback((value: SimulationJobStatus): RunnerStatus => {
    switch (value) {
      case "running":
        return "running";
      case "passed":
        return "passed";
      case "failed":
        return "failed";
      case "pending":
      default:
        return "queued";
    }
  }, []);

  const fetchSimulation = useCallback(async (simulationId: string) => {
    const response = await fetch(`${API_BASE}/publishing/simulations/${simulationId}`);

    if (response.status === 404) {
      throw new Error("Simulation not found");
    }

    if (!response.ok) {
      throw new Error(`Simulation status failed (${response.status})`);
    }

    return (await response.json()) as SimulationJobResponse;
  }, []);

  const schedulePoll = useCallback(
    (simulationId: string, delay = 1200) => {
      clearPoll();
      pollTimer.current = window.setTimeout(async () => {
        try {
          const nextJob = await fetchSimulation(simulationId);
          setJob(nextJob);
          setStatus(mapStatus(nextJob.status));
          setError(nextJob.errorMessage ?? null);
        } catch (pollError) {
          const message = pollError instanceof Error ? pollError.message : String(pollError);
          setStatus("error");
          setError(message);
          clearPoll();
        }
      }, delay);
    },
    [clearPoll, fetchSimulation, mapStatus],
  );

  const runSimulation = useCallback(
    async (scene: SceneDescriptor) => {
      if (!scene) {
        return;
      }

      clearPoll();
      setStatus("queued");
      setJob(null);
      setError(null);

      try {
        const scripts = Array.isArray(scene.entities)
          ? scene.entities.map((entity) => ({
              id: entity.id,
              name: entity.name,
              code: entity.script ?? "",
            }))
          : [];

        const response = await fetch(`${API_BASE}/publishing/simulations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sceneDescriptor: scene,
            scripts,
            entrySceneId: scene.id,
            options: { ticks: 240, timeoutMs: 8000, seed: Date.now() },
          }),
        });

        if (!response.ok) {
          throw new Error(`Simulation request failed (${response.status})`);
        }

        const data = (await response.json()) as SimulationJobResponse;
        setJob(data);
        setStatus(mapStatus(data.status));
        setError(data.errorMessage ?? null);

        if (data.status === "pending" || data.status === "running") {
          schedulePoll(data.id);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setStatus("error");
        setError(message);
        throw err;
      }
    },
    [clearPoll, mapStatus, schedulePoll],
  );

  useEffect(() => {
    if (!job) {
      return;
    }

    if (job.status === "pending" || job.status === "running") {
      schedulePoll(job.id);
    } else {
      clearPoll();
    }
  }, [job, schedulePoll, clearPoll]);

  useEffect(() => () => {
    clearPoll();
  }, [clearPoll]);

  const isBusy = useMemo(() => status === "queued" || status === "running", [status]);

  return {
    runSimulation,
    status,
    job,
    error,
    isBusy,
  };
}
