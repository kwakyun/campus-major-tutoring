import { Injectable, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { ResettableForTest } from "../../common/resettable";
import {
  normalizeSearchQuery,
  SEARCH_SYNONYMS,
  SEARCH_WEIGHTS,
  type NormalizedSearchQuery,
} from "../../common/search/query-normalizer";
import {
  SEARCH_MIN_QUERY_LENGTH,
  SEARCH_MIN_SCORE,
  SEARCH_SUBJECT_FIELDS,
} from "../../common/search/search-policy";
import { ReferenceService } from "../reference/reference.service";
import {
  COURSE_STATUS_TRANSITIONS,
  ClassFormat,
  CourseRecord,
  CourseStatus,
  CurriculumVersionRecord,
} from "./course.types";
import type {
  CourseCategory,
  CoursesRepositoryPort,
  CreateCourseInput,
  ListPublicCoursesFilter,
  PublicCoursePage,
  UpdateCourseInput,
} from "./courses.repository.port";

export type {
  CourseCategory,
  CreateCourseInput,
  ListPublicCoursesFilter,
  PublicCoursePage,
  UpdateCourseInput,
};

/**
 * 수업(courses)·커리큘럼 버전(curriculum_versions) 인메모리 저장소.
 *
 * S03-T02에서 실제 PostgreSQL 스키마(db/migrations/0002_catalog_and_transactions.sql)는
 * 이미 만들어졌으나, apps/api는 아직 DB 클라이언트 의존성이 없어 실제 접속을 구현할 수
 * 없다(reference-data.repository.ts 상단 주석과 동일한 사유 — MVP 기록(git 태그 mvp-final)
 * "다음 단계로 이관하는 항목" 참고). 이 저장소는 DB 스키마와 동일한 필드 구조를
 * 유지해 이후 실제 Postgres 리포지토리로 교체할 때 컨트롤러 코드를 바꾸지 않아도
 * 되도록 설계했다.
 *
 * 2026-09-19: 사용자 요청("데이터셋을 더미데이터로 구성")에 따라 생성자에서 더미 수업
 * 3건(공개)·1건(심사중)을 시드한다 — 이전에는 인메모리 저장소가 완전히 비어 있어 실제
 * 앱을 띄워도(`pnpm run dev`) 수업 목록이 항상 빈 화면이었다(db/seeds/dev.sql은
 * apps/api에 DB 클라이언트가 없어 실행되지 않으므로 실제로는 아무 효과가 없었다).
 * 자세한 근거는 docs/backend/course-discovery.md §10 참고.
 */
const SEED_TUTOR_ECONOMICS = "seed-tutor-0001"; // DevSessionVerifier "dev-tutor"와 동일 — 로그인해 직접 관리 가능
const SEED_TUTOR_ENGLISH = "seed-tutor-0002"; // 로그인 픽스처 없음 — 다른 교육자로서 목록에만 노출
const SEED_TUTOR_CS = "seed-tutor-0003"; // 로그인 픽스처 없음 — 다른 교육자로서 목록에만 노출

const SEED_SUBJECT_PYTHON = "00000000-0000-0000-0000-000000000204";
const SEED_SUBJECT_ECONOMICS = "00000000-0000-0000-0000-000000000201";
const SEED_SUBJECT_ENGLISH = "00000000-0000-0000-0000-000000000202";
const SEED_SUBJECT_CS = "00000000-0000-0000-0000-000000000203";
const SEED_SUBJECT_ENG_MATH = "00000000-0000-0000-0000-000000000207";
const SEED_SUBJECT_ACCOUNTING = "00000000-0000-0000-0000-000000000211";
const SEED_SUBJECT_WRITING = "00000000-0000-0000-0000-000000000215";
const SEED_SUBJECT_DESIGN = "00000000-0000-0000-0000-000000000216";
const SEED_SUBJECT_CAREER = "00000000-0000-0000-0000-000000000220";
const SEED_SUBJECT_FULLSTACK = "00000000-0000-0000-0000-000000000205";
const SEED_LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101"; // 부산대학교 정문~부산대역 생활권
const SEED_POLICY_VERSION = "00000000-0000-0000-0000-000000000301"; // db/seeds/dev.sql과 동일

interface SeedCourseInput extends CreateCourseInput {
  id: string;
  tutorId: string;
  status: CourseStatus;
}

const SEED_COURSES: SeedCourseInput[] = [
  {
    id: "course-seed-0-python",
    tutorId: SEED_TUTOR_CS,
    subjectId: SEED_SUBJECT_PYTHON,
    category: "it",
    customTopic: "파이썬 · 판다스 데이터 조작",
    classFormat: "one_on_one",
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "비전공 대학생 및 전공 기초 수강생 (경영·인문·자연계열)",
    prerequisiteLevel: "프로그래밍 경험 전혀 없음 (비전공자 환영)",
    learningGoal: "파이썬으로 데이터 다루기 — 엑셀보다 빠른 데이터 조작 실습",
    unitBreakdown: [
      { title: "1주차: 파이썬 기초 문법 & 환경 설정", description: "Jupyter Notebook 설치 및 기초 자료형·조건문 실습" },
      { title: "2주차: 판다스(Pandas) 데이터 조작", description: "CSV 파일 불러오기, 결측치 처리, 원하는 조건 행/열 필터링" },
      { title: "3주차: 데이터 시각화 및 과제 코드 리뷰", description: "Matplotlib 그래프 생성 및 1:1 과제 코드 리뷰" },
    ],
    totalMinutes: 60,
    expectedOutcome: "엑셀 노가다 대신 파이썬 코드로 10초 만에 데이터 전처리 및 분석 완성",
    sampleDescription: "예제 데이터 파일을 직접 다루며 판다스(Pandas) 기초부터 1:1 코드 리뷰까지 비전공자 눈높이로 60분 만에 마스터합니다.",
    capacity: 1,
    askingPrice: 35000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
    curriculumSource: "manual",
  },
  {
    id: "course-seed-econ-1",
    tutorId: SEED_TUTOR_ECONOMICS,
    subjectId: SEED_SUBJECT_ECONOMICS,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "부산대학교 경제학과 1~2학년",
    prerequisiteLevel: null,
    learningGoal: "미시경제학 중간고사 대비 — 수요공급·시장균형 개념 정리",
    unitBreakdown: [
      { title: "1주차: 수요와 공급", description: "수요곡선·공급곡선 이동 요인 정리" },
      { title: "2주차: 시장균형과 탄력성", description: "균형가격 계산, 가격탄력성 문제풀이" },
      { title: "3주차: 기출 문제 풀이", description: "최근 3개년 중간고사 기출 유형 풀이" },
    ],
    totalMinutes: 180,
    expectedOutcome: "중간고사 기출 유형 80% 이상 스스로 풀이 가능",
    sampleDescription: "수요·공급 그래프를 손으로 그리며 직접 설명하는 방식으로 진행합니다.",
    capacity: 1,
    askingPrice: 240000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-econ-2",
    tutorId: SEED_TUTOR_ECONOMICS,
    subjectId: SEED_SUBJECT_ECONOMICS,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "부산대학교 경제학과 2~3학년",
    prerequisiteLevel: "미시경제학 기초 수강 완료",
    learningGoal: "미시경제학 기말고사 대비 — 생산자이론·시장구조 심화",
    unitBreakdown: [
      { title: "1주차: 생산자이론", description: "비용함수, 이윤극대화 조건" },
      { title: "2주차: 시장구조", description: "완전경쟁·독점·과점 비교" },
    ],
    totalMinutes: 120,
    expectedOutcome: "시장구조별 균형 조건을 비교해 설명할 수 있음",
    sampleDescription: null,
    capacity: 1,
    askingPrice: 240000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    // 교육자가 등록 후 아직 공개 검토를 마치지 않은 상태를 보여주는 예시(draft/published 외 상태 시연용).
    status: "pending_review",
  },
  {
    id: "course-seed-english-1",
    tutorId: SEED_TUTOR_ENGLISH,
    subjectId: SEED_SUBJECT_ENGLISH,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "전공 원서 독해 및 영어 발표가 필요한 대학생",
    prerequisiteLevel: null,
    learningGoal: "전공·비즈니스 영어 독해 및 프레젠테이션 1:1 마스터",
    unitBreakdown: [
      { title: "1~2주차: 비즈니스·전공 원서 핵심 구문 독해", description: "아티클·전공 원서·영문 리포트 구조 파악 및 핵심 요약 훈련" },
      { title: "3~5주차: 영문 이메일·제안서 작성 실습", description: "실무·학술 커뮤니케이션에 쓰이는 명확한 영문 표현과 문단 구성" },
      { title: "6~8주차: 영어 프레젠테이션 & Q&A 리허설", description: "슬라이드 발표 스크립트 교정 및 즉석 질의응답 1:1 피드백" },
    ],
    totalMinutes: 120,
    expectedOutcome: "비즈니스·전공 영어 프레젠테이션 & 원서 독해 마스터 및 10분 영문 발표 완성",
    sampleDescription: "전공 원서 지문과 비즈니스 발표 자료를 바탕으로 문장 구조 분석부터 발음·질의응답까지 1:1로 코칭합니다.",
    capacity: 1,
    askingPrice: 200000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-cs-1",
    tutorId: SEED_TUTOR_CS,
    subjectId: SEED_SUBJECT_CS,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "컴퓨터공학전공 2~3학년",
    prerequisiteLevel: null,
    learningGoal: "자료구조와 알고리즘 전공 필수 대비 — 배열·연결리스트·트리·그래프 핵심 개념",
    unitBreakdown: [
      { title: "1주차: 배열·연결리스트", description: "시간복잡도 비교, 구현 실습" },
      { title: "2주차: 스택·큐·트리", description: "이진트리 순회, BST 구현" },
      { title: "3주차: 그래프 알고리즘", description: "BFS/DFS, 최단경로 기초" },
    ],
    totalMinutes: 150,
    expectedOutcome: "전공 필수 과목 과제·시험에서 자료구조 구현 문제를 스스로 해결 가능",
    sampleDescription: "매 회차 화이트보드에 자료구조를 직접 그리며 구현 코드까지 함께 작성합니다.",
    capacity: 1,
    askingPrice: 260000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-design-1",
    tutorId: SEED_TUTOR_ENGLISH,
    subjectId: SEED_SUBJECT_DESIGN,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "UI/UX 입문자 및 디자인·IT 협업 프로젝트 준비생",
    prerequisiteLevel: "디자인 툴 경험 없어도 수강 가능",
    learningGoal: "UI/UX·피그마(Figma) 오토레이아웃부터 디자인 시스템·프로토타입 완성",
    unitBreakdown: [
      { title: "1주차: 피그마 인터페이스 & 오토레이아웃", description: "프레임, 컨스트레인트, 반응형 컴포넌트 기초 설계" },
      { title: "2주차: 디자인 시스템 & 컴포넌트 배리언츠", description: "타이포그래피·컬러 토큰 및 재사용 UI 라이브러리 구축" },
      { title: "3주차: 인터랙티브 프로토타입 & 리뷰", description: "실제 서비스 화면 3종 제작 및 UX 사용성 1:1 피드백" },
    ],
    totalMinutes: 90,
    expectedOutcome: "피그마 기반 모바일·웹 UI 프로토타입 및 디자인 시스템 1세트 완성",
    sampleDescription: "현업·공모전 프로젝트 화면을 예시로 오토레이아웃과 컴포넌트 설계 습관을 1:1로 교정합니다.",
    capacity: 1,
    askingPrice: 45000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-eng-1",
    tutorId: SEED_TUTOR_CS,
    subjectId: SEED_SUBJECT_ENG_MATH,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "공과대학 1~2학년 및 선형대수·미분방정식 수강생",
    prerequisiteLevel: "고등학교 미적분 기초",
    learningGoal: "공업수학·선형대수 핵심 원리 정복 — 행렬·고유값부터 라플라스 변환까지",
    unitBreakdown: [
      { title: "1주차: 상미분방정식과 라플라스 변환", description: "1계·2계 미분방정식 풀이 절차 및 공학 응용 문제 정리" },
      { title: "2주차: 선형대수 핵심 — 벡터공간과 행렬", description: "가우스 소거법, 랭크, 기저와 차원 직관적 이해" },
      { title: "3주차: 고유값·고유벡터 및 기출 풀이", description: "대각화와 전공 시험 빈출 서술형 문제 집중 훈련" },
    ],
    totalMinutes: 120,
    expectedOutcome: "공업수학·선형대수 중간·기말 핵심 증명 및 계산 문제 자력 풀이",
    sampleDescription: "단순 공식 암기가 아니라 물리·공학 의미를 함께 짚어주며 문제 풀이 흐름을 잡아드립니다.",
    capacity: 1,
    askingPrice: 40000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-biz-1",
    tutorId: SEED_TUTOR_ECONOMICS,
    subjectId: SEED_SUBJECT_ACCOUNTING,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "경영·경제학과 재학생 및 재무제표 분석이 필요한 비전공자",
    prerequisiteLevel: "회계원리 미수강자도 참여 가능",
    learningGoal: "회계·재무관리 실전 — 재무제표 3표 연결과 기업가치평가(DCF) 입문",
    unitBreakdown: [
      { title: "1주차: 재무상태표·손익계산서·현금흐름표", description: "실제 상장사 사업보고서를 활용한 재무제표 구조 읽기" },
      { title: "2주차: 화폐의 시간가치와 NPV·IRR", description: "자본예산 의사결정과 WACC 개념 정리" },
      { title: "3주차: 사례 기반 기업 재무비율 분석", description: "수익성·안정성 지표 산출 및 리포트 작성 피드백" },
    ],
    totalMinutes: 90,
    expectedOutcome: "상장사 재무제표 핵심 지표를 직접 해석하고 투자·과제 리포트 작성 가능",
    sampleDescription: "실제 기업 공시 자료를 같이 열어두고 분개와 재무비율 흐름을 눈높이에 맞춰 설명합니다.",
    capacity: 1,
    askingPrice: 42000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-hum-1",
    tutorId: SEED_TUTOR_ENGLISH,
    subjectId: SEED_SUBJECT_WRITING,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "전공 레포트·졸업논문·발표 스크립트 완성도를 높이고 싶은 대학생",
    prerequisiteLevel: null,
    learningGoal: "학술 글쓰기·프레젠테이션 1:1 첨삭 — 논리적 개요 구성부터 최종 발표까지",
    unitBreakdown: [
      { title: "1주차: 문제의식 도출과 논문·레포트 개요 설계", description: "주제 좁히기, 선행연구 정리 및 논지 구조화" },
      { title: "2주차: 문단 전개와 인용·각주 클리닉", description: "초안 문장 교정 및 설득력 있는 근거 배치 연습" },
      { title: "3주차: 발표 슬라이드 스토리라인 & 피드백", description: "핵심 메시지 요약과 청중 질의 대응 전략" },
    ],
    totalMinutes: 60,
    expectedOutcome: "A+ 기준에 부합하는 전공 레포트 초안 및 5분 핵심 발표 구성안 완성",
    sampleDescription: "수강생이 작성해 온 과제 초안을 화면에 띄우고 문장·논리 단위로 실시간 첨삭을 진행합니다.",
    capacity: 1,
    askingPrice: 32000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-career-1",
    tutorId: SEED_TUTOR_CS,
    subjectId: SEED_SUBJECT_CAREER,
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "인턴·신입 지원을 앞둔 대학교 3~4학년 및 프로젝트 정리 희망자",
    prerequisiteLevel: "프로젝트 경험 1건 이상 보유 권장",
    learningGoal: "포트폴리오·프로젝트 멘토링 — 직무 적합성 중심의 경험 구조화 및 1:1 리뷰",
    unitBreakdown: [
      { title: "1주차: 보유 경험 인벤토리 정리", description: "수업·동아리·팀 프로젝트에서 직무 핵심 역량 추출" },
      { title: "2주차: 문제해결 중심 포트폴리오 재구성", description: "배경-가설-실행-성과 구조로 프로젝트 스토리텔링 강화" },
      { title: "3주차: 모의 실무 면접 & 질의응답 코칭", description: "포트폴리오 기반 꼬리질문 대비 및 답변 구조화" },
    ],
    totalMinutes: 90,
    expectedOutcome: "지원 직무에 맞춘 프로젝트 포트폴리오 1차 완성본 및 면접 예상 질문 리스트 확보",
    sampleDescription: "기존 노션·PDF 포트폴리오를 사전에 검토한 뒤 90분간 집중적으로 구조와 표현을 다듬습니다.",
    capacity: 1,
    askingPrice: 50000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
  },
  {
    id: "course-seed-group-1",
    tutorId: SEED_TUTOR_CS,
    subjectId: SEED_SUBJECT_FULLSTACK,
    category: "it",
    customTopic: "React · Next.js 실전 팀 프로젝트",
    classFormat: "group",
    lifeZoneId: SEED_LIFE_ZONE_MAIN,
    targetAudience: "프론트엔드 기초 문법을 익히고 소규모 그룹으로 실전 웹 프로젝트를 완성하고 싶은 대학생",
    prerequisiteLevel: "HTML/CSS·JavaScript 기초 경험",
    learningGoal: "[1:N 그룹] React · Next.js 실전 웹 서비스 클론 & 코드 리뷰 스터디",
    unitBreakdown: [
      { title: "1주차: Next.js App Router & 상태 설계", description: "실무형 폴더 구조, 서버/클라이언트 컴포넌트 분리" },
      { title: "2주차: API 연동 & 팀 코드 리뷰", description: "비동기 데이터 페칭, 에러 핸들링 및 PR 기반 동료 리뷰" },
      { title: "3주차: 배포 & 포트폴리오 회고", description: "Vercel 배포, 성능 점검 및 1:N 그룹 데모 발표" },
    ],
    totalMinutes: 120,
    expectedOutcome: "최대 3인 소규모 그룹으로 실제 동작하는 Next.js 웹 앱 1종 완성 및 배포",
    sampleDescription: "최대 3명의 수강생이 함께 참여하는 1:N 소규모 실습 그룹입니다. 동일한 커리큘럼과 시간대에 맞춰 각자 독립 예약 후 합류할 수 있습니다.",
    capacity: 3,
    askingPrice: 28000,
    feeBps: 1500,
    policyVersionId: SEED_POLICY_VERSION,
    status: "published",
    curriculumSource: "manual",
  },
];

const SEED_CATEGORY_BY_SUBJECT: Record<string, CourseCategory> = {
  [SEED_SUBJECT_PYTHON]: "it",
  [SEED_SUBJECT_CS]: "it",
  [SEED_SUBJECT_FULLSTACK]: "it",
  [SEED_SUBJECT_ENG_MATH]: "eng",
  [SEED_SUBJECT_ECONOMICS]: "biz",
  [SEED_SUBJECT_ACCOUNTING]: "biz",
  [SEED_SUBJECT_WRITING]: "hum",
  [SEED_SUBJECT_DESIGN]: "design",
  [SEED_SUBJECT_ENGLISH]: "lang",
  [SEED_SUBJECT_CAREER]: "career",
};

export const FALLBACK_CATEGORY_LABELS: Readonly<Record<CourseCategory, string>> = {
  it: "IT · 소프트웨어",
  eng: "공학 · 자연과학",
  biz: "경영 · 경제 · 상경",
  hum: "인문 · 사회 · 법학",
  design: "디자인 · 미디어",
  lang: "어학 · 글로벌",
  career: "취업 · 직무 실무",
};

const FALLBACK_CAMPUS_LIFE_ZONES: Readonly<Record<string, readonly string[]>> = {
  "00000000-0000-0000-0000-000000000001": [SEED_LIFE_ZONE_MAIN],
};

export const VALID_COURSE_CATEGORIES: ReadonlySet<CourseCategory> = new Set<CourseCategory>([
  "it",
  "eng",
  "biz",
  "hum",
  "design",
  "lang",
  "career",
]);

export const VALID_CLASS_FORMATS: ReadonlySet<ClassFormat> = new Set<ClassFormat>([
  "one_on_one",
  "group",
]);

export const MAX_SEARCH_QUERY_LENGTH = 100;

export function validateListPublicFilter(filter: ListPublicCoursesFilter): void {
  if (filter.q !== undefined && filter.q.length > MAX_SEARCH_QUERY_LENGTH) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `검색어(q)는 최대 ${MAX_SEARCH_QUERY_LENGTH}자까지 입력할 수 있습니다.`,
    );
  }
  if (
    filter.category !== undefined &&
    (filter.category as string) !== "" &&
    !VALID_COURSE_CATEGORIES.has(filter.category)
  ) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "category는 it, eng, biz, hum, design, lang, career 중 하나여야 합니다.",
    );
  }
  if (
    filter.classFormat !== undefined &&
    (filter.classFormat as string) !== "" &&
    !VALID_CLASS_FORMATS.has(filter.classFormat)
  ) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "classFormat은 one_on_one 또는 group이어야 합니다.",
    );
  }
}

