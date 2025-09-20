import { Injectable, NotFoundException } from "@nestjs/common";
import { DatabaseService } from "../../database/database.service";

export interface ExperienceSummary {
  id: string;
  title: string;
  ownerId: string;
  status: "draft" | "published";
  version: number;
  tags: string[];
  thumbnailUrl: string;
  playUrl: string;
  lastPublishedAt?: string;
}

@Injectable()
export class CatalogService {
  constructor(private readonly database: DatabaseService) {}

  async findAll(ownerId?: string): Promise<ExperienceSummary[]> {
    const baseQuery =
      "SELECT id, title, owner_id, status, version, tags, thumbnail_url, play_url, last_published_at FROM experiences";

    if (!ownerId) {
      const result = await this.database.postgres.query<ExperienceRow>(
        `${baseQuery} ORDER BY last_published_at DESC NULLS LAST, title ASC`,
      );
      return (result.rows as ExperienceRow[]).map((row) => this.mapExperience(row));
    }

    const result = await this.database.postgres.query<ExperienceRow>(
      `${baseQuery} WHERE owner_id = $1 ORDER BY last_published_at DESC NULLS LAST, title ASC`,
      [ownerId],
    );

    return (result.rows as ExperienceRow[]).map((row) => this.mapExperience(row));
  }

  async findOne(id: string): Promise<ExperienceSummary> {
    const result = await this.database.postgres.query<ExperienceRow>(
      "SELECT id, title, owner_id, status, version, tags, thumbnail_url, play_url, last_published_at FROM experiences WHERE id = $1",
      [id],
    );

    const experience = (result.rows as ExperienceRow[]).at(0);
    if (!experience) {
      throw new NotFoundException(`Experience ${id} not found`);
    }

    return this.mapExperience(experience);
  }

  async publishDraft(draft: ExperienceSummary): Promise<void> {
    await this.database.postgres.query(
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
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          owner_id = EXCLUDED.owner_id,
          status = EXCLUDED.status,
          version = EXCLUDED.version,
          tags = EXCLUDED.tags,
          thumbnail_url = EXCLUDED.thumbnail_url,
          play_url = EXCLUDED.play_url,
          last_published_at = EXCLUDED.last_published_at;
      `,
      [
        draft.id,
        draft.title,
        draft.ownerId,
        draft.status,
        draft.version,
        draft.tags,
        draft.thumbnailUrl,
        draft.playUrl,
        draft.lastPublishedAt ?? null,
      ],
    );
  }

  private mapExperience(row: ExperienceRow): ExperienceSummary {
    return {
      id: row.id,
      title: row.title,
      ownerId: row.owner_id,
      status: row.status as ExperienceSummary["status"],
      version: row.version,
      tags: row.tags,
      thumbnailUrl: row.thumbnail_url,
      playUrl: row.play_url,
      lastPublishedAt: row.last_published_at ? row.last_published_at.toISOString() : undefined,
    };
  }
}

type ExperienceRow = {
  id: string;
  title: string;
  owner_id: string;
  status: string;
  version: number;
  tags: string[];
  thumbnail_url: string;
  play_url: string;
  last_published_at: Date | null;
};