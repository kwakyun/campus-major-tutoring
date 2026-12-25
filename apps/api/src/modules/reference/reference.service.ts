import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { Campus, LifeZone, ReferenceDataRepository, Subject } from "./reference-data.repository";

/** 과목·캠퍼스·생활권 참조 데이터. 다른 모듈은 이 서비스로만 참조 ID와 매핑을 조회한다. */
@Injectable()
export class ReferenceService {
  constructor(private readonly repo: ReferenceDataRepository) {}

  listSubjects(): Subject[] {
    return this.repo.listSubjects();
  }

  listCampuses(): Campus[] {
    return this.repo.listCampuses();
  }

  findCampusById(id: string): Campus | undefined {
    return this.repo.findCampusById(id);
  }

  campusExists(id: string): boolean {
    return this.repo.campusExists(id);
  }

  /** campusId에 소속된 생활권 ID 목록을 반환한다. 매핑이 없으면 빈 배열. */
  findLifeZoneIdsByCampusId(campusId: string): string[] {
    return this.repo.findLifeZoneIdsByCampusId(campusId);
  }

  /** campusId의 대표 생활권 ID를 반환한다. */
  findLifeZoneIdByCampusId(campusId: string): string | undefined {
    return this.repo.findLifeZoneIdsByCampusId(campusId)[0];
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

  findSubjectById(id: string): Subject | undefined {
    return this.repo.findSubjectById(id);
  }

  findCategoryLabel(category: string): string | undefined {
    return this.repo.findCategoryLabel(category);
  }

  requireCategoryDefaultSubject(category: string): Subject {
    const subject = this.repo.findCategoryDefaultSubject(category);
    if (!subject) {
      throw new DomainError("VALIDATION_ERROR", `존재하지 않는 대분류(category)입니다: ${category}`);
    }
    return subject;
  }

  requireLifeZone(id: string): void {
    if (!this.repo.lifeZoneExists(id)) {
      throw new DomainError("VALIDATION_ERROR", `존재하지 않는 lifeZoneId입니다: ${id}`);
    }
  }
}
