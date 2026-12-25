# V4 AI 스튜디오 설계 및 운영 문서 (`ai-studio-v4.md`)

> 트랙: **V4 최종 W2-E (`w2-e-port-ai-studio`)**
> 대상 모듈: `apps/api/src/modules/ai-studio/**`, `apps/api/src/modules/curriculum-ai/**`, `templates/textbook/**`

---

## 1. AI 프로바이더 포트 & 모델 라우팅 (`AiProviderPort`)

- 포트 위치: `apps/api/src/common/ports/ai-provider.port.ts` (W1 동결)
- 어댑터 위치: `apps/api/src/modules/ai-studio/providers/**` (모듈 경계 B5 규칙상 외부 HTTP `fetch()`는 이 경로 내부에서만 허용)
- 환경변수 `AI_PROVIDER_MODE` (기본 `"disabled"`):
  - `disabled` (기본): `isLive() === false`, 외부 네트워크 호출 0건, `generate()` 호출 시 예외를 던져 호출부가 규칙 기반 폴백을 수행한다.
  - `stub`: 개발·테스트용 결정론적 JSON 응답(외부 호출 0건, 비용 0원, 가짜 토큰 수 계측).
  - `gemini`: HTTP 어댑터 코드만 구현. `AI_PROVIDER_MODE=gemini`와 `GEMINI_API_KEY`가 **모두** 설정된 경우에만 `isLive() === true`. 하나라도 없으면 `disabled`와 동일하게 동작한다. CI·테스트에서는 절대 실호출하지 않는다.
- W1 모델 라우팅(`AI_MODEL_ROUTING`, 무료 티어 모델 전면 금지):
  - 커리큘럼 초안 (`curriculumDraft`): `gemini-3.1-flash-lite` (`flash-lite`)
  - 교재 생성 (`textbook`): `gemini-3.8-flash` (`flash`)
  - QC 리뷰 (`qcReview`): `gemini-3.1-flash-lite` (`flash-lite`)
  - 기본 타임아웃: `AI_DEFAULT_TIMEOUT_MS` (20,000ms)

---

## 2. 쿼터 · 속도 제한 · 사용량 계측 (D-C4 확정)

- DB 마이그레이션: `db/migrations/0009_v4_ai_studio.sql` (`ai_usage_events` 테이블 멱등 생성 + `course_textbook_exports` V4 상태/QC 컬럼 보강)
- 조회 API: `GET /tutor/ai-usage` → `AiUsageSummary`

| 항목 | 월간 기본 한도 | 절대 상한(하드캡) | 속도 / 동시 제한 | 초과 응답 |
|---|---:|---:|---|---|
| 커리큘럼 초안 (`curriculumDraft`) | 20회 | 30회 (초과 불가) | 시간당 5회 | `429 AI_QUOTA_EXCEEDED` |
| 교재 PDF (`textbook`) | 2권 | 3권 (초과 불가) | 동시 작업 1개 (`409 CONDITION_NOT_MET`) | `429 AI_QUOTA_EXCEEDED` |

- **차감 원칙**: 성공한 LLM 생성(`billable = true && succeeded = true`)만 쿼터를 차감한다. 실패·타임아웃·재시도·QC 탈락·규칙 기반 폴백(`rule-based-template-v2`)은 쿼터를 차감하지 않는다.

---

## 3. AI② 커리큘럼 초안 에이전트 (`POST /tutor/courses/curriculum/draft`)

- Pro 게이트: `SubscriptionService.requireProPlan` 유지 (무료 튜터 `403 FORBIDDEN`, Pro 월 9,900원 가격 유지).
- 4단계 오케스트레이션 (`CurriculumDraftService`):
  1. **인테이크(Intake)**: `topic`·`sourceMaterial`(최대 20,000자) 검증, 학습자 개인정보(연락처·이메일·학번·식별번호) 마스킹, 목차 파싱.
  2. **설계(Design)**: `gemini-3.1-flash-lite`로 학습 목표·기대 결과·2~8단원 뼈대 설계.
  3. **단원 콘텐츠(Unit Content)**: 단원별 핵심 설명·실습 흐름 보강.
  4. **QC 검증(Quality Control)**: 스키마·단원 수(2~8)·빈 단원 없음·허위 과장 문구 차단·`sourceMaterial` 근거 없는 인용에 `"확인 필요"` 표기.
