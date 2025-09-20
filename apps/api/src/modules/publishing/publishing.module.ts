import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { TelemetryModule } from "../../telemetry/telemetry.module";
import { StorageService } from "../../storage/storage.service";
import { PublishingController } from "./publishing.controller";
import { SimulationWebhooksController } from "./simulation-webhooks.controller";
import { PublishingService, SimulationWebhookService } from "./publishing.service";

@Module({
  imports: [CatalogModule, TelemetryModule],
  controllers: [PublishingController, SimulationWebhooksController],
  providers: [PublishingService, SimulationWebhookService, StorageService],
})
export class PublishingModule {}
