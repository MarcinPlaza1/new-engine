import { Controller, Get, Param } from "@nestjs/common";
import { AccountsService } from "./accounts.service";

@Controller("accounts")
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  findAll() {
    return this.accounts.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.accounts.findOne(id);
  }
}
