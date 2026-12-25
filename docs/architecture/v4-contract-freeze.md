# V4 계약 동결 명세 (`v4-contract-freeze.md`)

> 상태: **W1 계약 동결 (2026-12-26)** · 기준선: `main @ f766f90`
> 목적: W2 병렬 6트랙(`W2-A` ~ `W2-F`)이 공용 파일 충돌과 계약 불일치 없이 동시에 개발할 수 있도록 OpenAPI·오류 코드·공용 포트·검색 계약·모듈 스켈레톤·웹 API 타입을 단일 시점에 동결한다.

---

## 1. OpenAPI 동결 목록 (`packages/contracts/openapi.yaml`, C-01 ~ C-15)

W1 시점 `pnpm contracts:check` 기준: 구현(active) **69개** 유지, 신규 추가된 9개 operation과 기존 M7 1개(`POST /tutor/courses/{id}/textbook-pdf`)는 모두 `x-status: planned`로 동결한다.

| ID | Operation / Schema | 변경 내용 (W1 동결) | W1 상태 | active 전환 담당 | 구현 담당 |
|---|---|---|---|---|---|
| C-01 | `GET /courses` | query 파라미터 `q`(maxLength 100)·`category`(7대 계열)·`classFormat`(`one_on_one`/`group`)·`campusId` 추가 (`subject`·`lifeZoneId`·`cursor` 유지) | active 유지 | — | **W2-C** (PG: W2-D) |
| C-02 | `LearningRequest` 스키마 | `totalBudgetAmount`(`Money`, nullable, 총 지불 희망 금액) 추가, `budgetRange`에 `deprecated: true` 표기 (`required` 불변) | active 유지 | — | **W2-B** (PG: W2-D) |
| C-03 | `GET /seasons/current` | 신규 공개(`security: []`) — `SeasonSummary` | planned | **W2-F** | **W2-F** |
| C-04 | `GET /tutors/{id}/season-badges` | 신규 공개(`security: []`) — `SeasonBadgeList` (지갑 주소·토큰 ID·정책 문서 원문 없음) | planned | **W2-F** | **W2-F** |
| C-05 | `POST /admin/seasons/{seasonId}/snapshot` | 신규 운영자(`ops.badge_admin`) — 선택 body `{ rehearsal?: boolean }` → `SeasonSnapshot` | planned | **W2-F** | **W2-F** |
| C-06 | `GET /admin/seasons/{seasonId}/snapshot` | 신규 운영자(`ops.badge_admin`) — `SeasonSnapshot` (없으면 404) | planned | **W2-F** | **W2-F** |
| C-07 | `POST /admin/seasons/{seasonId}/anchor` | 신규 운영자(`ops.badge_admin`) — `{ txHash, chainId: 84532 }` → `SeasonSnapshot`(status=anchored) | planned | **W2-F** | **W2-F** |
| C-08 | `GET /tutor/demand-insights` | 신규 Pro 튜터(무료 403), query `lifeZoneId?` → `DemandInsightList` | planned | **W2-E** | **W2-E** |
| C-09 | `POST /tutor/courses/curriculum/draft` | 응답에 `quota` 추가, `generatorVersion` 설명(`llm-agent-v3` / `rule-based-template-v2`) 갱신, 429 `AI_QUOTA_EXCEEDED` 추가 | active 유지 | — | **W2-E** |
| C-10 | `POST /tutor/courses/{id}/textbook-pdf` | 기존 planned(M7) 스키마 완성: `{ unitCount?: 2..8, level? }` → 202 `TextbookExport`, 403/404/409/429 | planned | **W2-E** | **W2-E** |
| C-11 | `GET /tutor/courses/{id}/textbook-pdf/{exportId}` | 신규 소유 튜터 — 200 `TextbookExport` | planned | **W2-E** | **W2-E** |
| C-12 | `GET /tutor/courses/{id}/textbook-pdf/{exportId}/download` | 신규 소유 튜터 — 200 `application/pdf`(binary), 409 `CONDITION_NOT_MET` | planned | **W2-E** | **W2-E** |
| C-13 | `GET /tutor/ai-usage` | 신규 튜터 본인 — 200 `AiUsageSummary` | planned | **W2-E** | **W2-E** |
| C-14 | `Error.code` enum + `errors.ts` | `AI_QUOTA_EXCEEDED` 추가 및 `HTTP_STATUS_BY_CODE.AI_QUOTA_EXCEEDED = 429` 동기화 | 완료 | — | **W1** |
| C-15 | `components.schemas` 신규 8종 | `SeasonSummary`, `SeasonBadge`, `SeasonBadgeList`, `SeasonSnapshot`, `DemandInsightCluster`, `DemandInsightList`, `TextbookExport`, `AiUsageSummary` | 완료 | — | **W1** |