export function normalizeSearchableField(text: string | null | undefined): string {
  if (!text) return "";
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesSearchTerm(normalizedField: string, term: string): boolean {
  if (!normalizedField || !term) return false;
  // 1~2글자 영문/숫자 약어(예: r, os, ui, ux, db)는 다른 영단어 내부 오탐을 막기 위해 영숫자 경계로 매칭한다.
  if (/^[a-z0-9]{1,2}$/.test(term)) {
    const boundaryRe = new RegExp(`(?<![a-z0-9])${escapeRegExp(term)}(?![a-z0-9])`);
    return boundaryRe.test(normalizedField);
  }
  return normalizedField.includes(term);
}

export interface CourseSearchFields {
  title: string;
  customTopic: string;
  subjectName: string;
  description: string;
  category: string;
}

export interface CourseSearchEvaluation {
  matched: boolean;
  score: number;
}

function getTermSynonymCandidates(term: string): string[] {
  const candidates = new Set<string>([term]);
  const synonyms = SEARCH_SYNONYMS[term];
  if (synonyms) {
    for (const syn of synonyms) {
      const normalizedSyn = normalizeSearchableField(syn);
      if (normalizedSyn) candidates.add(normalizedSyn);
    }
  }
  return [...candidates];
}

/**
 * V5.1 검색 품질 정책(D-V51-2) 단일 평가 함수.
 * 인메모리(CoursesRepository)와 PG(PgCoursesRepository)가 동일하게 소비한다.
 * - 최소 검색어 길이(SEARCH_MIN_QUERY_LENGTH=2) 미달 시 빈 결과
 * - 모든 질의 토큰이 최소 1개 필드에 매칭(AND)
 * - 그중 최소 1개 토큰은 title(learningGoal)/subjectName/customTopic에 매칭
 * - 총점 >= SEARCH_MIN_SCORE(2) (설명 낱개 1점만으로 노출 금지)
 */
export function evaluateCourseSearchMatch(
  fields: CourseSearchFields,
  parsedQuery: NormalizedSearchQuery,
): CourseSearchEvaluation {
  if (
    parsedQuery.normalized.length < SEARCH_MIN_QUERY_LENGTH ||
    parsedQuery.terms.length === 0
  ) {
    return { matched: false, score: 0 };
  }

  let totalScore = 0;
  let hasSubjectFieldMatch = false;

  for (const term of parsedQuery.terms) {
    const candidates = getTermSynonymCandidates(term);
    const fieldMatches = {
      title: candidates.some((c) => matchesSearchTerm(fields.title, c)),
      customTopic: candidates.some((c) => matchesSearchTerm(fields.customTopic, c)),
      subjectName: candidates.some((c) => matchesSearchTerm(fields.subjectName, c)),
      description: candidates.some((c) => matchesSearchTerm(fields.description, c)),
      category: candidates.some((c) => matchesSearchTerm(fields.category, c)),
    };

    const matchedAnyField =
      fieldMatches.title ||
      fieldMatches.customTopic ||
      fieldMatches.subjectName ||
      fieldMatches.description ||
      fieldMatches.category;

    if (!matchedAnyField) {
      return { matched: false, score: 0 };
    }

    if (SEARCH_SUBJECT_FIELDS.some((subjectField) => fieldMatches[subjectField])) {
      hasSubjectFieldMatch = true;
    }

    if (fieldMatches.title) totalScore += SEARCH_WEIGHTS.title;
    if (fieldMatches.customTopic) totalScore += SEARCH_WEIGHTS.customTopic;
    if (fieldMatches.subjectName) totalScore += SEARCH_WEIGHTS.subjectName;
    if (fieldMatches.description) totalScore += SEARCH_WEIGHTS.description;
    if (fieldMatches.category) totalScore += SEARCH_WEIGHTS.category;
  }

  if (!hasSubjectFieldMatch || totalScore < SEARCH_MIN_SCORE) {
    return { matched: false, score: 0 };
  }

  return { matched: true, score: totalScore };
}

/** V5.1 기본 정렬: createdAt 내림차순, 동률 시 id 오름차순(tie-breaker). */
export function compareCoursesByCreatedAtDesc(a: CourseRecord, b: CourseRecord): number {
  const aMs = Date.parse(a.createdAt);
  const bMs = Date.parse(b.createdAt);
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && bMs !== aMs) {
    return bMs - aMs;
  }
  if (b.createdAt !== a.createdAt) {
    return b.createdAt.localeCompare(a.createdAt);
  }
  return a.id.localeCompare(b.id);
}

