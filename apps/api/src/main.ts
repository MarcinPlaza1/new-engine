import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: true });
  app.setGlobalPrefix("api");
  await app.listen(process.env.PORT ? Number(process.env.PORT) : 4000);
  console.log(`API listening on http://localhost:${process.env.PORT ?? 4000}`);
}

bootstrap().catch((error) => {
  console.error("Failed to start API", error);
});
