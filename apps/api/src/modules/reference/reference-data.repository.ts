import { Injectable } from "@nestjs/common";

/**
 * 과목(subjects)·생활권(life_zones) 참조 데이터 (생활권 타겟 갱신).
 *
 * DB 테이블(subjects, life_zones, campuses, campus_life_zones)은 이미 S03-T02에서
 * 생성되었지만, apps/api는 아직 실제 PostgreSQL 접속 수단(pg 등 DB 클라이언트
 * 의존성)을 갖고 있지 않다 — apps/api/package.json·pnpm-lock.yaml은 A7 소유
 * 영역이며 이번 명령의 allowed_paths(apps/api/src/modules/identity|catalog|matching/**)
 * 밖이라 추가할 수 없다(MVP 기록(git 태그 mvp-final) "다음 단계로 이관하는 항목" 참고).
 *
 * 그래서 db/seeds/dev.sql과 동일한 UUID·이름으로 인메모리 참조 데이터를 둔다.
 * 실제 DB 연동 시 이 파일은 Postgres 조회로 교체되며, 이 파일이 정의하는
 * ReferenceDataRepository 인터페이스(형태)는 그대로 유지될 수 있도록 설계했다.
 *
 * 2026-09-19 갱신: 사용자 요청으로 초기 출시 생활권을 "가상대학교/서울" 플레이스홀더
 * 대신 목표 상권인 "부산대학교/부산"으로 타겟팅한다. UUID는 db/seeds/dev.sql과
 * 그대로 동기화했다 — ID를 바꾸면 이를 참조하는 courses/learning_requests 행이
 * 깨지므로 이름만 바꿨다. 이는 실제 부산대학교와의 공식 제휴를 의미하지 않는
 * 가상의 초기 출시 시나리오다(docs/decisions/policies.md — 허구 데이터에 실제
 * 기관명을 오인시키지 않을 것).
 *
 * 2026-09-19 추가 갱신: 사용자 요청("데이터셋을 더미데이터로 구성")에 따라 과목을
 * 하나 더 추가했다 — "자료구조와 알고리즘"(컴퓨터공학). courses/tutor-profile 등
 * 다른 인메모리 저장소의 더미 시드가 이 과목을 실제로 사용한다
 * (docs/backend/course-discovery.md §10 참고).
 */
export const PNU_CAMPUS_ID = "00000000-0000-0000-0000-000000000001";
export const PNU_MAIN_LIFE_ZONE_ID = "00000000-0000-0000-0000-000000000101";

export interface Subject {
  id: string;
  name: string;
  category: string;
  categoryLabel: string;
}

export interface Campus {
  id: string;
  code: string;
  name: string;
  region: string;
  lifeZoneIds: string[];
}

export interface LifeZone {
  id: string;
  code: string;
  name: string;
  campusId: string;
  campusAffiliations: string[];
}