export function buildCourseSearchFields(
  course: CourseRecord,
  subjectName: string,
  effectiveCategory: string | null,
  categoryLabel: string,
): CourseSearchFields {
  return {
    title: normalizeSearchableField(course.learningGoal),
    customTopic: normalizeSearchableField(course.customTopic),
    subjectName: normalizeSearchableField(subjectName),
    description: normalizeSearchableField(
      [course.sampleDescription, course.targetAudience, course.expectedOutcome]
        .filter((part): part is string => Boolean(part))
        .join(" "),
    ),
    category: normalizeSearchableField(
      [effectiveCategory, categoryLabel]
        .filter((part): part is string => Boolean(part))
        .join(" "),
    ),
  };
}

function resolveClassFormat(capacity: number, requested?: ClassFormat): ClassFormat {
  if (capacity > 1) return "group";
  return requested === "group" ? "group" : "one_on_one";
}

@Injectable()
export class CoursesRepository implements CoursesRepositoryPort, ResettableForTest {
  private courses = new Map<string, CourseRecord>();
  private curriculumVersions: CurriculumVersionRecord[] = [];
  // course-seed-*는 별도 문자열 접두어를 쓰지만, 향후 실제 생성 ID(course-N)와 절대
  // 겹치지 않도록 seq를 넉넉히 띄워서 시작한다.
  private seq = 1000;

