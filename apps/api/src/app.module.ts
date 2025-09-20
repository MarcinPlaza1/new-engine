import { Module } from "@nestjs/common";
import { ServeStaticModule } from "@nestjs/serve-static";
import { join, resolve } from "node:path";
import { DatabaseModule } from "./database/database.module";
import { AccountsModule } from "./modules/accounts/accounts.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { PublishingModule } from "./modules/publishing/publishing.module";
import { TelemetryModule } from "./telemetry/telemetry.module";

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: resolve(process.env.ASSET_STORAGE_PATH ?? join(process.cwd(), "storage")),
      serveRoot: "/static",
    }),
    DatabaseModule,
    AccountsModule,
    CatalogModule,
    TelemetryModule,
    PublishingModule,
  ],
})
export class AppModule {}
