import { Controller, Get } from "@nestjs/common";
import { ReferenceService } from "./reference.service";

@Controller()
export class ReferenceController {
  constructor(private readonly reference: ReferenceService) {}

  @Get("subjects")
  listSubjects() {
    return this.reference.listSubjects();
  }

  @Get("life-zones")
  listLifeZones() {
    return this.reference.listLifeZones();
  }
}