  constructor(@Optional() private readonly reference?: ReferenceService) {
    this.resetForTest();
  }

  resetForTest(): void {
    this.courses = new Map();
    this.curriculumVersions = [];
    this.seq = 1000;
    const baseTimeMs = Date.now() - (SEED_COURSES.length + 1) * 60_000;
    for (let idx = 0; idx < SEED_COURSES.length; idx += 1) {
      const seed = SEED_COURSES[idx];
      const seededAt = new Date(baseTimeMs + idx * 60_000).toISOString();
      const capacity = seed.capacity ?? 1;
      const record: CourseRecord = {
        id: seed.id,
        tutorId: seed.tutorId,
        subjectId: seed.subjectId ?? "",
        category: seed.category ?? (seed.subjectId ? SEED_CATEGORY_BY_SUBJECT[seed.subjectId] ?? null : null),
        customTopic: seed.customTopic ?? null,
        classFormat: resolveClassFormat(capacity, seed.classFormat),
        lifeZoneId: seed.lifeZoneId,
        targetAudience: seed.targetAudience ?? null,
        prerequisiteLevel: seed.prerequisiteLevel ?? null,
        learningGoal: seed.learningGoal,
        unitBreakdown: (seed.unitBreakdown ?? []).map((u) => ({ ...u })),
        totalMinutes: seed.totalMinutes ?? null,
        expectedOutcome: seed.expectedOutcome ?? null,
        sampleDescription: seed.sampleDescription ?? null,
        capacity,
        askingPrice: seed.askingPrice,
        feeBps: seed.feeBps ?? null,
        policyVersionId: seed.policyVersionId ?? null,
        status: seed.status,
        // 시드 데이터는 전부 사람이 미리 작성해 둔 것이라 "manual"로 표시한다
        // (에드혹 추가, MVP 기록(git 태그 mvp-final)).
        curriculumSource: seed.curriculumSource ?? "manual",
        createdAt: seededAt,
        updatedAt: seededAt,
      };
      this.courses.set(record.id, record);
      this.curriculumVersions.push({
        id: `curriculum-${record.id}`,
        courseId: record.id,
        version: 1,
        contentSnapshot: {
          learningGoal: record.learningGoal,
          unitBreakdown: record.unitBreakdown,
          expectedOutcome: record.expectedOutcome,
        },
        clonedFromCourseId: null,
        createdBy: record.tutorId,
        createdAt: seededAt,
      });
    }
  }

