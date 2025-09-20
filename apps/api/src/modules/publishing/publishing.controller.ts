import { Body, Controller, Get, NotFoundException, Param, Post } from "@nestjs/common";
import { PublishBundleInput, PublishingService } from "./publishing.service";

interface CreateBuildRequest {
  experienceId: string;
  ownerId: string;
  title: string;
  tags?: string[];
  thumbnailUrl: string;
  playUrl: string;
  version: number;
  bundle?: PublishBundleInput;
}

interface SimulationScriptDto {
  id?: string;
  name?: string;
  code: string;
}

interface CreateSimulationRequest {
  sceneDescriptor?: unknown;
  scripts?: SimulationScriptDto[];
  entrySceneId?: string;
  options?: {
    ticks?: number;
    timeoutMs?: number;
    seed?: number;
  };
}

@Controller("publishing")
export class PublishingController {
  constructor(private readonly publishing: PublishingService) {}

  @Post("experiences")
  createBuild(@Body() body: CreateBuildRequest) {
    return this.publishing.queueBuild({
      experienceId: body.experienceId,
      ownerId: body.ownerId,
      version: body.version,
      bundle: body.bundle,
      draft: {
        id: body.experienceId,
        ownerId: body.ownerId,
        title: body.title,
        tags: body.tags ?? [],
        thumbnailUrl: body.thumbnailUrl,
        playUrl: body.playUrl,
      },
    });
  }

  @Post("simulations")
  createSimulation(@Body() body: CreateSimulationRequest) {
    return this.publishing.queueSimulation({
      sceneDescriptor: body.sceneDescriptor,
      scripts: body.scripts,
      entrySceneId: body.entrySceneId,
      options: body.options,
    });
  }

  @Get("experiences/:buildId")
  async getBuild(@Param("buildId") buildId: string) {
    const job = await this.publishing.findJob(buildId);
    if (!job) {
      throw new NotFoundException(`Build ${buildId} not found`);
    }
    return job;
  }

  @Get("simulations/:simulationId")
  async getSimulation(@Param("simulationId") simulationId: string) {
    const job = await this.publishing.getSimulation(simulationId);
    if (!job) {
      throw new NotFoundException(`Simulation ${simulationId} not found`);
    }
    return job;
  }
}
