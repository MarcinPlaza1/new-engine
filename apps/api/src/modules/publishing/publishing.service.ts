import { Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../../database/database.service";
import {
  StorageService,
  type BundleFilePayload,
  type BundleManifestPayload,
} from "../../storage/storage.service";
import { CatalogService, type ExperienceSummary } from "../catalog/catalog.service";
import { TelemetryService } from "../../telemetry/telemetry.service";


interface SimulationWebhookSubscription {
  id: string;
  url: string;
  events: SimulationRunStatus[];
  once?: boolean;
  createdAt: string;
  expiresAt?: string;
}

interface SimulationWebhookTarget {
  id: string;
  url: string;
  events: SimulationRunStatus[];
  once?: boolean;
}

interface RegisterSimulationWebhookInput {
  url: string;
  events?: SimulationRunStatus[];
  once?: boolean;
  expiresInSec?: number;
}

interface SimulationWebhookPayload {
  event: string;
  simulationId: string;
  status: SimulationRunStatus;
  previousStatus?: SimulationRunStatus;
  sessionId?: string;
  experienceId: string;
  sceneId: string;
  logsUrl?: string;
  metricsUrl?: string;
  snapshotUrl?: string;
  metrics?: SimulationMetrics;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  timestamp: string;
}

@Injectable()
export class SimulationWebhookService {
  private readonly logger = new Logger(SimulationWebhookService.name);
  private readonly redisKey = "publishing:webhooks:simulation";
  private readonly staticTargets: SimulationWebhookTarget[];

  constructor(private readonly database: DatabaseService) {
    this.staticTargets = this.parseStaticTargets();
  }

  async registerSimulationWebhook(input: RegisterSimulationWebhookInput): Promise<SimulationWebhookSubscription> {
    const url = input.url?.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error("Simulation webhook url must be http(s)");
    }

    const events = this.normalizeEvents(input.events);
    const subscription: SimulationWebhookSubscription = {
      id: `swh-${randomUUID()}`,
      url,
      events,
      once: input.once ?? false,
      createdAt: new Date().toISOString(),
      expiresAt: input.expiresInSec ? new Date(Date.now() + input.expiresInSec * 1000).toISOString() : undefined,
    };

    await this.saveSubscription(subscription);
    return subscription;
  }

  async removeSimulationWebhook(id: string): Promise<void> {
    await this.database.redisClient.hDel(this.redisKey, id);
  }

  async notifySimulationUpdate(previous: SimulationJob | undefined, next: SimulationJob): Promise<void> {
    const payload = this.createPayload(previous, next);
    if (!payload) {
      return;
    }

    const subscriptions = await this.getActiveSubscriptions();
    const targets: SimulationWebhookTarget[] = [
      ...this.staticTargets,
      ...subscriptions.map((subscription) => ({ ...subscription })),
    ];

    if (targets.length === 0) {
      return;
    }

    await Promise.all(
      targets.map(async (target) => {
        if (!target.events.includes(next.status)) {
          return;
        }
        await this.dispatch(target, payload).catch((error) => {
          this.logger.warn(
            `Webhook ${target.id} (${target.url}) failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
        if (target.once) {
          await this.removeSimulationWebhook(target.id).catch(() => undefined);
        }
      }),
    );
  }

  private async dispatch(target: SimulationWebhookTarget, payload: SimulationWebhookPayload): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(target.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`status ${response.status}`);
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  private createPayload(previous: SimulationJob | undefined, next: SimulationJob): SimulationWebhookPayload | undefined {
    const statusChanged = previous?.status !== next.status;
    const logsChanged = previous?.logsUrl !== next.logsUrl;
    const metricsUrlChanged = previous?.metricsUrl !== next.metricsUrl;
    const snapshotChanged = previous?.snapshotUrl !== next.snapshotUrl;
    const errorChanged = previous?.errorMessage !== next.errorMessage;

    if (!statusChanged && !logsChanged && !metricsUrlChanged && !snapshotChanged && !errorChanged) {
      return undefined;
    }

    return {
      event: `simulation.${next.status}`,
      simulationId: next.id,
      status: next.status,
      previousStatus: previous?.status,
      sessionId: next.sessionId,
      experienceId: next.experienceId,
      sceneId: next.sceneId,
      logsUrl: next.logsUrl,
      metricsUrl: next.metricsUrl,
      snapshotUrl: next.snapshotUrl,
      metrics: next.metrics,
      errorMessage: next.errorMessage,
      createdAt: next.createdAt,
      updatedAt: next.updatedAt,
      timestamp: new Date().toISOString(),
    };
  }

  private async getActiveSubscriptions(): Promise<SimulationWebhookSubscription[]> {
    const raw = await this.database.redisClient.hGetAll(this.redisKey);
    const now = Date.now();
    const result: SimulationWebhookSubscription[] = [];

    for (const [id, value] of Object.entries(raw)) {
      try {
        const parsed = JSON.parse(value) as SimulationWebhookSubscription;
        if (parsed.expiresAt && Date.parse(parsed.expiresAt) < now) {
          await this.database.redisClient.hDel(this.redisKey, id);
          continue;
        }
        result.push(parsed);
      } catch (error) {
        this.logger.warn(
          `Failed to parse webhook subscription ${id}: ${error instanceof Error ? error.message : String(error)}`,
        );
        await this.database.redisClient.hDel(this.redisKey, id);
      }
    }

    return result;
  }

  private async saveSubscription(subscription: SimulationWebhookSubscription): Promise<void> {
    await this.database.redisClient.hSet(this.redisKey, subscription.id, JSON.stringify(subscription));
  }

  private parseStaticTargets(): SimulationWebhookTarget[] {
    const env = process.env.SIMULATION_WEBHOOK_TARGETS;
    if (!env) {
      return [];
    }

    return env
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .map((url, index) => ({
        id: `static-${index}`,
        url,
        events: ["passed", "failed"],
      }));
  }

  private normalizeEvents(events?: SimulationRunStatus[]): SimulationRunStatus[] {
    if (!events || events.length === 0) {
      return ["passed", "failed"];
    }
    const allowed: SimulationRunStatus[] = ["pending", "running", "passed", "failed"];
    const normalized = events
      .map((event) => event.toLowerCase() as SimulationRunStatus)
      .filter((event) => allowed.includes(event));
    return normalized.length > 0 ? normalized : ["passed", "failed"];
  }
}

export type BuildStatus = "queued" | "processing" | "completed" | "failed";

export interface BuildJob {
  id: string;
  experienceId: string;
  ownerId: string;
  status: BuildStatus;
  createdAt: string;
  updatedAt: string;
  manifestUrl?: string;
  logUrl?: string;
  errorMessage?: string;
}

export interface PublishBundleInput {
  manifest: BundleManifestPayload;
  files: BundleFilePayload[];
}

interface QueueBuildInput {
  experienceId: string;
  ownerId: string;
  version: number;
  draft: Omit<ExperienceSummary, "status" | "version">;
  bundle?: PublishBundleInput;
}

export type SimulationRunStatus = "pending" | "running" | "passed" | "failed";

export interface SimulationOptions {
  ticks?: number;
  timeoutMs?: number;
  seed?: number;
}

export interface SimulationScriptInput {
  id?: string;
  name?: string;
  code: string;
}

export interface SimulationMetrics {
  averageTickMs?: number;
  durationMs?: number;
  ticks?: number;
}

interface SimulationJob {
  id: string;
  status: SimulationRunStatus;
  sessionId?: string;
  logsUrl?: string;
  metrics?: SimulationMetrics;
  metricsUrl?: string;
  snapshotUrl?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  experienceId: string;
  sceneId: string;
  lastPolledAt?: string;
  options?: SimulationOptions;
  sceneDescriptor?: unknown;
  scripts: SimulationScriptInput[];
}

export type SimulationJobSummary = Pick<
  SimulationJob,
  "id" | "status" | "sessionId" | "logsUrl" | "metrics" | "metricsUrl" | "snapshotUrl" | "errorMessage" | "createdAt" | "updatedAt"
>;

interface QueueSimulationInput {
  sceneDescriptor?: unknown;
  scripts?: SimulationScriptInput[];
  entrySceneId?: string;
  options?: SimulationOptions;
}


interface SimulationStatusPayload {
  status: string;
  logs?: string[];
  metrics?: {
    averageTickMs?: number;
    durationMs?: number;
    ticks?: number;
  };
  snapshot?: unknown;
}

@Injectable()
export class PublishingService {
  private readonly logger = new Logger(PublishingService.name);
  private readonly redisKey = "publishing:builds";
  private readonly simulationsRedisKey = "publishing:simulations";
  private readonly simulationServiceBaseUrl =
    process.env.SIMULATION_SERVICE_URL ?? "http://localhost:8081";

  constructor(
    private readonly catalog: CatalogService,
    private readonly database: DatabaseService,
    private readonly storage: StorageService,
    private readonly webhooks: SimulationWebhookService,
    private readonly telemetry: TelemetryService,
  ) {}

  async queueBuild(input: QueueBuildInput): Promise<BuildJob> {
    const timestamp = new Date().toISOString();
    const job: BuildJob = {
      id: `build-${randomUUID()}`,
      experienceId: input.experienceId,
      ownerId: input.ownerId,
      status: "queued",
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    await this.database.redisClient.hSet(this.redisKey, job.id, JSON.stringify(job));
    this.telemetry.recordBuildStatus(job.status);

    setTimeout(() => {
      void this.updateJob(job.id, "processing");
    }, 500);

    setTimeout(() => {
      void this.executeBuild(job, input);
    }, 2000);

    return job;
  }

  async findJob(id: string): Promise<BuildJob | undefined> {
    const payload = await this.database.redisClient.hGet(this.redisKey, id);
    if (!payload) {
      return undefined;
    }

    try {
      return JSON.parse(payload) as BuildJob;
    } catch {
      return undefined;
    }
  }

  async queueSimulation(input: QueueSimulationInput): Promise<SimulationJobSummary> {
    const timestamp = new Date().toISOString();
    const id = `simulation-${randomUUID()}`;
    const sceneId = this.extractSceneId(input.sceneDescriptor, input.entrySceneId, id);
    const job: SimulationJob = {
      id,
      status: "pending",
      createdAt: timestamp,
      updatedAt: timestamp,
      experienceId: this.extractExperienceId(input.sceneDescriptor, id),
      sceneId,
      options: input.options,
      sceneDescriptor: input.sceneDescriptor,
      scripts: input.scripts ?? [],
    };

    await this.saveSimulation(job);
    this.telemetry.recordSimulationStatus(job.status);
    await this.webhooks.notifySimulationUpdate(undefined, job);

    setTimeout(() => {
      void this.startSimulation(job.id);
    }, 200);

    return this.toSimulationSummary(job);
  }

  async getSimulation(id: string): Promise<SimulationJobSummary | undefined> {
    const job = await this.findSimulation(id);
    if (!job) {
      return undefined;
    }

    if (!this.isTerminalStatus(job.status) && job.sessionId) {
      await this.refreshSimulationStatus(job);
      const latest = await this.findSimulation(id);
      return latest ? this.toSimulationSummary(latest) : undefined;
    }

    return this.toSimulationSummary(job);
  }

  private async executeBuild(job: BuildJob, input: QueueBuildInput): Promise<void> {
    try {
      const manifestPayload = input.bundle?.manifest ?? { version: input.version, assets: [] };
      const files = input.bundle?.files ?? [];

      const { manifestUrl, logUrl } = await this.storage.saveBuild({
        experienceId: job.experienceId,
        buildId: job.id,
        manifest: manifestPayload,
        files,
      });

      await this.updateJob(job.id, "completed", { manifestUrl, logUrl });

      await this.catalog.publishDraft({
        id: input.experienceId,
        ownerId: input.ownerId,
        title: input.draft.title,
        tags: input.draft.tags,
        thumbnailUrl: input.draft.thumbnailUrl,
        playUrl: input.draft.playUrl,
        status: "published",
        version: input.version,
        lastPublishedAt: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.error(
        `Build ${job.id} failed`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.updateJob(job.id, "failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async updateJob(id: string, status: BuildStatus, extra?: Partial<BuildJob>): Promise<void> {
    const existing = await this.findJob(id);
    if (!existing) {
      return;
    }

    const updated: BuildJob = {
      ...existing,
      ...extra,
      status,
      updatedAt: new Date().toISOString(),
    };

    await this.database.redisClient.hSet(this.redisKey, id, JSON.stringify(updated));
    this.telemetry.recordBuildStatus(updated.status);
  }

  private async saveSimulation(job: SimulationJob): Promise<void> {
    await this.database.redisClient.hSet(
      this.simulationsRedisKey,
      job.id,
      JSON.stringify(job),
    );
  }

  private async findSimulation(id: string): Promise<SimulationJob | undefined> {
    const payload = await this.database.redisClient.hGet(this.simulationsRedisKey, id);
    if (!payload) {
      return undefined;
    }

    try {
      const parsed = JSON.parse(payload) as SimulationJob;
      parsed.scripts ??= [];
      return parsed;
    } catch (error) {
      this.logger.error(
        `Failed to parse simulation job ${id}`,
        error instanceof Error ? error.stack : String(error),
      );
      return undefined;
    }
  }

  private async updateSimulation(id: string, patch: Partial<SimulationJob>): Promise<void> {
    const existing = await this.findSimulation(id);
    if (!existing) {
      return;
    }

    const updated: SimulationJob = {
      ...existing,
      ...patch,
      updatedAt: patch.updatedAt ?? new Date().toISOString(),
    };

    const statusChanged = existing.status !== updated.status;
    const metricsAdded = !!updated.metrics && !existing.metrics;

    await this.saveSimulation(updated);
    await this.webhooks.notifySimulationUpdate(existing, updated);

    if (statusChanged || metricsAdded) {
      this.telemetry.recordSimulationStatus(updated.status, updated.metrics);
    }
  }

  private async startSimulation(jobId: string): Promise<void> {
    const job = await this.findSimulation(jobId);
    if (!job) {
      return;
    }

    try {
      const result = await this.invokeSimulationService(job);
      const status = this.mapSimulationStatus(result.status);
      const baseUpdate: Partial<SimulationJob> = {
        sessionId: result.sessionId,
        status,
        lastPolledAt: new Date().toISOString(),
      };

      if (!this.isTerminalStatus(status)) {
        await this.updateSimulation(job.id, baseUpdate);
        this.scheduleSimulationPoll(job.id, result.sessionId, 0);
        return;
      }

      const artifacts = await this.persistSimulationArtifacts(job, {
        status: result.status,
        logs: result.logs,
        metrics: result.metrics,
        snapshot: result.snapshot,
      });

      await this.updateSimulation(job.id, {
        ...baseUpdate,
        ...artifacts,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Simulation ${job.id} failed to start`, reason);
      await this.updateSimulation(job.id, {
        status: "failed",
        errorMessage: reason,
      });
    }
  }

  private scheduleSimulationPoll(jobId: string, sessionId: string, attempt: number): void {
    const delay = Math.min(5000, 1000 + attempt * 750);
    setTimeout(() => {
      void this.pollSimulation(jobId, sessionId, attempt + 1);
    }, delay);
  }

  private normalizeMetrics(metrics?: { averageTickMs?: number; durationMs?: number; ticks?: number }): SimulationMetrics | undefined {
    if (!metrics) {
      return undefined;
    }

    const averageTickMs = typeof metrics.averageTickMs === "number" && Number.isFinite(metrics.averageTickMs)
      ? Number(metrics.averageTickMs)
      : undefined;
    const durationMs = typeof metrics.durationMs === "number" && Number.isFinite(metrics.durationMs)
      ? Number(metrics.durationMs)
      : undefined;
    const ticks = typeof metrics.ticks === "number" && Number.isFinite(metrics.ticks)
      ? Number(metrics.ticks)
      : undefined;

    if (averageTickMs === undefined && durationMs === undefined && ticks === undefined) {
      return undefined;
    }

    return { averageTickMs, durationMs, ticks };
  }

  private async persistSimulationArtifacts(
    job: SimulationJob,
    payload: SimulationStatusPayload,
  ): Promise<Partial<SimulationJob>> {
    const updates: Partial<SimulationJob> = {};
    const metrics = this.normalizeMetrics(payload.metrics);
    if (metrics) {
      updates.metrics = metrics;
    }

    const hasLogs = Array.isArray(payload.logs) && payload.logs.length > 0;
    const hasSnapshot = payload.snapshot !== undefined;
    const hasMetrics = !!payload.metrics;

    if (job.logsUrl && !hasLogs && !hasSnapshot && !hasMetrics) {
      return updates;
    }

    try {
      const result = await this.storage.saveSimulationArtifacts({
        simulationId: job.id,
        experienceId: job.experienceId,
        logs: payload.logs ?? [],
        metrics: payload.metrics,
        snapshot: payload.snapshot,
      });

      updates.logsUrl = result.logsUrl;
      if (result.metricsUrl) {
        updates.metricsUrl = result.metricsUrl;
      }
      if (result.snapshotUrl) {
        updates.snapshotUrl = result.snapshotUrl;
      }
    } catch (error) {
      this.logger.warn(
        `Failed to persist artifacts for simulation ${job.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return updates;
  }

  private async pollSimulation(jobId: string, sessionId: string, attempt: number): Promise<void> {
    const job = await this.findSimulation(jobId);
    if (!job || this.isTerminalStatus(job.status)) {
      return;
    }

    try {
      const payload = await this.fetchSimulationStatus(sessionId);
      const status = this.mapSimulationStatus(payload.status);
      const updates: Partial<SimulationJob> = {
        status,
        lastPolledAt: new Date().toISOString(),
      };

      Object.assign(updates, await this.persistSimulationArtifacts(job, payload));

      await this.updateSimulation(jobId, updates);

      if (!this.isTerminalStatus(status)) {
        this.scheduleSimulationPoll(jobId, sessionId, attempt);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Polling simulation ${jobId} failed (attempt ${attempt}): ${reason}`,
      );

      if (attempt >= 5) {
        await this.updateSimulation(jobId, {
          status: "failed",
          errorMessage: reason,
        });
      } else {
        this.scheduleSimulationPoll(jobId, sessionId, attempt);
      }
    }
  }

  private async refreshSimulationStatus(job: SimulationJob): Promise<void> {
    if (!job.sessionId) {
      return;
    }

    try {
      const payload = await this.fetchSimulationStatus(job.sessionId);
      const status = this.mapSimulationStatus(payload.status);
      const updates: Partial<SimulationJob> = {
        status,
        lastPolledAt: new Date().toISOString(),
      };

      Object.assign(updates, await this.persistSimulationArtifacts(job, payload));

      await this.updateSimulation(job.id, updates);
    } catch (error) {
      this.logger.warn(
        `Failed to refresh simulation ${job.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private extractSceneId(sceneDescriptor: unknown, entrySceneId: string | undefined, jobId: string): string {
    if (
      sceneDescriptor &&
      typeof sceneDescriptor === "object" &&
      "id" in (sceneDescriptor as Record<string, unknown>) &&
      typeof (sceneDescriptor as Record<string, unknown>).id === "string"
    ) {
      return (sceneDescriptor as Record<string, unknown>).id as string;
    }
    if (entrySceneId) {
      return entrySceneId;
    }
    return `scene-${jobId}`;
  }

  private extractExperienceId(sceneDescriptor: unknown, jobId: string): string {
    if (
      sceneDescriptor &&
      typeof sceneDescriptor === "object" &&
      "experienceId" in (sceneDescriptor as Record<string, unknown>) &&
      typeof (sceneDescriptor as Record<string, unknown>).experienceId === "string"
    ) {
      return (sceneDescriptor as Record<string, unknown>).experienceId as string;
    }
    return `exp-sim-${jobId}`;
  }

  private mapSimulationStatus(status: string): SimulationRunStatus {
    switch (status) {
      case "running":
        return "running";
      case "completed":
        return "passed";
      case "failed":
        return "failed";
      case "pending":
      default:
        return "pending";
    }
  }

  private isTerminalStatus(status: SimulationRunStatus): boolean {
    return status === "passed" || status === "failed";
  }

  private async invokeSimulationService(
    job: SimulationJob,
  ): Promise<{ sessionId: string } & SimulationStatusPayload> {
    if (typeof fetch !== "function") {
      throw new Error("Fetch API is not available in this runtime");
    }

    const response = await fetch(`${this.simulationServiceBaseUrl}/simulations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experience_id: job.experienceId,
        scene_id: job.sceneId,
        seed: job.options?.seed ?? Date.now(),
        scene_descriptor: job.sceneDescriptor,
        scripts: job.scripts,
        options: job.options,
      }),
    });

    if (!response.ok) {
      throw new Error(
        `Simulation service responded with ${response.status}: ${await response.text()}`,
      );
    }

    const payload = (await response.json()) as {
      session_id: string;
      status: string;
      logs?: string[];
      metrics?: { averageTickMs?: number; durationMs?: number; ticks?: number };
      snapshot?: unknown;
    };

    return {
      sessionId: payload.session_id,
      status: payload.status,
      logs: payload.logs,
      metrics: payload.metrics,
      snapshot: payload.snapshot,
    };
  }

  private async fetchSimulationStatus(sessionId: string): Promise<SimulationStatusPayload> {
    if (typeof fetch !== "function") {
      throw new Error("Fetch API is not available in this runtime");
    }

    const response = await fetch(`${this.simulationServiceBaseUrl}/simulations/${sessionId}`);

    if (response.status === 404) {
      throw new Error("Simulation session not found");
    }

    if (!response.ok) {
      throw new Error(`Simulation status request failed with ${response.status}`);
    }

    const payload = (await response.json()) as {
      status: string;
      logs?: string[];
      metrics?: { averageTickMs?: number; durationMs?: number; ticks?: number };
      snapshot?: unknown;
    };

    return {
      status: payload.status,
      logs: Array.isArray(payload.logs) ? payload.logs : undefined,
      metrics: payload.metrics,
      snapshot: payload.snapshot,
    };
  }

  private toSimulationSummary(job: SimulationJob): SimulationJobSummary {
    return {
      id: job.id,
      status: job.status,
      sessionId: job.sessionId,
      logsUrl: job.logsUrl,
      metrics: job.metrics,
      metricsUrl: job.metricsUrl,
      snapshotUrl: job.snapshotUrl,
      errorMessage: job.errorMessage,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }
}