  async create(tutorId: string, input: CreateCourseInput): Promise<CourseRecord> {
    const now = new Date().toISOString();
    const capacity = input.capacity ?? 1;
    const record: CourseRecord = {
      id: `course-${this.seq++}`,
      tutorId,
      subjectId: input.subjectId ?? "",
      category: input.category ?? null,
      customTopic: input.customTopic ?? null,
      classFormat: resolveClassFormat(capacity, input.classFormat),
      lifeZoneId: input.lifeZoneId,
      targetAudience: input.targetAudience ?? null,
      prerequisiteLevel: input.prerequisiteLevel ?? null,
      learningGoal: input.learningGoal,
      unitBreakdown: input.unitBreakdown ?? [],
      totalMinutes: input.totalMinutes ?? null,
      expectedOutcome: input.expectedOutcome ?? null,
      sampleDescription: input.sampleDescription ?? null,
      capacity,
      askingPrice: input.askingPrice,
      feeBps: input.feeBps ?? null,
      policyVersionId: input.policyVersionId ?? null,
      status: "draft",
      curriculumSource: input.curriculumSource ?? "manual",
      createdAt: now,
      updatedAt: now,
    };
    this.courses.set(record.id, record);

    // 최초 커리큘럼 버전(version=1)을 함께 만든다 — 이후 복제(clone)는 이 레코드를
    // 원본으로 참조할 수 있다(data-model.md §6).
    this.curriculumVersions.push({
      id: `curriculum-${this.seq++}`,
      courseId: record.id,
      version: 1,
      contentSnapshot: {
        learningGoal: record.learningGoal,
        unitBreakdown: record.unitBreakdown,
        expectedOutcome: record.expectedOutcome,
      },
      clonedFromCourseId: null,
      createdBy: tutorId,
      createdAt: now,
    });

    return record;
  }

