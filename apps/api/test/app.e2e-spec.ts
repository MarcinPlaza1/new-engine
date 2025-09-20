import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { GenericContainer, StartedTestContainer } from "testcontainers";
import { AppModule } from "../src/app.module";
import { BuildJob } from "../src/modules/publishing/publishing.service";

describe("API integration", () => {
  let app: INestApplication;
  let postgresContainer: StartedTestContainer;
  let redisContainer: StartedTestContainer;
  let storageDir: string;

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), "ugc-storage-"));
    process.env.ASSET_STORAGE_PATH = storageDir;

    postgresContainer = await new GenericContainer("postgres:15-alpine")
      .withEnvironment({
        POSTGRES_DB: "ugc",
        POSTGRES_USER: "ugc",
        POSTGRES_PASSWORD: "ugc",
      })
      .withExposedPorts(5432)
      .start();

    redisContainer = await new GenericContainer("redis:7-alpine")
      .withExposedPorts(6379)
      .start();

    const postgresHost = postgresContainer.getHost();
    const postgresPort = postgresContainer.getMappedPort(5432);
    const redisHost = redisContainer.getHost();
    const redisPort = redisContainer.getMappedPort(6379);

    process.env.DATABASE_URL = `postgres://ugc:ugc@${postgresHost}:${postgresPort}/ugc`;
    process.env.PGHOST = postgresHost;
    process.env.PGPORT = String(postgresPort);
    process.env.PGUSER = "ugc";
    process.env.PGPASSWORD = "ugc";
    process.env.PGDATABASE = "ugc";
    process.env.REDIS_URL = `redis://${redisHost}:${redisPort}`;
    process.env.REDIS_HOST = redisHost;
    process.env.REDIS_PORT = String(redisPort);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (redisContainer) {
      await redisContainer.stop();
    }
    if (postgresContainer) {
      await postgresContainer.stop();
    }
    if (storageDir) {
      await rm(storageDir, { recursive: true, force: true });
    }
    delete process.env.DATABASE_URL;
    delete process.env.PGHOST;
    delete process.env.PGPORT;
    delete process.env.PGUSER;
    delete process.env.PGPASSWORD;
    delete process.env.PGDATABASE;
    delete process.env.REDIS_URL;
    delete process.env.REDIS_HOST;
    delete process.env.REDIS_PORT;
    delete process.env.ASSET_STORAGE_PATH;
  });

  it("returns seeded account", async () => {
    const response = await request(app.getHttpServer()).get("/api/accounts").expect(200);

    expect(response.body).toEqual([
      expect.objectContaining({
        id: "acc-001",
        email: "creator@example.com",
        username: "starterCreator",
        roles: ["creator"],
      }),
    ]);
  });

  it("returns seeded experience", async () => {
    const response = await request(app.getHttpServer()).get("/api/catalog/experiences").expect(200);

    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "exp-starter",
          ownerId: "acc-001",
          status: "published",
          version: 3,
        }),
      ]),
    );
  });

  it("publishes a new experience via queue", async () => {
    const publishResponse = await request(app.getHttpServer())
      .post("/api/publishing/experiences")
      .send({
        experienceId: "exp-test",
        ownerId: "acc-001",
        title: "Test Experience",
        tags: ["adventure"],
        thumbnailUrl: "/static/thumbnails/test.png",
        playUrl: "https://runtime.local/experiences/exp-test",
        version: 1,
      })
      .expect(201);

    expect(publishResponse.body).toMatchObject({
      id: expect.stringMatching(/^build-/),
      experienceId: "exp-test",
      ownerId: "acc-001",
      status: "queued",
    });

    const buildId: string = publishResponse.body.id;

    const job = await waitForBuildCompletion(app, buildId);

    expect(job).toMatchObject({
      id: buildId,
      status: "completed",
      manifestUrl: `/static/builds/exp-test/${buildId}/manifest.json`,
      logUrl: `/static/builds/exp-test/${buildId}/build.log`,
    });

    const manifestOnDisk = await readFile(join(storageDir, "builds", "exp-test", buildId, "manifest.json"), "utf-8");
    expect(JSON.parse(manifestOnDisk)).toMatchObject({ version: 1 });

    const experienceResponse = await request(app.getHttpServer())
      .get("/api/catalog/experiences/exp-test")
      .expect(200);

    expect(experienceResponse.body).toMatchObject({
      id: "exp-test",
      ownerId: "acc-001",
      title: "Test Experience",
      version: 1,
      status: "published",
    });
  });

  it("stores uploaded bundle assets and exposes manifest URL", async () => {
    const manifest = {
      version: 2,
      assets: [
        {
          path: "scene.json",
          size: 24,
          hash: "hash-scene",
        },
      ],
    };

    const files = [
      {
        path: "scene.json",
        contentType: "application/json",
        data: Buffer.from(JSON.stringify({ name: "Uploaded Scene" }), "utf-8").toString("base64"),
      },
    ];

    const publishResponse = await request(app.getHttpServer())
      .post("/api/publishing/experiences")
      .send({
        experienceId: "exp-upload",
        ownerId: "acc-001",
        title: "Uploaded Experience",
        tags: ["ugc"],
        thumbnailUrl: "/static/thumbnails/upload.png",
        playUrl: "https://runtime.local/experiences/exp-upload",
        version: 2,
        bundle: {
          manifest,
          files,
        },
      })
      .expect(201);

    const buildId: string = publishResponse.body.id;
    const job = await waitForBuildCompletion(app, buildId);

    expect(job.manifestUrl).toBe(`/static/builds/exp-upload/${buildId}/manifest.json`);

    const buildDir = join(storageDir, "builds", "exp-upload", buildId);
    const manifestContent = await readFile(join(buildDir, "manifest.json"), "utf-8");
    expect(JSON.parse(manifestContent)).toMatchObject(manifest);

    const sceneContent = await readFile(join(buildDir, "scene.json"), "utf-8");
    expect(JSON.parse(sceneContent)).toMatchObject({ name: "Uploaded Scene" });
  });
});

async function waitForBuildCompletion(app: INestApplication, buildId: string): Promise<BuildJob> {
  const started = Date.now();
  do {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const response = await request(app.getHttpServer())
      .get(`/api/publishing/experiences/${buildId}`)
      .expect(200);
    if (response.body.status === "completed" || response.body.status === "failed") {
      return response.body as BuildJob;
    }
  } while (Date.now() - started < 10000);

  throw new Error(`Build ${buildId} did not complete in time`);
}