### OpenAPI · Generated 파일 운영 규칙
- **W2-E · W2-F**: 자기 담당 operation의 `x-status: planned` 줄만 제거하여 active 전환한다. 스키마 본문 변경이 필요하면 임의 수정하지 말고 W3로 이관 보고한다.
- **W2-A · W2-B · W2-C · W2-D**: `packages/contracts/openapi.yaml`을 수정하지 않는다.
- **`apps/web/src/lib/generated/api-operations.ts`**: W2 트랙은 커밋하지 않고, W3가 최종 1회 `pnpm contracts:generate`로 재생성·커밋한다.

---

## 2. 공용 포트 · 정책 · 검색 계약 목록

모든 공용 포트 파일은 순수 타입·상수·`Symbol` 토큰만 포함하며 `@nestjs/*`, `pg`, `modules/**` 값 import를 금지한다(규칙 B2).

| 파일 경로 | 주요 Export 시그니처 | 소비/구현 트랙 |
|---|---|---|
| `apps/api/src/common/ports/ai-provider.port.ts` | `AiTaskKind`, `AiModelTier`, `AiProviderMode`, `AI_MODEL_ROUTING`(`gemini-3.1-flash-lite` 초안·QC / `gemini-3.8-flash` 교재), `AI_LLM_GENERATOR_VERSION`, `AI_FALLBACK_GENERATOR_VERSION`, `AI_DEFAULT_TIMEOUT_MS`, `AiGenerateRequest`, `AiGenerateResult`, `AiProviderPort`, `AI_PROVIDER` | W2-E |
| `apps/api/src/common/ports/ai-quota.policy.ts` | `AiQuotaRule`, `AI_QUOTA_POLICY`(초안 20/30, 교재 2/3), `AI_RATE_LIMITS`(시간당 5, 동시 1), `AI_TEXTBOOK_LIMITS`(2~8단원, 20,000자), `AiUsageKind` | W2-E |
| `apps/api/src/common/ports/pdf-renderer.port.ts` | `PdfSectionInput`, `PdfRenderRequest`, `PdfQcReport`, `PdfRenderResult`, `PdfRendererPort`, `PDF_RENDERER` | W2-E |
| `apps/api/src/common/ports/merkle-anchor.port.ts` | `AnchorMode`, `BASE_SEPOLIA_CHAIN_ID`(84532), `BASE_MAINNET_CHAIN_ID`(8453 금지), `AnchorPayloadInput`, `AnchorPayload`, `AnchorReceipt`, `MerkleAnchorPort`, `MERKLE_ANCHOR` | W2-F |
| `apps/api/src/common/ports/sbt-issuer.port.ts` | `SbtClaimIntent`, `SbtIssuerPort`, `SBT_ISSUER` | W2-F (Disabled), W4-B (ERC-5192) |
| `apps/api/src/common/ports/season-badge.types.ts` | `SEASON_BADGE_TIER_CODES`, `SeasonBadgeTierCode`, `SEASON_BADGE_TIER_META`(5..1, 백분위 라벨), `SEASON_BADGE_ACTIVATION_MIN_TUTORS`(30), `SEASON_BADGE_DISCLAIMER`, `SEASON_BADGE_INACTIVE_LABEL`, `toOnChainSeasonId()` | W2-F, W4-B |
| `apps/api/src/common/ports/index.ts` | 위 6개 포트·정책·타입 barrel export | 공통 |
| `apps/api/src/common/search/query-normalizer.ts` | `NormalizedSearchQuery`, `SEARCH_WEIGHTS`(title/customTopic 3, subjectName 2, description 1, category 0.5), `SEARCH_SYNONYMS`(14개 초기 동의어), `normalizeSearchQuery()` | W2-C, W2-D, W2-E |
| `apps/api/src/modules/course/courses.repository.port.ts` | `CourseCategory`, `CreateCourseInput`, `UpdateCourseInput`, `ListPublicCoursesFilter`(`q`·`category`·`classFormat`·`campusId` 포함), `PublicCoursePage`, `CoursesRepositoryPort`, `COURSES_REPOSITORY` | W2-C, W2-D |
| `apps/api/src/modules/matching/learning-requests.repository.port.ts` | `LearningRequestStatus`, `AcquisitionChannel`, `MatchingFailureReason`, `LearningRequestRecord`(`totalBudgetAmount` 포함, `budgetRange` `@deprecated`), `CreateLearningRequestInput`, `LearningRequestsRepositoryPort`, `LEARNING_REQUESTS_REPOSITORY` | W2-B, W2-D |