  async findById(id: string): Promise<CourseRecord | undefined> {
    return this.courses.get(id);
  }

  /** 소유자 검사는 호출자(컨트롤러)가 아니라 여기서 강제해 검사 누락을 막는다. */
  async requireOwned(id: string, tutorId: string): Promise<CourseRecord> {
    const record = this.courses.get(id);
    if (!record) throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    if (record.tutorId !== tutorId) {
      throw new DomainError("FORBIDDEN", "본인 소유 수업만 수정할 수 있습니다.");
    }
    return record;
  }

  private resolveEffectiveCategory(course: CourseRecord): string | null {
    if (course.category) return course.category;
    const subject = this.reference?.findSubjectById(course.subjectId);
    if (subject?.category) return subject.category;
    return SEED_CATEGORY_BY_SUBJECT[course.subjectId] ?? null;
  }

  private resolveSubjectName(subjectId: string): string {
    return this.reference?.findSubjectById(subjectId)?.name ?? "";
  }

  private resolveCategoryLabel(category: string | null): string {
    if (!category) return "";
    const fromRef = this.reference?.findCategoryLabel(category);
    if (fromRef) return fromRef;
    return FALLBACK_CATEGORY_LABELS[category as CourseCategory] ?? "";
  }

  private resolveCampusLifeZoneIds(campusId: string): readonly string[] {
    if (this.reference) {
      return this.reference.findLifeZoneIdsByCampusId(campusId);
    }
    return FALLBACK_CAMPUS_LIFE_ZONES[campusId] ?? [];
  }

