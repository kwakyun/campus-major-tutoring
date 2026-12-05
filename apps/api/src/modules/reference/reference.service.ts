import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { LifeZone, ReferenceDataRepository, Subject } from "./reference-data.repository";

/** 과목·생활권 참조 데이터. 다른 모듈은 이 서비스로만 참조 ID를 검증한다. */
@Injectable()
export class ReferenceService {
  constructor(private readonly repo: ReferenceDataRepository) {}

  listSubjects(): Subject[] {
    return this.repo.listSubjects();
  }

  listLifeZones(): LifeZone[] {
    return this.repo.listLifeZones();
  }

  subjectExists(id: string): boolean {
    return this.repo.subjectExists(id);
  }

  lifeZoneExists(id: string): boolean {
    return this.repo.lifeZoneExists(id);
  }

  requireSubject(id: string): void {
    if (!this.repo.subjectExists(id)) {
      throw new DomainError("VALIDATION_ERROR", `존재하지 않는 subjectId입니다: ${id}`);
    }
  }

  requireLifeZone(id: string): void {
    if (!this.repo.lifeZoneExists(id)) {
      throw new DomainError("VALIDATION_ERROR", `존재하지 않는 lifeZoneId입니다: ${id}`);
    }
  }
}