---

## 3. 신규 모듈 스켈레톤 및 웹 API 동결

- `apps/api/src/modules/ai-studio/ai-studio.module.ts`: 빈 `@Module({})` 스켈레톤, `AppModule` 등록 완료 → 이후 **W2-E** 단독 소유.
- `apps/api/src/modules/badge-ledger/badge-ledger.module.ts`: 빈 `@Module({})` 스켈레톤, `AppModule` 등록 완료 → 이후 **W2-F** 단독 소유.
- `apps/api/src/app.module.ts`: W1에서 두 신규 모듈 등록 완료 → W2 6트랙은 수정 금지.
- `apps/web/src/lib/api-client.ts`: `ListCoursesParams`(`q`, `category`, `classFormat`, `campusId`), `LearningRequestRecord`/`CreateLearningRequestInput`(`totalBudgetAmount`, `budgetRange` `@deprecated`), `CurriculumDraftResult`(`quota`) 동결 완료 → W2 트랙은 import 사용만(신규 클라이언트는 `apps/web/src/lib/api/ai-studio.ts` 등 트랙 전용 파일에 작성).

---

## 4. W2 병렬 6트랙 파일 소유권 요약 (교집합 0)

| 트랙 | 핵심 소유 영역 | 읽기 전용 / 주의 |
|---|---|---|
| **W2-A** `w2-a-ui-design-system` | `globals.css`, `layout.tsx`, `page.tsx`, `courses/[id]`, `tutor/courses/page.tsx`, `student/**`, `tutor/{_components,availability,dashboard,profile,reviews,settlements}`, `components/**`, `packages/ui/**` | `courses/page.tsx`, `tutor/courses/new/page.tsx`, `bookings/**`, `chat/**`, `learning-requests/**`, `admin/**` 금지 |
| **W2-B** `w2-b-domain-booking` | `matching/learning-requests.{controller,repository}.ts`, `matching.service.ts`, `web/app/{bookings,chat,learning-requests}/**`, `0008_*.sql` | `matching.module.ts`(W2-D), `learning-requests.repository.port.ts`(W1), `openapi.yaml` 금지 |
| **W2-C** `w2-c-domain-search` | `course/{course.service,courses.controller,courses.repository}.ts`, `reference/**`, `web/app/courses/page.tsx`, `web/lib/search/**` | `course.module.ts`(W2-D), `courses.repository.port.ts`(W1), `common/search/**`(W1) 금지 |
| **W2-D** `w2-d-core-persistence` | `common/persistence/**`(`postgres/**` 제외), 12개 모듈 `*.module.ts`·신규 `pg-*.repository.ts`, `0007_*.sql`, `tests/integration/pg-*.spec.ts`, `README.md`, `auth-foundation.md` | `common/persistence/postgres/**`(W0 동결), `courses.repository.ts`(W2-C), `learning-requests.repository.ts`(W2-B) 금지 |
| **W2-E** `w2-e-port-ai-studio` | `curriculum-ai/**`, `ai-studio/**`, `templates/textbook/**`, `web/app/tutor/courses/new/page.tsx`, `web/lib/api/ai-studio.ts`, `0009_*.sql` | `openapi.yaml`은 담당 op `x-status: planned` 제거만 허용 |
| **W2-F** `w2-f-port-badge-ledger` | `badge-ledger/**`, `contracts/season-anchor/**`, `0010_*.sql`, `docs/{policies/season-badge-policy-v1,operations/season-anchor-runbook,security/onchain-data-classification}.md` | `openapi.yaml`은 담당 op `x-status: planned` 제거만 허용 |