@Injectable()
export class ReferenceDataRepository {
  private readonly subjects: Subject[] = [
    // 1. IT · 소프트웨어
    { id: "00000000-0000-0000-0000-000000000204", name: "파이썬 프로그래밍·데이터 분석", category: "it", categoryLabel: "IT · 소프트웨어" },
    { id: "00000000-0000-0000-0000-000000000203", name: "자료구조와 알고리즘", category: "it", categoryLabel: "IT · 소프트웨어" },
    { id: "00000000-0000-0000-0000-000000000205", name: "웹·앱 풀스택 개발", category: "it", categoryLabel: "IT · 소프트웨어" },
    { id: "00000000-0000-0000-0000-000000000206", name: "AI·머신러닝 기초", category: "it", categoryLabel: "IT · 소프트웨어" },

    // 2. 공학 · 자연과학
    { id: "00000000-0000-0000-0000-000000000207", name: "공업수학·선형대수", category: "eng", categoryLabel: "공학 · 자연과학" },
    { id: "00000000-0000-0000-0000-000000000208", name: "기계·전기·전자공학", category: "eng", categoryLabel: "공학 · 자연과학" },
    { id: "00000000-0000-0000-0000-000000000209", name: "물리·화학·생명과학", category: "eng", categoryLabel: "공학 · 자연과학" },

    // 3. 경영 · 경제 · 상경
    { id: "00000000-0000-0000-0000-000000000201", name: "미시·거시경제학", category: "biz", categoryLabel: "경영 · 경제 · 상경" },
    { id: "00000000-0000-0000-0000-000000000210", name: "경영·마케팅·전략", category: "biz", categoryLabel: "경영 · 경제 · 상경" },
    { id: "00000000-0000-0000-0000-000000000211", name: "회계·재무관리", category: "biz", categoryLabel: "경영 · 경제 · 상경" },
    { id: "00000000-0000-0000-0000-000000000212", name: "통계·R/SPSS 데이터분석", category: "biz", categoryLabel: "경영 · 경제 · 상경" },

    // 4. 인문 · 사회 · 법학
    { id: "00000000-0000-0000-0000-000000000213", name: "심리·사회과학", category: "hum", categoryLabel: "인문 · 사회 · 법학" },
    { id: "00000000-0000-0000-0000-000000000214", name: "법학·행정학", category: "hum", categoryLabel: "인문 · 사회 · 법학" },
    { id: "00000000-0000-0000-0000-000000000215", name: "학술 글쓰기·프레젠테이션", category: "hum", categoryLabel: "인문 · 사회 · 법학" },

    // 5. 디자인 · 미디어
    { id: "00000000-0000-0000-0000-000000000216", name: "UI/UX·피그마 디자인", category: "design", categoryLabel: "디자인 · 미디어" },
    { id: "00000000-0000-0000-0000-000000000217", name: "그래픽·브랜딩 디자인", category: "design", categoryLabel: "디자인 · 미디어" },
    { id: "00000000-0000-0000-0000-000000000218", name: "영상편집·모션그래픽", category: "design", categoryLabel: "디자인 · 미디어" },

    // 6. 어학 · 글로벌
    { id: "00000000-0000-0000-0000-000000000202", name: "전공·비즈니스 영어", category: "lang", categoryLabel: "어학 · 글로벌" },
    { id: "00000000-0000-0000-0000-000000000219", name: "제2외국어·글로벌 소통", category: "lang", categoryLabel: "어학 · 글로벌" },

    // 7. 취업 · 직무 실무
    { id: "00000000-0000-0000-0000-000000000220", name: "포트폴리오·프로젝트 멘토링", category: "career", categoryLabel: "취업 · 직무 실무" },
  ];

  private readonly campuses: Campus[] = [
    {
      id: PNU_CAMPUS_ID,
      code: "pnu",
      name: "부산대학교",
      region: "부산",
      lifeZoneIds: [PNU_MAIN_LIFE_ZONE_ID],
    },
  ];

  private readonly lifeZones: LifeZone[] = [
    {
      id: PNU_MAIN_LIFE_ZONE_ID,
      code: "pnu-main",
      name: "부산대학교 정문~부산대역 생활권",
      campusId: PNU_CAMPUS_ID,
      campusAffiliations: [PNU_CAMPUS_ID],
    },
  ];

  listSubjects(): Subject[] {
    return [...this.subjects];
  }

  listCampuses(): Campus[] {
    return this.campuses.map((c) => ({ ...c, lifeZoneIds: [...c.lifeZoneIds] }));
  }

  findCampusById(id: string): Campus | undefined {
    const campus = this.campuses.find((c) => c.id === id);
    return campus ? { ...campus, lifeZoneIds: [...campus.lifeZoneIds] } : undefined;
  }

  campusExists(id: string): boolean {
    return this.campuses.some((c) => c.id === id);
  }

  findLifeZoneIdsByCampusId(campusId: string): string[] {
    const campus = this.campuses.find((c) => c.id === campusId);
    return campus ? [...campus.lifeZoneIds] : [];
  }

  listLifeZones(): LifeZone[] {
    return this.lifeZones.map((z) => ({
      ...z,
      campusAffiliations: [...z.campusAffiliations],
    }));
  }

  subjectExists(id: string): boolean {
    return this.subjects.some((s) => s.id === id);
  }

  findSubjectById(id: string): Subject | undefined {
    return this.subjects.find((s) => s.id === id);
  }

  isValidCategory(category: string): boolean {
    return this.subjects.some((s) => s.category === category);
  }

  findCategoryLabel(category: string): string | undefined {
    return this.subjects.find((s) => s.category === category)?.categoryLabel;
  }

  findCategoryDefaultSubject(category: string): Subject | undefined {
    return this.subjects.find((s) => s.category === category);
  }

  lifeZoneExists(id: string): boolean {
    return this.lifeZones.some((z) => z.id === id);
  }
}