  private evaluateCourseSearch(
    course: CourseRecord,
    parsedQuery: NormalizedSearchQuery,
  ): CourseSearchEvaluation {
    const effectiveCategory = this.resolveEffectiveCategory(course);
    const fields = buildCourseSearchFields(
      course,
      this.resolveSubjectName(course.subjectId),
      effectiveCategory,
      this.resolveCategoryLabel(effectiveCategory),
    );
    return evaluateCourseSearchMatch(fields, parsedQuery);
  }

  async listPublic(filter: ListPublicCoursesFilter): Promise<PublicCoursePage> {
    validateListPublicFilter(filter);

    const limit = filter.limit && filter.limit > 0 ? Math.min(filter.limit, 50) : 20;
    let items = [...this.courses.values()].filter((c) => c.status === "published");

    if (filter.subjectId) items = items.filter((c) => c.subjectId === filter.subjectId);
    if (filter.lifeZoneId) items = items.filter((c) => c.lifeZoneId === filter.lifeZoneId);

    const trimmedCampusId = filter.campusId?.trim();
    if (trimmedCampusId) {
      const campusLifeZoneIds = this.resolveCampusLifeZoneIds(trimmedCampusId);
      items = items.filter((c) => campusLifeZoneIds.includes(c.lifeZoneId));
    }

    if (filter.category) {
      items = items.filter((c) => this.resolveEffectiveCategory(c) === filter.category);
    }

    if (filter.classFormat) {
      items = items.filter((c) => {
        const effectiveFormat = c.classFormat ?? ((c.capacity ?? 1) > 1 ? "group" : "one_on_one");
        return effectiveFormat === filter.classFormat;
      });
    }

    const parsedQuery = normalizeSearchQuery(filter.q);
    if (parsedQuery.normalized.length > 0) {
      if (parsedQuery.normalized.length < SEARCH_MIN_QUERY_LENGTH) {
        return { items: [], nextCursor: null };
      }

      const scored = items
        .map((course) => ({
          course,
          evaluation: this.evaluateCourseSearch(course, parsedQuery),
        }))
        .filter((entry) => entry.evaluation.matched);

      scored.sort((a, b) => {
        if (b.evaluation.score !== a.evaluation.score) {
          return b.evaluation.score - a.evaluation.score;
        }
        return compareCoursesByCreatedAtDesc(a.course, b.course);
      });

      items = scored.map((entry) => entry.course);
    } else {
      items.sort(compareCoursesByCreatedAtDesc);
    }

    const startIndex = filter.cursor ? items.findIndex((c) => c.id === filter.cursor) + 1 : 0;
    const page = items.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < items.length ? page[page.length - 1]?.id ?? null : null;

    return { items: page, nextCursor };
  }

  async listByTutor(tutorId: string): Promise<CourseRecord[]> {
    return [...this.courses.values()].filter((c) => c.tutorId === tutorId);
  }

