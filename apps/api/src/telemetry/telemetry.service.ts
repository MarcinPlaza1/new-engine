import { Injectable, Logger } from "@nestjs/common";

type BuildStatusValue = "queued" | "processing" | "completed" | "failed";
type SimulationStatusValue = "pending" | "running" | "passed" | "failed";

interface SimulationMetricsSnapshot {
  averageTickMs?: number;
  durationMs?: number;
  ticks?: number;
}

@Injectable()
export class TelemetryService {
  private readonly logger = new Logger(TelemetryService.name);
  private readonly buildStatusCounts = new Map<BuildStatusValue, number>();
  private readonly simulationStatusCounts = new Map<SimulationStatusValue, number>();
  private simulationDurationSum = 0;
  private simulationDurationCount = 0;
  private simulationTicksSum = 0;

  constructor() {
    for (const status of ["queued", "processing", "completed", "failed"] as BuildStatusValue[]) {
      this.buildStatusCounts.set(status, 0);
    }
    for (const status of ["pending", "running", "passed", "failed"] as SimulationStatusValue[]) {
      this.simulationStatusCounts.set(status, 0);
    }
  }

  recordBuildStatus(status: BuildStatusValue): void {
    this.incrementCounter(this.buildStatusCounts, status);
  }

  recordSimulationStatus(status: SimulationStatusValue, metrics?: SimulationMetricsSnapshot): void {
    this.incrementCounter(this.simulationStatusCounts, status);
    if (metrics) {
      if (typeof metrics.durationMs === "number" && Number.isFinite(metrics.durationMs)) {
        this.simulationDurationSum += metrics.durationMs;
        this.simulationDurationCount += 1;
      }
      if (typeof metrics.ticks === "number" && Number.isFinite(metrics.ticks)) {
        this.simulationTicksSum += metrics.ticks;
      }
    }
  }

  getMetrics(): string {
    const lines: string[] = [];

    lines.push("# HELP ugc_build_status_total Count of build status transitions by status");
    lines.push("# TYPE ugc_build_status_total counter");
    for (const status of this.buildStatusCounts.keys()) {
      const value = this.buildStatusCounts.get(status) ?? 0;
      lines.push(`ugc_build_status_total{status=\"${status}\"} ${value}`);
    }

    lines.push("# HELP ugc_simulation_status_total Count of simulation status transitions by status");
    lines.push("# TYPE ugc_simulation_status_total counter");
    for (const status of this.simulationStatusCounts.keys()) {
      const value = this.simulationStatusCounts.get(status) ?? 0;
      lines.push(`ugc_simulation_status_total{status=\"${status}\"} ${value}`);
    }

    lines.push("# HELP ugc_simulation_duration_ms_sum Total duration of simulations in milliseconds");
    lines.push("# TYPE ugc_simulation_duration_ms_sum counter");
    lines.push(`ugc_simulation_duration_ms_sum ${this.simulationDurationSum}`);

    lines.push("# HELP ugc_simulation_duration_ms_count Number of simulations with measured duration");
    lines.push("# TYPE ugc_simulation_duration_ms_count counter");
    lines.push(`ugc_simulation_duration_ms_count ${this.simulationDurationCount}`);

    lines.push("# HELP ugc_simulation_ticks_sum Total ticks executed across simulations");
    lines.push("# TYPE ugc_simulation_ticks_sum counter");
    lines.push(`ugc_simulation_ticks_sum ${this.simulationTicksSum}`);

    return lines.join("\n") + "\n";
  }

  private incrementCounter<T extends string>(map: Map<T, number>, key: T): void {
    const next = (map.get(key) ?? 0) + 1;
    map.set(key, next);
  }
}
