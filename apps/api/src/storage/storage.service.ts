import { Injectable, Logger } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface BundleManifestPayload {
  version: number;
  assets: Array<{
    path: string;
    size: number;
    hash: string;
  }>;
}

export interface BundleFilePayload {
  path: string;
  contentType?: string;
  data: string;
}

interface SaveBuildParams {
  experienceId: string;
  buildId: string;
  manifest: BundleManifestPayload;
  files: BundleFilePayload[];
}

interface SaveBuildResult {
  manifestUrl: string;
  logUrl: string;
}

interface SaveSimulationArtifactsParams {
  simulationId: string;
  experienceId: string;
  logs: string[];
  metrics?: {
    averageTickMs?: number;
    durationMs?: number;
    ticks?: number;
  };
  snapshot?: unknown;
}

interface SaveSimulationArtifactsResult {
  logsUrl: string;
  metricsUrl?: string;
  snapshotUrl?: string;
}

const STATIC_PREFIX = "/static";
const DEFAULT_STORAGE_ROOT = resolve(process.env.ASSET_STORAGE_PATH ?? join(process.cwd(), "storage"));

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly root: string;

  constructor() {
    this.root = DEFAULT_STORAGE_ROOT;
    this.ensureDirectorySync(this.root);
    this.ensureDirectorySync(join(this.root, "builds"));
    this.ensureDirectorySync(join(this.root, "simulations"));
  }

  get rootPath(): string {
    return this.root;
  }

  async saveBuild(params: SaveBuildParams): Promise<SaveBuildResult> {
    const { experienceId, buildId, manifest, files } = params;

    const relativeBuildPath = join("builds", experienceId, buildId);
    const buildDir = join(this.root, relativeBuildPath);
    await mkdir(buildDir, { recursive: true });

    const fileSummaries: string[] = [];

    for (const file of files) {
      const targetPath = join(buildDir, file.path);
      await mkdir(dirname(targetPath), { recursive: true });
      const buffer = Buffer.from(file.data, "base64");
      await writeFile(targetPath, buffer);
      fileSummaries.push(`${file.path} (${buffer.length} bytes${file.contentType ? `, ${file.contentType}` : ""})`);
    }

    const manifestPath = join(buildDir, "manifest.json");
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

    const logLines = [
      `Build ${buildId} for experience ${experienceId}`,
      `Stored ${files.length} file${files.length === 1 ? "" : "s"}`,
      "",
      ...fileSummaries.map((line) => ` - ${line}`),
    ];
    const logPath = join(buildDir, "build.log");
    await writeFile(logPath, logLines.join("\n"), "utf-8");

    return {
      manifestUrl: this.toStaticUrl(join(relativeBuildPath, "manifest.json")),
      logUrl: this.toStaticUrl(join(relativeBuildPath, "build.log")),
    };
  }


  async saveSimulationArtifacts(
    params: SaveSimulationArtifactsParams,
  ): Promise<SaveSimulationArtifactsResult> {
    const { simulationId, experienceId, logs, metrics, snapshot } = params;
    const relativePath = join("simulations", experienceId, simulationId);
    const targetDir = join(this.root, relativePath);
    await mkdir(targetDir, { recursive: true });

    const logLines = logs.length > 0 ? logs : ["Simulation completed without log entries."];
    const logPath = join(targetDir, "simulation.log");
    await writeFile(logPath, logLines.join("\n"), "utf-8");
    const logsUrl = this.toStaticUrl(join(relativePath, "simulation.log"));

    let metricsUrl: string | undefined;
    if (metrics && Object.keys(metrics).length > 0) {
      const metricsPath = join(targetDir, "metrics.json");
      await writeFile(metricsPath, JSON.stringify(metrics, null, 2), "utf-8");
      metricsUrl = this.toStaticUrl(join(relativePath, "metrics.json"));
    }

    let snapshotUrl: string | undefined;
    if (snapshot !== undefined) {
      const snapshotPath = join(targetDir, "snapshot.json");
      await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2), "utf-8");
      snapshotUrl = this.toStaticUrl(join(relativePath, "snapshot.json"));
    }

    return { logsUrl, metricsUrl, snapshotUrl };
  }


  private ensureDirectorySync(path: string) {
    if (!existsSync(path)) {
      try {
        mkdirSync(path, { recursive: true });
      } catch (error) {
        this.logger.error(`Failed to create storage directory ${path}`, error instanceof Error ? error.stack : String(error));
      }
    }
  }

  private toStaticUrl(relativePath: string): string {
    return `${STATIC_PREFIX}/${relativePath.replace(/\\/g, "/")}`;
  }
}
