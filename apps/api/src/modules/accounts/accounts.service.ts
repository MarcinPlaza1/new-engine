import { Injectable, NotFoundException } from "@nestjs/common";
import { DatabaseService } from "../../database/database.service";

export interface Account {
  id: string;
  email: string;
  username: string;
  roles: ("creator" | "player" | "moderator")[];
}

@Injectable()
export class AccountsService {
  constructor(private readonly database: DatabaseService) {}

  async findAll(): Promise<Account[]> {
    const result = await this.database.postgres.query<AccountRow>(
      "SELECT id, email, username, roles FROM accounts ORDER BY username",
    );

    return (result.rows as AccountRow[]).map((row) => ({
      id: row.id,
      email: row.email,
      username: row.username,
      roles: row.roles as Account["roles"],
    }));
  }

  async findOne(id: string): Promise<Account> {
    const result = await this.database.postgres.query<AccountRow>(
      "SELECT id, email, username, roles FROM accounts WHERE id = $1",
      [id],
    );

    const account = (result.rows as AccountRow[]).at(0);
    if (!account) {
      throw new NotFoundException(`Account ${id} not found`);
    }

    return {
      id: account.id,
      email: account.email,
      username: account.username,
      roles: account.roles as Account["roles"],
    };
  }
}

type AccountRow = {
  id: string;
  email: string;
  username: string;
  roles: string[];
};