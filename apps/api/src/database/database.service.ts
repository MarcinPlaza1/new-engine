import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Pool, type PoolConfig } from "pg";
import { createClient } from "redis";

type RedisClient = ReturnType<typeof createClient>;

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool!: Pool;
  private redis!: RedisClient;

  get postgres(): Pool {
    if (!this.pool) {
      throw new Error("PostgreSQL pool not initialized");
    }
    return this.pool;
  }

  get redisClient(): RedisClient {
    if (!this.redis) {
      throw new Error("Redis client not initialized");
    }
    return this.redis;
  }

  async onModuleInit() {
    this.pool = await this.createPostgresPool();
    await this.ensureSchema();
    this.redis = await this.createRedisClient();
  }

  async onModuleDestroy() {
    const tasks: Promise<unknown>[] = [];

    if (this.redis) {
      tasks.push(this.redis.quit().catch((error) => this.logError("Error closing Redis connection", error)));
    }

    if (this.pool) {
      tasks.push(this.pool.end().catch((error) => this.logError("Error closing PostgreSQL pool", error)));
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  private async createPostgresPool(): Promise<Pool> {
    const connectionString =
      process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.PGURL ?? process.env.PG_CONNECTION_STRING;

    let pool: Pool;

    if (connectionString) {
      pool = new Pool({ connectionString });
    } else {
      const config: PoolConfig = {
        host: process.env.PGHOST ?? process.env.POSTGRES_HOST ?? "localhost",
        port: Number(process.env.PGPORT ?? process.env.POSTGRES_PORT ?? "5432"),
        database: process.env.PGDATABASE ?? process.env.POSTGRES_DB ?? "ugc",
        user: process.env.PGUSER ?? process.env.POSTGRES_USER ?? "ugc",
        password: process.env.PGPASSWORD ?? process.env.POSTGRES_PASSWORD ?? "ugc",
      };
      pool = new Pool(config);
    }

    pool.on("error", (error: Error) => {
      this.logError("Unexpected PostgreSQL error", error);
    });

    await pool.query("SELECT 1");
    return pool;
  }

  private async createRedisClient(): Promise<RedisClient> {
    const redisUrl =
      process.env.REDIS_URL ?? `redis://${process.env.REDIS_HOST ?? "127.0.0.1"}:${process.env.REDIS_PORT ?? "6379"}`;

    const client = createClient({ url: redisUrl });

    client.on("error", (error: Error) => {
      this.logError("Redis client error", error);
    });

    await client.connect();
    return client;
  }

  private async ensureSchema() {
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");

      await client.query(`
        CREATE TABLE IF NOT EXISTS accounts (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          username TEXT NOT NULL,
          roles TEXT[] NOT NULL
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS experiences (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          owner_id TEXT NOT NULL REFERENCES accounts(id),
          status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
          version INTEGER NOT NULL,
          tags TEXT[] NOT NULL,
          thumbnail_url TEXT NOT NULL,
          play_url TEXT NOT NULL,
          last_published_at TIMESTAMPTZ
        );
      `);

      await client.query(
        `
        INSERT INTO accounts (id, email, username, roles)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id) DO NOTHING;
      `,
        ["acc-001", "creator@example.com", "starterCreator", ["creator"]],
      );

      await client.query(
        `
        INSERT INTO experiences (
          id,
          title,
          owner_id,
          status,
          version,
          tags,
          thumbnail_url,
          play_url,
          last_published_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO NOTHING;
      `,
        [
          "exp-starter",
          "Starter Experience",
          "acc-001",
          "published",
          3,
          ["singleplayer", "sandbox", "puzzle"],
          "/static/thumbnails/starter.png",
          "https://runtime.local/experiences/exp-starter",
          new Date().toISOString(),
        ],
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      this.logError("Failed to initialize database schema", error);
      throw error;
    } finally {
      client.release();
    }
  }

  private logError(message: string, error: unknown) {
    if (error instanceof Error) {
      this.logger.error(message, error.stack);
    } else {
      this.logger.error(`${message}: ${String(error)}`);
    }
  }
}