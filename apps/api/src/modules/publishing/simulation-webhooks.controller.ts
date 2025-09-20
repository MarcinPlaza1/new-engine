import { BadRequestException, Body, Controller, Delete, Param, Post } from "@nestjs/common";
import { SimulationWebhookService, type SimulationRunStatus } from "./publishing.service";

interface RegisterSimulationWebhookDto {
  url: string;
  events?: SimulationRunStatus[];
  once?: boolean;
  expiresInSec?: number;
}

@Controller("webhooks")
export class SimulationWebhooksController {
  constructor(private readonly webhooks: SimulationWebhookService) {}

  @Post("simulation")
  async registerSimulationWebhook(@Body() body: RegisterSimulationWebhookDto) {
    if (!body || typeof body !== "object") {
      throw new BadRequestException("Invalid payload");
    }
    const { url, events, once, expiresInSec } = body;
    try {
      const subscription = await this.webhooks.registerSimulationWebhook({
        url,
        events,
        once,
        expiresInSec,
      });
      return {
        id: subscription.id,
        url: subscription.url,
        events: subscription.events,
        once: subscription.once ?? false,
        createdAt: subscription.createdAt,
        expiresAt: subscription.expiresAt,
      };
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Failed to register webhook",
      );
    }
  }

  @Delete("simulation/:id")
  async removeSimulationWebhook(@Param("id") id: string) {
    if (!id) {
      throw new BadRequestException("Invalid id");
    }
    await this.webhooks.removeSimulationWebhook(id);
    return { id };
  }
}
