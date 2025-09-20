import { Controller, Get, Param, Query } from "@nestjs/common";
import { CatalogService } from "./catalog.service";

@Controller("catalog")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get("experiences")
  findAll(@Query("ownerId") ownerId?: string) {
    return this.catalog.findAll(ownerId);
  }

  @Get("experiences/:id")
  findOne(@Param("id") id: string) {
    return this.catalog.findOne(id);
  }
}