  async listAll(status?: CourseStatus): Promise<CourseRecord[]> {
    const all = [...this.courses.values()];
    if (status) {
      return all.filter((c) => c.status === status);
    }
    return all;
  }

  async adminReview(
    id: string,
    decision: "approve" | "reject",
    reason?: string,
  ): Promise<CourseRecord> {
    const record = this.courses.get(id);
    if (!record) {
      throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    }
    if (record.status !== "pending_review") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "심사 대기(pending_review) 상태의 수업만 승인 또는 반려할 수 있습니다.",
      );
    }

    record.status = decision === "approve" ? "published" : "draft";
    record.reviewReason = reason?.trim() || null;
    record.updatedAt = new Date().toISOString();
    return record;
  }

  async update(id: string, tutorId: string, patch: UpdateCourseInput): Promise<CourseRecord> {
    const record = await this.requireOwned(id, tutorId);

    if (patch.status && patch.status !== record.status) {
      const allowed = COURSE_STATUS_TRANSITIONS[record.status];
      if (!allowed.includes(patch.status)) {
        throw new DomainError(
          "CONDITION_NOT_MET",
          `${record.status} 상태에서 ${patch.status}(으)로 전이할 수 없습니다.`);
      }
      record.status = patch.status;
    }

    if (patch.subjectId !== undefined) record.subjectId = patch.subjectId;
    if (patch.category !== undefined) record.category = patch.category;
    if (patch.customTopic !== undefined) record.customTopic = patch.customTopic;
    if (patch.lifeZoneId !== undefined) record.lifeZoneId = patch.lifeZoneId;
    if (patch.targetAudience !== undefined) record.targetAudience = patch.targetAudience;
    if (patch.prerequisiteLevel !== undefined) record.prerequisiteLevel = patch.prerequisiteLevel;
    if (patch.learningGoal !== undefined) record.learningGoal = patch.learningGoal;
    if (patch.unitBreakdown !== undefined) record.unitBreakdown = patch.unitBreakdown;
    if (patch.totalMinutes !== undefined) record.totalMinutes = patch.totalMinutes;
    if (patch.expectedOutcome !== undefined) record.expectedOutcome = patch.expectedOutcome;
    if (patch.sampleDescription !== undefined) record.sampleDescription = patch.sampleDescription;
    if (patch.capacity !== undefined) {
      const nextCapacity = patch.capacity ?? 1;
      record.capacity = nextCapacity;
      record.classFormat = nextCapacity > 1 ? "group" : "one_on_one";
    } else if (patch.classFormat !== undefined) {
      record.classFormat = patch.classFormat;
      if (patch.classFormat === "one_on_one") {
        record.capacity = 1;
      }
    }
    if (patch.askingPrice !== undefined) record.askingPrice = patch.askingPrice;
    if (patch.feeBps !== undefined) record.feeBps = patch.feeBps;
    if (patch.policyVersionId !== undefined) record.policyVersionId = patch.policyVersionId;
    // curriculumSource는 생성 시점 출처 기록이라 update()로 바꾸지 않는다(의도적 누락,
    // 에드혹 추가 — MVP 기록(git 태그 mvp-final)).

    record.updatedAt = new Date().toISOString();
    return record;
  }

  /**
   * 커리큘럼 복제(clone) — 소유자만 자신의 course를 원본으로 복제할 수 있다
   * (data-model.md §6, openapi.yaml `/tutor/courses/{courseId}/versions` 403 사례).
   * 새 버전은 대상 course(courseId)에 추가되며, clonedFromCourseId로 계보를 남긴다.
   */
  async cloneVersion(
    targetCourseId: string,
    tutorId: string,
    clonedFromCourseId: string | null,
  ): Promise<CurriculumVersionRecord> {
    const target = await this.requireOwned(targetCourseId, tutorId);

    let snapshot: Record<string, unknown> = {
      learningGoal: target.learningGoal,
      unitBreakdown: target.unitBreakdown,
      expectedOutcome: target.expectedOutcome,
    };

    if (clonedFromCourseId) {
      // 타인의 course를 원본으로 지정하는 시도는 여기서 차단한다 — FK만으로는
      // 막을 수 없어 서비스 계층 검사가 필요하다는 db/migrations/0002 주석과 일치.
      const source = await this.requireOwned(clonedFromCourseId, tutorId);
      snapshot = {
        learningGoal: source.learningGoal,
        unitBreakdown: source.unitBreakdown,
        expectedOutcome: source.expectedOutcome,
      };
    }

    const existingVersions = this.curriculumVersions.filter((v) => v.courseId === targetCourseId);
    const nextVersion = existingVersions.length > 0 ? Math.max(...existingVersions.map((v) => v.version)) + 1 : 1;

    const record: CurriculumVersionRecord = {
      id: `curriculum-${this.seq++}`,
      courseId: targetCourseId,
      version: nextVersion,
      contentSnapshot: snapshot,
      clonedFromCourseId,
      createdBy: tutorId,
      createdAt: new Date().toISOString(),
    };
    this.curriculumVersions.push(record);
    return record;
  }

  async listVersions(courseId: string): Promise<CurriculumVersionRecord[]> {
    return this.curriculumVersions.filter((v) => v.courseId === courseId);
  }
}
