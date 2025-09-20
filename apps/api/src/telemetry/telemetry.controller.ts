import { Controller, Get, Header } from "@nestjs/common";
import { TelemetryService } from "./telemetry.service";

@Controller()
export class TelemetryController {
  constructor(private readonly telemetry: TelemetryService) {}

  @Get("metrics")
  @Header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
  getMetrics(): string {
    return this.telemetry.getMetrics();
  }
}