- **응답 및 폴백**:
  - LLM 활성·성공: `generatorVersion = "llm-agent-v3"`, `label = "AI 초안"`, `quota` 반환(1회 차감).
  - 비활성·타임아웃·오류·QC 실패: `generatorVersion = "rule-based-template-v2"`, `label = "기본 초안(무료)"`로 자동 폴백(쿼터 미차감).

---

## 4. 교재 PDF 파이프라인 (`POST/GET /tutor/courses/{id}/textbook-pdf...`)

### 상태 머신

```
queued ──▶ rendering ──▶ qc_passed ──▶ ready      (typst 컴파일 성공 → 다운로드 200 application/pdf)
                    ├──▶ qc_passed                 (typst 미설치 → .typ 소스 보관, failureReason=TYPST_NOT_INSTALLED, 다운로드 409)
                    ├──▶ qc_failed                 (QC 게이트 탈락 → qcReport.errors 기록, 쿼터 미차감)
                    └──▶ failed                    (컴파일 오류 → failureReason=TYPST_COMPILE_ERROR, 쿼터 미차감)
```

- **QC 게이트(`TextbookQcService`)**:
  - 스키마 및 `"AI 초안"` 라벨 필수
  - 단원 수 2~8단원 (`AI_TEXTBOOK_LIMITS`)
  - 금칙(허위·과장 합격/성적 보장 문구) 차단
  - 근거 없는 인용·통계에 `"확인 필요"` 누락 차단
  - 한글 고아 글자(외톨이 음절) 경고 및 단일 페이지 오버플로 차단
- **Typst 템플릿(`templates/textbook/textbook.typ`)**:
  - `Pretendard` 우선(미설치 시 `Noto Sans KR` / `Malgun Gothic`), 한국어 어절 개행, 한 페이지 한 주제(`#pagebreak()`), 색 의미 일관.
  - 로컬 `var/textbook-exports/` 디렉터리만 사용하며 외부 클라우드 저장소를 사용하지 않는다(생성물 커밋 금지).
- **다운로드**: `GET /tutor/courses/{id}/textbook-pdf/{exportId}/download`는 소유 튜터에게 `status === "ready"`일 때만 `200 application/pdf`를 반환하고, 그 외 상태에서는 `409 CONDITION_NOT_MET`를 반환한다.

---

## 5. AI① 수요 인사이트 (`GET /tutor/demand-insights`)

- Pro 튜터 전용 (무료 튜터 `403 FORBIDDEN`), 선택 쿼리 `lifeZoneId?`.
- 모듈 경계(B1) 준수: `MatchingService`·`CourseService`·`ReferenceService`의 export된 서비스만 호출(타 모듈 repository 직접 import 금지).
- 최근 30일 학습 요청(`withdrawn` 제외)·활성 대기(`open`/`notified`)·공개 수업을 W1 `normalizeSearchQuery` 및 `SEARCH_SYNONYMS`로 정규화·클러스터링한다.
- **노출 조건**:
  - 최소 표본: `requestCount >= 3` (표본 3건 미만은 프라이버시 및 통계 신뢰를 위해 미노출)
  - 공급 갭: `openCourseCount <= 1` (공개 수업 0~1개)
  - 원문 학습 요청(`goal`)·학습자 ID 미노출(정규화 라벨·키워드·집계치만 반환)
  - `medianBudget`은 `totalBudgetAmount` 기준으로만 산출(레거시 `budgetRange` 임의 변환 금지).

---

## 6. Active 전환된 OpenAPI Operation (5건)

1. `GET /tutor/demand-insights`
2. `GET /tutor/ai-usage`
3. `POST /tutor/courses/{id}/textbook-pdf`
4. `GET /tutor/courses/{id}/textbook-pdf/{exportId}`
5. `GET /tutor/courses/{id}/textbook-pdf/{exportId}/download`
