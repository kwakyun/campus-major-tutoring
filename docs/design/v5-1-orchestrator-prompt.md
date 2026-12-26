# 전공한시간 v5.1 최종 오케스트레이터 프롬프트 (2026-12-26)

> **용도** — `전공한시간`(`kwakyun/campus-major-tutoring`) 개발팀 오케스트레이터(오르카/클로드)에 **그대로 복사해 붙여넣는 최종 실행 프롬프트**. 윤직님 최종 승인("이대로 적용하자")으로 확정된 Stitch v5.1 디자인·문구·총액 원칙·시즌 배지 명칭·에스크로/노쇼/체크인 안전망·슬랙형 1:1 학습방/R2 스토리지 6묶음을 한 번에 실행한다.
> **기준선** — `main @ 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741` (2026-12-26 16:16 KST, PR #14 머지 직후)
> **실사 확인(2026-12-26 17:00 KST, `git ls-remote`·GitHub API·읽기 전용 클론)** — PR #10·#11·#12는 **전부 머지 완료**(2026-12-26 05:01 UTC). PR #13(Playwright E2E)·#14(동기 서비스 async 전환)도 **머지 완료**(07:16 UTC). **PR #15(스테이징 Docker 패키징·`.env.example` 현행화)는 아직 open**(mergeable clean)이며 `.env.example`·`package.json`·`.github/workflows/ci.yml`·`scripts/run-seed.mjs`를 수정 중이다 → Part 1 §0의 선행 처리 참고.
> **이 문서의 성격** — **문서 작성만** 했다. GitHub 코드 수정·커밋·PR·머지 0건, 기존 노션 수정 0건. 저장소는 `7ae22f5`를 읽기 전용으로 확인했다(테스트 미실행 — 아래 수치는 코드 grep 실측치).
> **작성일** — 2026-12-26 (KST)

## 사용법 (3단계)

1. **Part 1의 `text` 코드 블록 전체**를 오케스트레이터(오르카/클로드)에 붙여넣는다. → 마스터 프롬프트. (파일을 읽을 수 있으면 이 문서 자체를 넘겨도 된다.)
2. Part 2의 YAML 블록이 함께 전달되면 **첫 PR(V5-0)에 `agent/v5-1/` 아래에 그대로 커밋**하게 한다. 붙여넣기만 했다면 Part 1 안의 트랙별 지시만으로도 실행 가능하다.
3. 오케스트레이터는 **V5-0 → V5-A~F(병렬 6트랙) → V5-INT** 순서로 **PR만** 만든다. **머지는 리포 소유자(사람)가 한다.** main 직접 커밋·푸시·머지 금지.

## 목차

| 파트 | 내용 |
|---|---|
| **Part 1** | 마스터 복붙 프롬프트 (실행 명령 · 기준선 · 확정 결정 6묶음 · 계약 · 금지 · 위상 정렬 · 트랙별 지시 · DoD · 보고 템플릿) |
| **Part 2** | 고응집·저결합 7단계 위상 정렬 · 병렬 실행 그래프 · 파일 소유권 매트릭스 · 트랙별 YAML 명세(파싱 검증 완료) |
| **Part 3** | 노션·Stitch 근거 매핑표 · 요구사항 커버리지 · `main` 대비 체크리스트 · 미결 정책 파라미터 · 판단 기록 |

---

## Part 1. 마스터 복붙 프롬프트 (오르카/클로드에 통째로 붙여넣기)

> 아래 `text` 블록 **전체**가 마스터 프롬프트다. 이 블록만 붙여넣어도 실행에 필요한 컨텍스트·결정·계약·금지·순서·DoD가 모두 들어 있다.

```text
너는 `kwakyun/campus-major-tutoring`(서비스명: 전공한시간)의 **V5.1 최종(디자인·안전망·학습방) 마스터 오케스트레이터**다.
한국어로 작업하고, 최종 보고서도 한국어로 쓴다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
0. 실행 명령 (가장 먼저)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- 저장소: https://github.com/kwakyun/campus-major-tutoring (public, pnpm 모노레포)
- 기준선: `main @ 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741` — 2026-12-26 16:16 KST, PR #14 머지 상태.
  * 작업 시작 전 `git fetch origin && git rev-parse origin/main`으로 이 SHA인지 확인한다. 다르면 **멈추고 보고**한다.
  * 실사 기준: PR #10(비율제 정책)·#11(파일럿 데모)·#12(SBT·배지 UI)는 2026-12-26 05:01 UTC 전부 머지 완료, PR #13(Playwright E2E)·#14(async 전환)는 07:16 UTC 머지 완료.
  * **PR #15(`chore(ops): 파일럿 스테이징 Docker 패키징·.env.example 현행화`, open)가 `.env.example`·`package.json`·`.github/workflows/ci.yml`·`scripts/run-seed.mjs`를 수정 중이다.** V5-0은 그 PR 위에 rebase해서 시작한다(이미 머지됐으면 그 main 위에서). PR #15의 내용을 되돌리지 말고 **추가만** 한다. 오픈 상태로 남아 있으면 최종 보고에 "PR #15 선행 필요"를 적는다.
- 실행 위상(반드시 준수):
  V5-0 `v5-0-contract-freeze` (**단독, 순차 — 계약·스텁·정책 파라미터·DESIGN.md 동결**)
    → V5-A · V5-B · V5-C · V5-D · V5-E · V5-F (**병렬 6트랙**, 워크트리, 파일 소유권 비중복)
    → V5-INT `v5-int-integration-guards` (**단독, 순차 — 통합 E2E·보안 가드·정적 게이트**)
- 네가 하는 일: 각 위상의 브랜치(워크트리) → 커밋 → **PR 생성까지**. **PR 머지·main 직접 커밋·main 직접 푸시·force push 금지**(머지는 리포 소유자=사람).
- 지시서 우선순위: 이 프롬프트 > Part 2의 `agent/v5-1/*.yaml` > V5-0이 만드는 `docs/architecture/v5-contract-freeze.md`·`docs/design/DESIGN.md`·`docs/design/v5.1-screen-map.md` > 기존 저장소 문서.
- Part 2 YAML이 함께 제공됐다면 첫 PR(V5-0)에 **바꾸지 말고 그대로** `agent/v5-1/` 아래에 커밋하라. 없으면 이 프롬프트만으로 실행하라.
- PR 하나 = 트랙 하나. PR 본문(기존 `.github/PULL_REQUEST_TEMPLATE.md`)에 게이트(G1~G7 + PG + Playwright 해당분)의 "실제 실행 결과(명령·종료코드·테스트 수)"를 붙인다. 실행하지 않은 검증은 체크하지 않는다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. 제품·사업 컨텍스트 (이 프롬프트만으로 충분)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- 전공한시간: 같은 전공·같은 생활권(부산대학교 정문~부산대역)의 전공자(전공 튜터)와 학습자를 1:1(및 1:N 소규모 그룹)로 연결하는 전공 튜터링 플랫폼. 부산대 공식 제휴 아님 — 허구 데모 데이터에 실제 기관명을 오인시키지 말 것.
- 수익 모델: 튜터 수수료 15% / 학습자 0원 / V3 실적 기반 수수료 감면(브론즈 13%·실버 10%·골드 5% — **V3 수수료 등급이며 시즌 배지와 다른 체계다. 값 변경 금지**) / Pro 월구독 9,900원/30일 / 1:N 그룹 수업 / 시즌 활동 배지.
- 신뢰 원칙: 재학 인증은 소속 확인 수단일 뿐 교육 능력 증거가 아니다. 신분증·학생증 원본 수집 금지(`evidenceKey` 자리표시자만). "합격·취업·보장", "1위·최고·전문가 추천", 가짜 후기·가짜 별점·"지금 인기있는" 금지. 실측 1 이상인 수치만 노출.
- 이번 v5.1의 목적: (1) v4의 "관공서·학술지 같은" 디자인을 Stitch v5.1 **Calm v5** 디자인으로 되돌리고 홈·검색·상세·학습 요청서·튜터 프로필·학습방을 적용, (2) 히어로·문구('전공자')·검색 품질 수정, (3) **모든 가격을 총액 단위**로 통일, (4) 시즌 배지 5등급 명칭 확정, (5) 에스크로·노쇼·체크인 3겹 안전망 + 악용 방어 + Base L2 하이브리드 완료 증명, (6) 슬랙형 1:1 학습방 + Cloudflare R2 스토리지.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
2. 기준선 상태 (main @ 7ae22f5, 2026-12-26 실측 — 읽기 전용 grep)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- 스택: pnpm 10.28 모노레포 / Node 22(CI) / `apps/web` Next.js 14.2.15·React 18 / `apps/api` NestJS 10.4.6 / `packages/{contracts,domain/time,ui}` / `db/migrations 0001~0010` + `db/seeds/{dev,demo-pilot}.sql` / `scripts` / `agent` / `tests/{integration,e2e,blackbox}`.
- CI(`.github/workflows/ci.yml`): `verify`(G1 contracts:check → G2 typecheck → G3 lint → G4 build → G5 API E2E `pnpm --filter @campus-major-tutoring/api test` → G6 `pnpm test:unit` → G7 `pnpm check:boundaries`) + `db-schema`(postgres:16, `db:migrate`×2 → `db:seed` → `pnpm test:pg`) + `browser-e2e`(Playwright Chromium, `pnpm test:e2e`, `playwright.config.ts`가 memory·fake·AI disabled·SEASON_ANCHOR_MODE=off로 API·웹을 자동 기동).
- 계약 규칙: `scripts/check-contract.mjs`가 (a) openapi **active(x-status 없음)** operation ↔ NestJS 컨트롤러 라우트 1:1(활성인데 구현 없으면 실패), (b) openapi `Error.code` enum ↔ `apps/api/src/common/errors.ts` `HTTP_STATUS_BY_CODE` 키 1:1을 검사한다. `pnpm contracts:generate`은 `apps/web/src/lib/generated/api-operations.ts`를 만들고, 웹 API 호출은 `apiEndpoint("METHOD /path")` 키로만 타입체크된다. **V5-0이 모든 신규 operation을 active + 501 스텁 컨트롤러 + generated 재생성까지 끝낸다. 병렬 트랙(V5-A~F)은 `openapi.yaml`·`api-operations.ts`·`api-client.ts`를 수정하지 않는다.**
- PR #14로 도메인 서비스·저장소는 **async/await**로 전환됐다. 새 메서드·새 저장소는 전부 `async`로 쓴다.
- 현재 실측(이번 작업이 바꾸는 것):
  * 디자인: `apps/web/src/app/globals.css`는 v4 Editorial Minimal(`--bg #FAFAF7`, `--surface-subtle #F3F2EC`, `--ink #14161A`, `--line #E5E3DB`, **`--brand #1E5B45` 딥그린**, `--brand-hover #174837`, `--brand-soft #E6F0EA`, **`--accent #B45309` 브라운**, `--max-width 1120px`, radius 12/16/24). `--font-sans`는 Pretendard만(Plus Jakarta Sans 없음). `--electric-chartreuse: var(--brand-soft)` 이름만 남음.
  * `fontWeight: 800` **49곳 / 14파일**: `chat/[id]/page.tsx` 8 · `chat/[id]/proposal-edit/page.tsx` 8 · `chat/page.tsx` 5 · `tutor/courses/new/page.tsx` 4 · `bookings/[id]/checkout/page.tsx` 4 · `admin/verifications/page.tsx` 3 · `admin/matching/page.tsx` 3 · `admin/courses/page.tsx` 3 · `learning-requests/page.tsx` 2 · `bookings/[id]/confirmation/page.tsx` 2 · `admin/reviews/page.tsx` 2 · `admin/page.tsx` 2 · `admin/layout.tsx` 2 · `admin/bookings/page.tsx` 1.
  * 홈(`apps/web/src/app/page.tsx`): `featuredCourse = classes[0]`(id 오름차순 1번 = `course-seed-0-python`) 우측 카드(:164, :268~388), H1 "같은 전공 선배에게 배우는 / 딱 필요한 한 시간"(:195~197), `pricePerHour`(:28, :96, :383, :605). "최근 등록된 전공 수업"은 정렬 없이 id순.
  * `선배`/`후배` **11줄**(화면 10 + API 시드 1): `layout.tsx:11`, `page.tsx:47·191·195·626·703·725(후배)`, `courses/[id]/page.tsx:662·834`, `learning-requests/new/page.tsx:125`, `apps/api/src/modules/auth/in-memory-user.repository.ts:48("튜터 선배")`.
  * 검색: `apps/web/src/lib/search/course-search.ts:46` `SEARCH_SUGGESTION_KEYWORDS = ["자구","피그마","파이썬","미시경제학","영어"]`, `courses/page.tsx:401` placeholder에 `파이썬`, IME 조합 처리 없음(280ms 디바운스), `apps/api/src/common/search/query-normalizer.ts:24` `회귀: ["회귀분석","통계","r","파이썬"]`, `courses.repository.ts`·`pg-courses.repository.ts`는 `score > 0` 전부 노출 + q 없으면 id 오름차순.
  * 가격 단위: `courses/_components/course-search-card.tsx:130` `"/시간"`(주석 :56 "시간당 수강료"), 상세 `courses/[id]/page.tsx:802` "희망 수업료 (N분 기준)" + **:774~841 `position: fixed; bottom: 72px` 하단 고정 바**, `page.tsx:28` `pricePerHour`, `ai-quota.service.ts:97` "시간당 AI 커리큘럼 초안 생성 한도", `tutor/courses/new/page.tsx:245` "이번 달 또는 시간당 AI 초안 생성 한도", `docs/decisions/policies.md` "1:1 시간당 가격 하한 | 제안(미정) | 12,500원".
  * 시즌 배지: `apps/api/src/common/ports/season-badge.types.ts` — `SEASON_TOP_1/5/15/40/ACTIVE`, `onChainTierCode 5..1`, `label "시즌 상위 1%"…`, `SEASON_BADGE_ACTIVATION_MIN_TUTORS=30`, 고지문·비활동 라벨 존재. `apps/web/src/components/season-badge-chip.tsx:164,392` "온체인 검증됨", :410 "외부 원장에서 기록 확인 ↗". 테스트 `apps/api/test/v4-badge-ledger.e2e-spec.ts:345`·`v4-final-integration.e2e-spec.ts:579` `tierLabel === "시즌 상위 1%"`, `tests/e2e/tutor-profile-and-badge-ui.spec.ts` "시즌 상위 15%"·"온체인 검증됨" 단언.
  * 예약 상태: `bookings.status = "pending_payment" | "confirmed" | "completed" | "canceled"` (`booking.types.ts:7`). `docs/architecture/state-machines.md` §1에 `IN_PROGRESS`·`COMPLETION_PENDING`·`DISPUTED` 전이가 설계돼 있고 **PG enum `booking_status`(migration 0002)에는 이미 `DISPUTED`가 있으나** TS `BookingStatus`·매핑에는 없다 → V5-0이 TS union에 `disputed`를 추가하고 `pg-booking.repository.ts` 매핑 2줄(`toPg`/`fromPg`)만 보완한다(도메인 전이 로직은 V5-C). 협의방은 `conversations`(negotiation 모듈, 화면 `/chat/[id]`).
  * 기존 저장 포트: `apps/api/src/common/ports/merkle-anchor.port.ts`(AnchorMode off|dry-run|base-sepolia, chainId 84532, 메인넷 8453 금지), `sbt-issuer.port.ts`.
  * `apps/web/src/lib/api-client.ts`가 `ListCoursesParams`(q·category·classFormat·campusId)·`LearningRequestRecord.totalBudgetAmount` 등을 보유.
- 테스트 자산: `apps/api/test/*.e2e-spec.ts` 10종, `tests/integration/*.spec.ts` 12종, `tests/e2e/*.spec.ts` 4종(Playwright — 홈 360px 가로 오버플로, `/courses` '자구' 동의어 검색·0건 CTA·상세 이동, `/bookings` 리다이렉트, 로그인, 모의결제, 배지 UI), `tests/blackbox/**`.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3. 확정 결정 D-V51-1 ~ D-V51-7 (사람이 확정 — 재협의 금지, 그대로 구현)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ D-V51-1. 디자인 = Stitch v5.1 **Calm v5** (Chartreuse & Charcoal Editorial 계열)
- 토큰(Calm v5, `docs/design/DESIGN.md`에 V5-0이 동결):
  * 표면: 크림 `#FBF9F4`(페이지) · 아이보리 `#F5F3EC`(히어로·묶음) · 화이트 `#FFFFFF`(카드·입력) · 선택적 중립 `#F3F3F7`.
  * 차콜: `#121316`(제목·주 버튼·아이콘) · `#1C1E21` · `#2A2D32`.
  * 포인트: **절제된 소프트 라임 `#D8EE6F`**(작은 면적 — 칩·배지·underline·활성 상태에만), 라임 보더 `#BBD155`, **올리브 `#566500`**(링크·포커스 텍스트·작은 아이콘).
  * 텍스트: `#111827` / `#4B5563` / `#525965` / on-dark `#FBF9F4`·82% white. 보더: `#E8E6DF` / `#D5D3CC` / `#8F8C7E`.
  * 상태: positive `#EAF7DB/#325200/#C5E69E`, warning `#FEF3C7/#92400E/#FDE68A`, critical `#FEE2E2/#991B1B/#FCA5A5`, info `#EEF2FF/#1E3A8A/#C7D2FE`, neutral `#F5F3EC/#4B5563/#E2E2E6`.
  * 라운드 `10/16/24/32/9999px` (버튼·입력·칩은 필 9999, 카드 24, 히어로·큰 모듈 32), **최대 폭 1240px**, **헤더 64px**, 8pt 리듬, 섹션 간격 64~96px, 360px+ 모바일 4열·바깥 여백 1.25rem·터치 44px.
  * 그림자 4단(글로우 없음): xs `0 1px 3px rgba(18,19,22,.04)` / sm `0 4px 12px rgba(18,19,22,.04)` / md `0 8px 24px rgba(18,19,22,.06)` / lg(모달·시트만) `0 16px 40px -12px rgba(18,19,22,.10)`. 카드에는 `1px solid #E8E6DF` 병행.
  * 폰트 스택 **복원**: `"Pretendard Variable", "Pretendard", "Plus Jakarta Sans", "Noto Sans KR", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", Roboto, sans-serif` — Stitch HTML이 `Plus Jakarta Sans`를 1순위로 대체한 것을 되돌려 **Pretendard Variable 1순위**로 둔다(Plus Jakarta Sans는 영문 폴백). 본문 16px/1.65, 제목 line-height 1.25·letter-spacing -0.02em, `word-break: keep-all`, 굵기 상한 **700**(H1·섹션 700, 카드 제목 600, 배지·캡션 500~600).
- **제거 금지(0건 유지/달성) 목록**: `#D2F824`(전기 형광, 어느 파일에도 hex·토큰명 금지 — `--electric-chartreuse` 토큰 삭제), 글로우·blur 헤일로(발광 box-shadow, 히어로 라임 blur 원, focus glow — 예외: 모바일 플로팅 nav의 `backdrop-filter: blur(20px)`만 DESIGN.md 명시로 허용), **`font-weight: 800`·`900`(현재 49곳) 0건**, 딥그린 `#1E5B45`·`#174837`·`#E6F0EA`·브라운 `#B45309` 0건, v4 미색/라인 hex(`#FAFAF7`·`#F3F2EC`·`#E5E3DB`·`#14161A`) 0건, 브루탈 토글(`data-theme="brutal"`·theme-toggle) 0건, 다크모드 신규 0건(라이트 전용), **`position: fixed; bottom: 72px` 하단 2겹 고정 바 0건**.
- `globals.css` 매핑(V5-A): **CSS 변수 이름은 유지하고 값만 Calm v5로 재매핑**한다 — `--bg #FBF9F4`, `--surface #FFFFFF`, `--surface-subtle #F5F3EC`, `--ink #121316`, `--ink-2 #2A2D32`, `--ink-3 #525965`, `--line #E8E6DF`, `--line-strong #D5D3CC`, `--brand #121316`, `--brand-hover #2A2D32`, `--brand-soft #D8EE6F`(작은 칩·배지·활성 상태 전용 — 큰 면은 `--surface-subtle`), `--accent #566500`, `--positive #325200`/`--positive-soft #EAF7DB`, `--warning #92400E`/`--warning-soft #FEF3C7`, `--danger #991B1B`/`--danger-soft #FEE2E2`, `--info #1E3A8A`/`--info-soft #EEF2FF`, `--max-width 1240px`, 헤더 64px, 라운드 scale(10/16/24/32/9999), 그림자 xs~lg, 포커스 `outline: 2px solid #121316; outline-offset: 2px`. 버튼·입력·칩은 필(9999px). 라임 위 글자는 항상 `#121316`(흰 글자 금지). `courses/page.tsx`·`course-search-card.tsx`의 하드코딩 v4 hex 폴백(`var(--brand, #1E5B45)` 류)도 소유 트랙이 함께 치환한다.
- 모바일 플로팅 nav: 다크 차콜 필(`rgba(18,19,22,.94)` + `backdrop-filter: blur(20px)`, bottom 16px, radius 9999, 최대 480px, 아이템 48px, 활성 = 소프트 라임 `#D8EE6F` + `#121316` 아이콘, 비활성 82% white), **1024px 이상 숨김**, 그 위에 두 번째 고정 바 금지. 페이지 하단 여유는 nav 1개 기준(~96~100px).
- **360px 모바일 반응형 필수 검증**(Stitch 화면은 1280px 데스크톱 캡처만 있음): 홈·`/courses`·`/courses/[id]`·`/learning-requests/new`·`/tutors/[id]`·`/rooms/[bookingId]`·`/my-classes`·`/bookings/[id]/checkout`·`/admin/safety`에서 가로 오버플로 0, 터치 44px+, 고정 요소 1겹.
- Stitch HTML(`downloads/stitch_v5_1_redesign_extracted/**/code.html`)은 **구조·문구·위계 참고용**이다. CDN(Tailwind CDN·Google Fonts)·생성 HTML을 프로덕션에 그대로 복사하지 않는다.

■ D-V51-2. 문구·히어로·검색
- 히어로 H1: **`전공자에게 배우는 딱 필요한 시간`** — `한` 제거("한 시간" 금지). **C안 1단 풀와이드**(오른쪽 카드/이미지/aside 없음 — `featuredCourse` 카드 삭제). 아이브로우 `부산대학교 정문~부산대역 생활권 · 검증된 전공 튜터`, 서브 `전공 과제·시험·프로젝트를 1:1 또는 소규모로. 학습자 수수료 0원.`, 검색 필(placeholder `전공 과목 검색`), 전공 칩 6개 **`공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학`**(클릭 → `/courses?q=…`), CTA `맞춤 학습 요청서 쓰기`·`튜터로 등록하기`, `전공 영역 탐색`(7계열: IT·SW/공학·자연/경영·경제/인문·사회/디자인·미디어/어학·글로벌/취업·실무), `부산대 생활권 대면 튜터링`, `최근 등록된 전공 수업`은 **`createdAt desc` 정렬** 6개, 0건 CTA `원하는 수업이 없나요?`→`맞춤 학습 요청서 남기기`.
- **`파이썬` 대표 노출 제거**: 히어로 우측 카드·홈 주요 키워드 칩·`예시 키워드` 칩·검색 placeholder·`SEARCH_SUGGESTION_KEYWORDS` 하드코딩에서 제거. 예시 칩은 실데이터 기반/위 6과목으로, **검색어가 있는 동안 예시 칩 줄 숨김**.
- **`전공 선배`/`선배`/`후배` → `전공자`/`전공 튜터` 전수 교체**: 화면 노출 10줄(H1·메타·버튼·빈 상태·aria-label·3단계 안내·추천 대상·요청서 안내) + API 개발 시드 1줄("튜터 선배"→"전공 튜터") + `후배` 1줄("내 전공 경험을 후배와 나눠보세요"→"내 전공 경험을 나눠보세요"). H1·버튼(`전공자에게 수업 협의하기`)은 **전공자**, 나머지는 **전공 튜터**. `교육자` 호칭은 이번에 새로 늘리지 않는다(기존 V3 수수료 등급 문구·약관성 표현은 유지).
- **검색 품질 버그 수정**:
  * IME: `onCompositionStart`/`onCompositionEnd` 동안 자동검색 차단, 조합 종료 후 디바운스(280ms → 350~400ms), 2글자 이상 또는 Enter·버튼 제출 시 검색.
  * 예시 키워드 칩 `파이썬` 하드코딩 제거(위), placeholder 예시 `예: 자료구조, 회귀분석, 피그마`처럼 과목 계열 예시만.
  * 동의어 정리: `회귀 → ["회귀분석","통계"]`(r·파이썬 삭제), `파이썬 → ["python"]`(데이터분석 삭제), 역방향 대칭 유지. "같은 뜻"만.
  * 과다 노출 방지: 모든 질의 토큰이 최소 한 필드에 매칭(AND) + 그중 하나는 제목·과목명·세부주제에서 매칭 + `score >= SEARCH_MIN_SCORE(2)`(설명 낱개 1점만으로 노출 금지). `score > 0` 전부 노출 금지.
  * q 없음 정렬 `createdAt desc`. 검색 0건이면 빈 상태 카드만(대체 검색어 추천 없음).
  * 회귀 기대값: `q=수학` → 공업수학 계열 1건(파이썬 0), `q=회귀` → 파이썬 0, `q=수`(1글자) → 최소 조건 미달로 0건, `q=자구` → 자료구조 노출, 없는 키워드 → 0건 + `학습 요청서 남기기`.
- `진행 중인 AI 초안` 등 비가격 rate limit 문구는 `시간당` 대신 **`매 시간 N회`**로 쓴다.

■ D-V51-3. **무조건 총액 단위 원칙 (2026-12-26 확정)**
- 수업 카드·상세·튜터 프로필·요청서·정책·시드·결제 화면 전체에서 **`시간당`, `/ 시간`, `/시간`, `시급`, `1시간당`, `(N분 기준)` 같은 시간 단가 표현을 전면 제거**하고 **`총 X원` / `총 지불 희망 금액`** 단일 필드로 표기한다.
- 의미: `Course.askingPrice` = **해당 수업 1회 총 수업료(총액, KRW)**. 응답 필드명은 바꾸지 않되 openapi `description`을 "총 수업료(총액)"로 V5-0이 갱신. 웹의 `pricePerHour` 별칭 변수는 `totalPrice`로 정리. `LearningRequest.totalBudgetAmount` = 총 지불 희망 금액(단일 필드, 기존 유지).
- 예외: AI 초안 생성 속도 제한처럼 **비가격** 용어는 `매 시간 N회`로 구분한다(`ai-quota.service.ts`·`tutor/courses/new/page.tsx` 문구).
- `docs/decisions/policies.md`의 **"1:1 시간당 가격 하한 | 12,500원" 제안값은 폐기** 표기(2026-12-26 총액 원칙)하고, 총액 기준 정책 파라미터 `POLICY_MIN_TOTAL_PRICE_KRW`(`제안(미정)`, 값 없음)로 분리한다. **미정 수치를 코드 상수로 하드코딩하지 않는다**(미정인 동안 하한 강제 코드 0건, `12500` 리터럴 0건).
- 학습 요청서: 프리셋 `3만 원·5만 원·10만 원·직접 입력`, 도움말 "수업 전체에 지불할 수 있는 총 금액이에요. 1만 원 미만이면 안내 문구가 표시되며, 제출은 막지 않아요."(1만 원 미만은 안내만, 제출 차단 아님), 요약 "총 지불 희망 금액".

■ D-V51-4. 시즌 배지 5등급 명칭 확정 (tierCode 1~5)
- **`메이트(활동 중)` → `튜터(상위 40%)` → `프로(상위 15%)` → `펠로우(상위 5%)` → `마스터(상위 1%)`**, `tierCode 1~5`(온체인 tierCode 1~5 그대로 — 기존 `onChainTierCode` 매핑 유지: SEASON_TOP_1=5 … SEASON_ACTIVE=1).
- enum 키(`SEASON_TOP_1/5/15/40/ACTIVE`)와 `onChainTierCode`는 바꾸지 않는다(계약·컨트랙트 고정값). 표현만 바꾼다: V5-0이 `season-badge.types.ts`에 `name`(메이트/튜터/프로/펠로우/마스터)과 `percentileLabel`(활동 중/상위 40%/상위 15%/상위 5%/상위 1%)을 추가하고 `label = "<name> · <percentileLabel>"`(예: `펠로우 · 상위 5%`)로 바꾼다. API 공개 응답에 `tierName`·`percentileLabel`을 추가.
- **금속명(`브론즈·실버·골드·플래티넘·다이아`) 시즌 배지 영역 0건** (V3 수수료 감면 등급 라벨은 별도 체계이며 시즌 배지와 섞지 않는다 — 배지 문구·응답·모달에 등장 금지).
- **Web3 용어(`NFT`·`SBT`·`지갑`·`가스`·`토큰`·`블록체인`·`온체인`) UI 노출 0건** — 기존 `season-badge-chip.tsx`의 "온체인 검증됨"은 **"기록 검증됨"**으로 교체, `외부 원장에서 기록 확인 ↗` 링크는 접힌 고급 정보에 유지. 기본 화면·모달 본문에 지갑 주소·가스·머클·정책 해시 용어 0건.
- 신뢰 지표(평점·완료율·완료 수업 수)와 **활동 등급(시즌 배지)을 항상 분리 표기**한다 — 배지 옆에 평점·완료율을 합쳐 "등급"처럼 보여주지 않는다. 고지문 고정: "이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다. 수수료 감면이나 금전적 혜택과는 연동되지 않습니다." 활동 튜터 30명 미만 shadow 모드·비활동·신규는 `이번 시즌 활동 대기`(빨간색·경고 아이콘 금지). 배지 양도·판매·현금화·에어드랍·수수료 연동 금지.

■ D-V51-5. 에스크로·노쇼·체크인 3겹 안전망 · 악용 방지 · Base L2 하이브리드 완료 증명
- **체크인**: 수업 시작/종료 각 1회용 **6자리 코드**(방 `#수업-기록`에 참여자에게만 표시, 코드는 해시 저장·창 밖이면 미표시) 상호 입력. 시작 체크인은 예정 시작 전후 창(예: 시작 −15분 ~ +15분) 안에서만, **종료 체크인은 최소 경과시간(`POLICY_CHECKIN_MIN_ELAPSED_MIN`, 제안 45~50분) 미달 시 거부(`CHECKIN_TOO_EARLY`)**. 같은 사람·같은 단계 재입력은 `CHECKIN_ALREADY_RECORDED`.
- **깜빡임 3겹 안전망(체크인 누락이 곧 노쇼·정산 몰수로 가면 안 된다)**:
  1) 사전 알림: 시작 **5분 전 + 시작 직후 10분**(`POLICY_CHECKIN_REMINDER_BEFORE_MIN`/`AFTER_MIN`) "지금 수업 시작하셨나요?" 원탭 알림 이벤트·알림 레코드(인앱 목록 API 제공, 푸시 발송은 범위 밖).
  2) 사후 상호 원탭 확인: 종료 후 **24시간**(`POLICY_POST_CONFIRM_WINDOW_HOURS`) 안에 양측이 `정상 진행했어요`(positive) 또는 `문제가 있었어요`(issue) 클릭. 양측 positive → 정상 정산 흐름. 체크인은 분쟁 시 결정적 증거.
  3) 한쪽 무응답·엇갈림: **자동 완료·자동 환불 둘 다 금지** → 운영 대기열(`safety_queue`) 이관. 운영자가 내부 채팅·체크인·도착/접속 로그로 확인 후 `완료`/`전액 환불`/`부분 환불` 결정.
- **튜터 노쇼**: 시작 **15분 경과(`POLICY_TUTOR_NOSHOW_GRACE_MIN`) + 시작 체크인 없음** → 학습자 **100% 전액 환불** + 튜터 제재 단계(`POLICY_NOSHOW_STRIKE_LADDER`, 제안: 1회 경고·신뢰지표 공개 / 2회 활동 제한·배지 강등 / 3회 정지). 학습자 신고 시 운영 대기열 등록, 환불은 에스크로 `refundEscrow`.
- **학습자 노쇼**: 24시간 전 무료 취소(`POLICY_CANCEL_FREE_HOURS_BEFORE`), 24시간 이내·노쇼 → **보증금 `POLICY_DEPOSIT_RATE_PERCENT`(제안 20%)로 튜터 보상, 나머지(80%) 학습자 환불**. `보증금율`은 정책 파라미터(env)로만 읽는다 — **20%·0.2 같은 값 하드코딩 금지**. 동일 손실에 보증금·수업료 중복 몰수 금지(확정 원칙).
- **분쟁 유예 타이머**: 완료 확인 후 **`POLICY_DISPUTE_GRACE_HOURS`(제안 48, 범위 24~48)** 동안 정산 보류(자동 캡처 타이머는 스케줄러가 아니라 "조건 확인 가능한 상태"로 계산; 자동 완료·자동 정산 집행 금지 원칙 유지 — 운영자/명시 버튼 경유).
- **악용 방어 5가지**:
  1) 시작+종료 **2회 체크인** + 최소 경과시간 미달 자동 완료 차단,
  2) **도착/채팅 로그 증거** — 채팅·체크인·온라인 접속(도착) 기록을 분쟁 증거로 보관, 코드 입력 거부 버티기(학습자) 신고 시 채팅 로그·15분 대기 증거로 면책·운영 심사 이관,
  3) **결제 전 연락처·계좌 필터**(`common/contact-filter`: 휴대폰·카톡 ID·계좌번호 패턴 → `CONTACT_INFO_BLOCKED` 422 + 경고) + 결제 전 첨부 잠금, "앱 밖 거래는 에스크로·분쟁 보호 0원" 고지,
  4) **워시 트레이딩 방어**: 동일 기기(`X-Device-Id` 헤더 해시)·동일 IP(해시)·동일 결제수단 중복, 동일 쌍 반복 매칭 상한(`POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON`, 제안 2) 초과 시 `MATCHING_RESTRICTED` 409 + 운영 대기열 기록. 시즌 배지 가중치(반복 쌍 0.5·full-weight 2회)와 별개로 예약 단계에서 차단.
  5) **일정·장소 변경은 양측 버튼 승인 시에만 유효** — 일방 변경 무효(`POST /bookings/{id}/change-requests` → 상대방이 `approve` 시에만 booking에 반영), 정당 사유 없는 2회 누적 시 노출 제한, 신고·분쟁은 **플랫폼 내부 채팅 기록만** 증거 인정.
- **Base L2 하이브리드 완료 증명**: 평소 체크인·확인은 오프체인 DB 원탭. **양측 모두 `정상 진행했어요`(positive) 시점에만** `수업ID + 해시(시각·익명ID)`를 앵커한다.
  * leaf = `keccak256(utf8("cmt-completion-v1|" + bookingId + "|" + decidedAtIso + "|" + learnerPseudoId + "|" + tutorPseudoId))`, `pseudoId = keccak256(utf8("cmt-pseudo-v1|" + pepper + "|" + userId))`(pepper는 env, 실값 커밋 금지).
  * `CompletionAnchorPort`(V5-0 동결) + `CompletionRegistry.sol`(Foundry, `contracts/completion-anchor/`): `anchor(bytes32 leafHash)` 이벤트 기록, AccessControl, pause. 모드 `off`(기본)/`dry-run`(calldata만, 네트워크 0)/`base-sepolia`(사람이 env로만 켬, 체인 84532만; **메인넷 8453 금지; 에이전트는 실제 트랜잭션 전송·키 입력 금지**).
  * **실명·학번·학과·채팅·결제액·후기 원문은 절대 오프체인**(leaf·calldata·DB 앵커 레코드에 PII 0건).

■ D-V51-6. 슬랙형 1:1 학습방 + Cloudflare R2 스토리지
- **상태 연동**(기존 `bookings.status` 확장 — V5-0이 `disputed`를 TS union에 추가 동결): `negotiating`/`pending_payment` = 조율·첨부 잠금(기존 협의 채팅 `/chat/[id]`만, 학습방 없음) → **`confirmed` = 학습방 자동 개설·파일 첨부 해금** → `completed` = **읽기 전용 아카이브**(새 메시지·업로드 불가, 다운로드·열람 유지, 「같은 튜터로 재수강」) → `disputed` = **스냅샷 동결**(당사자 편집·삭제 불가, 운영자 원본 열람). `canceled` 방은 읽기 전용 잠금(운영자만 열람). `disputed` 전이는 V5-C(이의·노쇼 신고 → `BookingService.markDisputed`, 운영 대기열 해결 → `completed`/`canceled`).
- 화면 라우트: **`/rooms/[bookingId]`** (진입 버튼은 `/my-classes`·수업 확정 카드의 `학습방 가기`). 데스크톱 좌측 구획 탭/우측 본문, 모바일 하단 3탭.
- **구획 3개 고정**(채널 생성·봇·화상·DM 없음): `#수업-채팅`(메시지별 스레드 답글, 코드 블록·복사, ✅ 확인 리액션 1종), `#자료함`(첨부 모아보기 — 날짜·보낸사람·키워드 검색, PDF·이미지 인라인 미리보기, 파일 카드: 파일명·크기·보낸사람·시각·한 줄 메모), `#수업-기록`(시작·종료 체크인 코드 입력, `정상 진행했어요`/`문제가 있었어요` 원탭, 커리큘럼 체크리스트, 고정 공지·고정 자료 Pin). 상단 고정 공지에 "수업 시작 5분 전에 시작 코드가 표시돼요. 외부 메신저·직거래는 이용할 수 없어요."·"자료와 대화는 분쟁 시 증거로 보관됩니다."
- **ObjectStoragePort + 어댑터**: `STORAGE_MODE=local|r2` (기본 `local` — `var/room-storage/` 로컬 dev 어댑터, gitignore). **Cloudflare R2(S3 호환) 어댑터** — 비공개 버킷, 업로드는 서버 경유, 다운로드는 **서명 URL**(만료 `STORAGE_SIGNED_URL_TTL_SECONDS` 기본 300초). **`APP_ENV=production`(및 staging)에서 `STORAGE_MODE=local`이면 부팅 거부**, r2 설정 누락도 부팅 거부. **실제 과금 R2 키·PG 키·외부 API 키는 하드코딩 금지 — `.env.example` 스텁만**(V5-0). 테스트는 local 어댑터 + 스텁 S3 클라이언트(네트워크 0).
- **보안 가드(제안값이지만 이번 구현 기준으로 확정)**: 파일당 **20MB**(`STORAGE_MAX_FILE_BYTES=20971520`) / 방당 **200MB**(`STORAGE_MAX_ROOM_BYTES=209715200`) 상한, 확장자 화이트리스트(PDF·PPT/PPTX·DOC/DOCX·XLS/XLSX·JPG/PNG/WEBP/HEIC·TXT/MD·코드 IPYNB/PY/JAVA/C/CPP/SQL 등) + **MIME·매직바이트 실제 형식 확인**, 실행파일·스크립트(EXE·BAT·CMD·MSI·DLL·SH·VBS·SCR 등) 차단, **결제 전(negotiating·pending_payment) 첨부 금지**(`ROOM_LOCKED` 403). 접근 권한은 그 예약의 학습자·튜터(+운영자, 열람 기록 남김)만 — 방 주소는 추측 불가 난수 id. 메시지 삭제는 보낸 사람이 "삭제된 메시지" 자리표시자만 남기고 운영자 로그에는 원문 보존(소프트 삭제).
- 미확정(이번에 강제하지 않음): 아카이브 보존 기간(`POLICY_ARCHIVE_RETENTION_MONTHS`, 제안 6 — 값 미정이면 삭제·콜드 전환 동작 비활성), KaTeX 수식 렌더링(이번 범위 밖, 별도 판단).

■ D-V51-7. 미정 규칙 값은 전부 정책 파라미터(env) — 하드코딩 금지
- V5-0이 `apps/api/src/common/policy/policy-params.ts`에 레지스트리를 만든다. `local`/`test`에서 env 미설정이면 **제안 기본값 + `source: "proposed-default"`**로 동작(테스트 가능), `staging`/`production`에서 미설정이면 **부팅 실패**(어떤 제안값도 운영 상수로 굳지 않게).
- 파라미터 목록(env 이름 / 제안 기본값 / 상태): `POLICY_CHECKIN_MIN_ELAPSED_MIN=45`(제안 45~50) · `POLICY_CHECKIN_REMINDER_BEFORE_MIN=5` · `POLICY_CHECKIN_REMINDER_AFTER_MIN=10` · `POLICY_TUTOR_NOSHOW_GRACE_MIN=15` · `POLICY_DEPOSIT_RATE_PERCENT=20`(보증금율·학습자 노쇼 보상 비율 — 제안) · `POLICY_POST_CONFIRM_WINDOW_HOURS=24` · `POLICY_DISPUTE_GRACE_HOURS=48`(제안 24~48) · `POLICY_CANCEL_FREE_HOURS_BEFORE=24` · `POLICY_NOSHOW_STRIKE_LADDER`(JSON, 제안 1 경고·신뢰지표 공개/2 활동 제한·배지 강등/3 정지) · `POLICY_MIN_TOTAL_PRICE_KRW`(**미정 — 값 없음, 강제 코드 금지**) · `POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON=2`(제안) · `POLICY_ARCHIVE_RETENTION_MONTHS`(제안 6, 미정 — 비활성 허용) · `SEASON_ANCHOR_MODE`(기존) · `COMPLETION_ANCHOR_MODE=off`(기본 off) · `STORAGE_MODE=local` · `STORAGE_MAX_FILE_BYTES=20971520` · `STORAGE_MAX_ROOM_BYTES=209715200` · `STORAGE_SIGNED_URL_TTL_SECONDS=300` · `R2_ACCOUNT_ID=` · `R2_BUCKET=` · `R2_ACCESS_KEY_ID=` · `R2_SECRET_ACCESS_KEY=` · `R2_ENDPOINT=`(선택) · `STORAGE_LOCAL_DIR=var/room-storage` · `COMPLETION_PSEUDO_PEPPER=`(실값 금지, 테스트 전용 상수 허용) · `COMPLETION_ANCHOR_CHAIN_ID=84532` · `COMPLETION_ANCHOR_CONTRACT_ADDRESS=` · `COMPLETION_ANCHOR_RPC_URL=`.
- 기존 확정값(D-C1~D-C5: 수수료 15/13/10/5%, Pro 9,900원, AI 쿼터 20/2·30/3, `SEASON_BADGE_ACTIVATION_MIN_TUTORS=30`, `PAYMENT_MODE=live` 차단, `AI_PROVIDER_MODE=disabled` 기본)은 그대로 유지 — 건드리지 않는다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
4. 아키텍처 원칙 — 고응집 · 저결합 (모든 트랙 공통)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- 모듈은 도메인 경계(`apps/api/src/modules/<domain>`)다. 다른 모듈과는 **계약·포트·export된 서비스로만** 통신한다: ① export된 `*.service.ts`(기존 `BookingService`·`NegotiationService`·`BillingService`·`CourseService`의 **기존 공개 메서드 시그니처는 바꾸지 않는다**) ② `apps/api/src/common/ports/**`의 포트+Symbol DI 토큰 ③ `packages/contracts` 타입 ④ HTTP API(웹).
- 다른 모듈의 컨트롤러·저장소 import 금지. 모듈 import는 `*.module.ts`에서만. 포트 파일(`**/*.port.ts`, `common/ports/**`)은 순수 타입·상수·Symbol만(`@nestjs/*`·`pg`·어댑터 구현 import 금지). `pg` import는 `common/persistence/postgres/**`에서만.
- **병렬 트랙 간 코드 의존 금지**: V5-A~F는 서로의 파일을 import하지 않는다. 새 모듈(`safety`·`classroom`)이 다른 새 모듈의 데이터를 써야 하면 **V5-0이 동결한 포트·HTTP 계약·`v5-types.ts`만** 쓴다. 예: 학습방 화면은 체크인·완료 상태를 `GET /bookings/{id}/check-ins/status`·`GET /bookings/{id}/completion-status` HTTP로 읽고, 서버의 classroom 모듈은 safety 서비스를 import하지 않는다(체크인 데이터는 safety 응답으로만 노출). classroom 모듈은 **기존 `BookingService.requireParticipant(bookingId, userId)`·`BookingService.getBookingDetail`·`CourseService.findById`(모두 main에 이미 존재)** 만 주입해 쓴다.
- 웹: 페이지 컴포넌트는 같은 라우트 폴더의 `_components/**` 또는 자기 소유 `components/**`만 import. API 호출은 `apps/web/src/lib/api-client.ts`(V5-0 동결)·`apps/web/src/lib/api/v5-types.ts`(V5-0 동결)·자기 소유 `apps/web/src/lib/api/*.ts`로만. `apiEndpoint("METHOD /path")` 키는 V5-0이 이미 generated에 넣어 둔 것만 쓴다.
- 새 외부 의존성·`package.json`·lockfile 변경은 **V5-0만**(V5-0이 `@aws-sdk/client-s3`·`@aws-sdk/s3-request-presigner`를 API 워크스페이스에 추가 — R2 S3 호환용. 그 외 의존성 추가 금지). 
- 이 규칙은 `scripts/check-module-boundaries.mjs`(`pnpm check:boundaries`, CI G7)로 자동 검사한다(V5-0이 safety·classroom·storage·policy 규칙 추가).
- 새 저장소는 **인메모리(기본, `PERSISTENCE_MODE=memory`) + PG 어댑터(`PERSISTENCE_MODE=postgres`)** 둘 다 쓴다. 기존 모듈의 `module.ts` `useFactory` 패턴을 그대로 따른다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
5. 절대 금지 / 경계 (모든 에이전트 공통)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. **실결제 금지**: `PAYMENT_MODE=live` 부팅 차단·`TestEscrowPaymentGateway`·기존 가드(`production` 차단, `dev-*` 쿠키 차단, `AUTH_TEST_BYPASS` 부팅 차단) 유지·테스트로 고정. 실 PG 키·실결제 코드 금지.
2. **유료 과금·실 트랜잭션 금지**: 실제 R2 버킷·키 발급/사용, 유료 LLM·호스팅·RPC 호출 금지. R2 어댑터는 코드만(키는 env 스텁). 체인은 `base-sepolia`(84532)·로컬 dry-run만, **실제 트랜잭션 전송·키 입력·메인넷(8453) 금지**(사람이 실행). `AI_PROVIDER_MODE=disabled` 기본 유지.
3. **개인정보**: 신분증·학생증 원본 수집 금지, 테스트·시드·문서 데이터는 전부 허구. **앵커·머클·온체인 PII 0건**(실명·학번·학과·연락처·금액·채팅·후기 원문·지갑↔신원 매핑 금지). 첨부파일은 비공개(공개 버킷 URL 금지, 서명 URL만).
4. **git 경계**: main 직접 커밋/푸시/머지/force push 금지, PR만. 기존 `agent/v1-*`·`v2-*`·`v3-*`·`v4-*` 수정 금지. `db/migrations/0001~0010` 수정 금지(새 파일만: 0011=V5-C, 0012=V5-D). 기존 `apps/api/src/common/persistence/postgres/**` 수정 금지. 비밀키·`.env`·니모닉·실 pepper 커밋 금지. `apps/archive/**` 수정 금지. **예외(계약 동결 목적)**: V5-0만 `apps/api/src/modules/booking/booking.types.ts`의 `BookingStatus`에 `disputed` 추가 + `pg-booking.repository.ts` 매핑 2줄 + `apps/web/src/lib/api/bookings.ts`의 `BookingStatus` union 갱신(그 파일들의 나머지 수정 권한은 V5-C).
5. **검증 정직성**: 실행하지 않은 테스트를 통과로 보고 금지. 기존 테스트 `.skip`/삭제·assertion 약화 금지(명칭 변경처럼 요구사항이 바뀐 단언만 새 명칭으로 갱신). 실패·미실행은 사유와 함께 그대로 보고. 실적·매출·사용자 수 지어내기 금지.
6. **문구·상표**: 경쟁사·타 플랫폼 이름 금지, 합격·취업 보장·"1위·최고·전문가 추천"·가짜 수치 금지, `선배/후배` 금지, 시간 단가 표현 금지, 시즌 배지 금속명·Web3 용어 금지.
7. **소유권**: 각 트랙은 자기 `owned_paths`만 수정한다. PR 전 `git diff --stat`으로 확인. 소유 밖 파일이 필요하면 고치지 말고 PR 본문·보고서에 "필요 파일·이유"를 적어 넘긴다(계약 변경이 필요하면 V5-INT로 이관 보고).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
6. 위상 정렬표 + 파일 소유권 (요약 — 전체는 Part 2)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
| 위상 | 노드 | 모드 | 선행 | 브랜치 | 산출 |
|---|---|---|---|---|---|
| 1 | V5-0 `v5-0-contract-freeze` | 단독 순차 | main@7ae22f5(+#15) | `kwakyun/v5-0-contract-freeze` | PR 1개 — 계약·스텁·정책 파라미터·DESIGN.md·YAML(`agent/v5-1/**`) |
| 2 | V5-A `v5-a-design-system-home` | 병렬 | V5-0 | `kwakyun/v5-a-design-system-home` | PR 1개 — Calm v5 토큰/공용 컴포넌트/홈 C안/수업 상세(sticky 요약 카드)/기타 화면 |
| 2 | V5-B `v5-b-discovery-search-copy` | 병렬 | V5-0 | `kwakyun/v5-b-discovery-search-copy` | PR 1개 — 검색 품질(API·웹)·`/courses`·수업 카드·학습 요청서·문구/총액 치환 |
| 2 | V5-C `v5-c-trust-safety-checkin` | 병렬 | V5-0 | `kwakyun/v5-c-trust-safety-checkin` | PR 1개 — 체크인·3겹 안전망·노쇼·악용 방어·L2 완료 증명 API·결제/관리 화면 |
| 2 | V5-D `v5-d-learning-room-storage` | 병렬 | V5-0 | `kwakyun/v5-d-learning-room-storage` | PR 1개 — classroom 모듈·ObjectStorage(local+R2)·`/rooms/[bookingId]`·`/chat` 정리 |
| 2 | V5-E `v5-e-season-badge-naming` | 병렬 | V5-0 | `kwakyun/v5-e-season-badge-naming` | PR 1개 — 배지 5등급 명칭·신뢰지표 분리·튜터 프로필·배지 모달 |
| 2 | V5-F `v5-f-tutor-center-screens` | 병렬 | V5-0 | `kwakyun/v5-f-tutor-center-screens` | PR 1개 — 튜터 센터·내 수업/학생 화면(총액·`매 시간 N회`·학습방 링크·800 정리) |
| 3 | V5-INT `v5-int-integration-guards` | 단독 순차 | V5-A~F 전부 머지 | `kwakyun/v5-int-integration-guards` | PR 1개 — 통합 E2E·보안 가드·정적 게이트·검증 보고서 |

의존 그래프: `V5-0 → { V5-A, V5-B, V5-C, V5-D, V5-E, V5-F } → V5-INT`

**병렬 6트랙 소유권(디렉터리 수준 요약 — 교집합 0, Part 2에서 경로 단위 검증)**:
- V5-A: `apps/web/src/app/globals.css`, `layout.tsx`, `page.tsx`, `courses/[id]/page.tsx`, `login·signup·schedule·recommendations·reviews/new`, 공용 컴포넌트 9개 파일(`season-badge-chip.tsx` 제외), `packages/ui/**`
- V5-B: `apps/api/src/modules/course/**`(course.service·controller·repository·pg), `ai-studio/quota/ai-quota.service.ts`, `apps/web/src/app/courses/page.tsx`, `courses/_components/**`, `learning-requests/**`, `apps/web/src/lib/search/**`, 검색 테스트 3파일
- V5-C: `apps/api/src/modules/safety/**`, `booking/**`·`negotiation/**`·`billing/**`·`admin/**`(API), `contracts/completion-anchor/**`, `db/migrations/0011_v5_1_checkin_safety.sql`, `apps/web/src/app/bookings/**`·`admin/**`, `apps/web/src/lib/api/{bookings,admin}.ts`, 안전성 테스트·정책 문서
- V5-D: `apps/api/src/modules/classroom/**`, `apps/api/src/common/storage/**`, `db/migrations/0012_v5_1_learning_room_storage.sql`, `apps/web/src/app/rooms/**`·`chat/**`, `apps/web/src/lib/api/room.ts`, 학습방 테스트·문서
- V5-E: `apps/api/src/modules/badge-ledger/**`, `apps/web/src/components/season-badge-chip.tsx`, `apps/web/src/app/tutors/[id]/page.tsx`, `apps/web/src/lib/api/badge-claim.ts`, 배지 테스트 5파일, `docs/policies/season-badge-policy-v3-naming.md`
- V5-F: `apps/web/src/app/tutor/**`, `my-classes/**`, `student/**`
- (공용 파일 `openapi.yaml`·`api-operations.ts`·`api-client.ts`·`v5-types.ts`·`errors.ts`·`common/ports/**`·`common/policy/**`·`common/search/**`·`common/contact-filter/**`·`app.module.ts`·`.env.example`·`package.json`은 **V5-0(및 최종 정합만 V5-INT)만** 수정)
- openapi 예외(모든 트랙 공통): **병렬 트랙은 openapi·generated를 수정하지 않는다.** V5-0이 모든 신규 operation을 active로 넣고 501 스텁 라우트까지 만들어 두므로 트랙은 자기 컨트롤러의 스텁 본문만 교체한다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
7. V5-0이 동결하는 계약 (V5-A~F는 이 계약만 보고 구현)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ 7.1 신규/변경 OpenAPI operation (V5-0이 active + 스텁, 각 트랙이 구현)
[V5-C safety — 컨트롤러 `safety/safety.controller.ts`]
- `POST /bookings/{id}/check-ins` — body `{ kind: "start"|"end", code: string(6자리) }` → 201 `CheckInRecord { id, bookingId, kind, userId, role, checkedInAt }`. 참여자만(403), 창 밖 409 `CHECKIN_WINDOW_CLOSED`, 코드 불일치 400 `CHECKIN_CODE_INVALID`, 중복 409 `CHECKIN_ALREADY_RECORDED`, 종료 최소경과 미달 409 `CHECKIN_TOO_EARLY`, 상태 불일치 409 `CONDITION_NOT_MET`.
- `GET /bookings/{id}/check-ins/status` → 200 `CheckInStatusView { bookingId, policy { minElapsedMinutes, noShowGraceMinutes, reminderBeforeMinutes, reminderAfterMinutes, postConfirmWindowHours, disputeGraceHours }, start: CheckInPhaseView, end: CheckInPhaseView, minElapsedSatisfied: boolean, derivedState: "not_started"|"in_progress"|"completed"|"tutor_noshow_suspected"|"learner_noshow_suspected" }`. `CheckInPhaseView { code: string|null(참여자·창 안·미사용 시에만 노출), codeVisibleUntil: string|null, confirmedByLearner: boolean, confirmedByTutor: boolean, completedAt: string|null }`.
- `POST /sessions/{id}/completion-confirmations` (**기존 planned → active**, {id}=bookingId) — body `{ decision: "positive"|"issue", note?: string }` → 201 `CompletionConfirmationRecord { id, bookingId, userId, role, decision, note?, createdAt }`. 같은 사람 재제출은 최신으로 갱신(감사 로그). 마감(24h) 후 409 `CHECKIN_WINDOW_CLOSED`.
- `GET /bookings/{id}/completion-status` → 200 `CompletionStatusView { bookingId, learnerDecision: "positive"|"issue"|null, tutorDecision: ..., state: "awaiting"|"both_positive"|"issue"|"ops_queue", deadlineAt, anchor: { mode: "off"|"dry-run"|"base-sepolia", leafHash: string|null, txHash: string|null, explorerUrl: string|null } | null }`. 양측 positive일 때만 `anchor.leafHash` 생성·앵커 시도. 무응답/엇갈림 → `ops_queue`.
- `POST /bookings/{id}/change-requests` — body `{ scheduledStart?, scheduledEnd?, location?, reason? }` → 201 `BookingChangeRequest { id, bookingId, requestedBy, status: "pending"|"approved"|"rejected"|"superseded", proposed: {...}, createdAt, decidedAt, decidedBy }`. 당사자만. `GET /bookings/{id}/change-requests` → `{ items: BookingChangeRequest[] }`.
- `POST /bookings/{id}/change-requests/{requestId}/decision` — body `{ decision: "approve"|"reject" }` → 200 `BookingChangeRequest`. **요청자가 아닌 상대방만**(본인 결정 시 403 `FORBIDDEN`), pending이 아니면 409 `CHANGE_REQUEST_NOT_PENDING`. approve 시 booking의 일정·장소·`TimeSlotOccupation` 갱신(충돌 시 409 `SCHEDULE_CONFLICT`).
- `GET /admin/safety-queue?state=open|resolved` → `{ items: SafetyQueueItem[] }` (`@RequireOperatorPermission("ops.dispute_resolution")`). `SafetyQueueItem { id, bookingId, kind: "checkin_missing"|"completion_mismatch"|"tutor_noshow"|"learner_noshow"|"change_abuse"|"wash_trade", state: "open"|"resolved", summary, evidenceRefs: {...}, openedAt, resolvedAt?, resolution? }`.
- `POST /admin/safety-queue/{id}/resolve` — body `{ resolution: "complete"|"refund"|"partial_refund", note: string, refundAmount?: number }` → 200 `SafetyQueueItem`. `ops.dispute_resolution` 권한(정산 집행 `ops.finance`와 분리 유지).
[V5-D classroom — 컨트롤러 `classroom/classroom.controller.ts`]
- `LearningRoomView.state` 결정: `pending_payment`→`locked`, `confirmed`→`active`, `completed`→`archived`, `disputed`→`frozen`, `canceled`→`archived`(운영자만). `GET /bookings/{id}/room` → 200 `LearningRoomView { bookingId, roomId: string|null, state: "locked"|"active"|"archived"|"frozen", bookingStatus, courseId, courseTitle, scheduledStart, scheduledEnd, location, totalAmount, totalMinutes, usageBytes: number, maxRoomBytes: number, maxFileBytes: number, openedAt: string|null, archivedAt: string|null }`. 참여자만(403). `pending_payment`·협의 전 = `{ state: "locked", roomId: null }`.
- `GET /rooms/{roomId}/messages?before=&limit=&q=` → 200 `{ items: RoomMessage[], nextCursor: string|null }`. `RoomMessage { id, roomId, parentMessageId: string|null, replyCount: number, lastReplyAt: string|null, authorRole: "learner"|"tutor"|"system", authorUserId, text, deleted: boolean, attachments: RoomFile[], reactions: { ack: number, reactedByMe: boolean }, createdAt }`.
- `POST /rooms/{roomId}/messages` — body `{ text: string(1..4000), parentMessageId?: string, attachmentFileIds?: string[] }` → 201 `RoomMessage`. active만(archived 409 `ROOM_ARCHIVED`, frozen 409 `ROOM_FROZEN`, locked 403 `ROOM_LOCKED`). 연락처·계좌 패턴 422 `CONTACT_INFO_BLOCKED`. 스레드 깊이는 1단계.
- `DELETE /rooms/{roomId}/messages/{messageId}` → 200 `RoomMessage`(tombstone, `deleted: true`). 본인 메시지만(403), 운영자 감사 로그에 원문 보존. archived/frozen 409.
- `POST /rooms/{roomId}/messages/{messageId}/reactions` — body `{ type: "ack" }` → 201 `RoomMessage`(토글).
- `GET /rooms/{roomId}/files?q=&uploaderRole=&from=&to=&limit=&cursor=` → 200 `{ items: RoomFile[], nextCursor }`. `RoomFile { id, roomId, name, extension, sizeBytes, mimeType, uploaderRole, uploaderUserId, uploadedAt, note: string|null, messageId: string|null, previewKind: "image"|"pdf"|"text"|"none" }`.
- `POST /rooms/{roomId}/files` — `multipart/form-data`(`file` + `note?` + `messageId?`) → 201 `RoomFile`. active만(403 `ROOM_LOCKED`/409 `ROOM_ARCHIVED`), ≤20MB(413 `FILE_TOO_LARGE`), 방 누적 ≤200MB(413 `ROOM_STORAGE_QUOTA_EXCEEDED`), 확장자 화이트리스트(415 `UNSUPPORTED_FILE_TYPE`), 매직바이트·MIME 불일치(415 `FILE_TYPE_MISMATCH`), 연락처·계좌 패턴 포함 `note` 422 `CONTACT_INFO_BLOCKED`.
- `GET /rooms/{roomId}/files/{fileId}/download-url` → 200 `{ url: string, expiresAt: string }` (서명 URL, `STORAGE_SIGNED_URL_TTL_SECONDS`; archived·frozen에서도 참여자 다운로드 허용).
- `DELETE /rooms/{roomId}/files/{fileId}` → 200 `RoomFile`(업로더 본인·active만).
- `GET /rooms/{roomId}/records` → 200 `RoomRecordsView { roomId, checklist: ChecklistItem[], pins: RoomPin[], usageBytes, maxRoomBytes, maxFileBytes }`. `ChecklistItem { id, label, done, updatedAt }`, `RoomPin { id, targetType: "message"|"file", targetId, label, pinnedByRole, pinnedAt }`.
- `PUT /rooms/{roomId}/records/checklist` — body `{ items: [{ id?: string, label: string, done: boolean }] }` → 200 `RoomRecordsView`(active만).
- `POST /rooms/{roomId}/records/pins` — body `{ targetType: "message"|"file", targetId }` → 201 `RoomPin`(최대 5개). `DELETE /rooms/{roomId}/records/pins/{pinId}` → 200 `{ deleted: true }`.
■ 7.2 변경(응답 필드 추가) — V5-0 openapi만 수정, V5-E가 값 구현
- `SeasonBadge` 스키마에 `tierName: "메이트"|"튜터"|"프로"|"펠로우"|"마스터"` · `percentileLabel: "활동 중"|"상위 40%"|"상위 15%"|"상위 5%"|"상위 1%"` 추가, `tierLabel` 설명을 "표시 라벨(예: 마스터 · 상위 1%)"로 갱신(enum 키·`onChainTierCode` 불변).
- `Booking.status` enum에 `disputed` 추가(기존 4값 + `disputed`; PG enum `booking_status`에는 0002에 이미 `DISPUTED` 존재 — TS union·`pg-booking.repository.ts` 매핑 2줄만 보완).
- `Course.askingPrice` 설명을 "총 수업료(총액, KRW)"로 갱신. `GET /courses` q 동작은 코드(V5-B)만 바뀜(스키마 불변).
- 신규 오류 코드(`errors.ts` HTTP_STATUS_BY_CODE + openapi `Error.code` enum 동시 추가): `CHECKIN_CODE_INVALID 400` · `CHECKIN_WINDOW_CLOSED 409` · `CHECKIN_ALREADY_RECORDED 409` · `CHECKIN_TOO_EARLY 409` · `CONTACT_INFO_BLOCKED 422` · `ROOM_LOCKED 403` · `ROOM_ARCHIVED 409` · `ROOM_FROZEN 409` · `FILE_TOO_LARGE 413` · `ROOM_STORAGE_QUOTA_EXCEEDED 413` · `UNSUPPORTED_FILE_TYPE 415` · `FILE_TYPE_MISMATCH 415` · `MATCHING_RESTRICTED 409` · `CHANGE_REQUEST_NOT_PENDING 409`.
■ 7.3 V5-0이 만드는 포트·유틸 (동결 — 트랙은 사용만)
- `common/ports/object-storage.port.ts`: `ObjectStoragePort { putObject(input: { key, body: Buffer, contentType }): Promise<void>; getSignedDownloadUrl(key: string, ttlSeconds: number): Promise<{ url, expiresAt }>; deleteObject(key: string): Promise<void>; headObject(key: string): Promise<{ sizeBytes: number } | null> }`, DI 토큰 `OBJECT_STORAGE`, `StorageMode = "local"|"r2"`, `resolveStorageMode(env)`(staging/production+local → 오류). 상수: `DEFAULT_MAX_FILE_BYTES=20971520`, `DEFAULT_MAX_ROOM_BYTES=209715200`, `DEFAULT_SIGNED_URL_TTL_SECONDS=300`(env 미설정 fallback, V5-D 어댑터가 사용).
- `common/ports/completion-anchor.port.ts`: `CompletionAnchorPort { readonly mode: "off"|"dry-run"|"base-sepolia"; buildLeaf(input: { bookingId, decidedAtIso, learnerPseudoId, tutorPseudoId }): \`0x${string}\`; anchor(leaf: \`0x${string}\`): Promise<CompletionAnchorReceipt> }` + `computePseudoId(pepper: string, userId: string)`, `COMPLETION_ANCHOR` 토큰, `BASE_SEPOLIA_CHAIN_ID=84532`(메인넷 거부).
- `common/ports/checkin.types.ts`: `CheckInKind`, `CompletionDecision`, `CheckInRecord`, `SafetyQueueKind` 등 순수 타입(§7.1과 동일 필드).
- `common/ports/season-badge.types.ts`: `name`·`percentileLabel` 추가 + `label` 결합(§3 D-V51-4) + `SEASON_BADGE_NAMES` 상수.
- `common/policy/policy-params.ts`: `getPolicyParams(env?)` → §3 D-V51-7 파라미터(타입드). `proposed-default` 소스 표시, staging/production 미설정 시 throw. **모듈 코드에서 `20`·`0.2`·`45`·`48` 같은 정책 숫자 리터럴 금지 — 이 레지스트리 경유.**
- `common/search/query-normalizer.ts`: 동의어 `회귀 → ["회귀분석","통계"]`, `파이썬 → ["python"]`(다른 항목은 기존 유지, 역방향 대칭). `common/search/search-policy.ts`: `SEARCH_MIN_SCORE = 2`, `SEARCH_SUBJECT_FIELDS = ["title","subjectName","customTopic"]`(매칭 AND 규칙).
- `common/contact-filter/contact-filter.ts`: `detectContactInfo(text): { matched: boolean; kinds: Array<"phone"|"kakao"|"account"> }`(휴대폰 `01[016-9]-?\d{3,4}-?\d{4}`, 카톡 ID `(카톡|카카오톡|kakao|오픈채팅|kakaoTalk)\s*[:：]?\s*\S+`, 계좌 `\d{2,6}-\d{2,6}-\d{4,8}`·`은행명+\d{8,}`), `assertNoContactInfo(text)`(DomainError `CONTACT_INFO_BLOCKED`).
- `common/ports/index.ts` export 갱신. `apps/web/src/lib/api/v5-types.ts`: 위 응답·요청 DTO를 웹 타입으로 동결(트랙은 import만). `apps/web/src/lib/api-client.ts`: 필요한 경우 `X-Device-Id` 헤더 상수·타입만(V5-0). 
- `app.module.ts`: `SafetyModule`·`ClassroomModule` 등록. 스텁 컨트롤러 2개(모든 경로 `throw new NotImplementedException("V5 트랙에서 구현")`, 501).
- `docs/design/v5.1-screen-map.md`: 화면 → 라우트 → 소유 트랙 → Stitch 원본 폴더 매핑(Part 3 §3.2와 동일 내용). 라우트 확정: `/`(V5-A), `/courses`(V5-B), `/courses/[id]`(V5-A), `/tutors/[id]`(V5-E), `/learning-requests/new`(V5-B), `/bookings/[id]/checkout`·`/confirmation`(V5-C), `/rooms/[bookingId]`(V5-D), `/admin/safety`(V5-C), `/my-classes`·`/student/**`·`/tutor/**`(V5-F), `/chat/[id]`(V5-D).
- `docs/decisions/policies.md`: 총액 원칙·하한 폐기·새 정책 파라미터 행 반영. `docs/architecture/v5-contract-freeze.md`: 이 §7 전체를 문서화. `docs/architecture/module-boundaries.md`+`scripts/check-module-boundaries.mjs`: safety·classroom·storage·policy·contact-filter 경계 규칙 추가.
- `.env.example`: §3 D-V51-7 env 전부 **스텁(빈 값/기본값)** 추가(실키 금지), `# R2_*·COMPLETION_* 은 실제 비밀값 커밋 금지` 주석. `.gitignore`: `var/room-storage/` 추가. `db/seeds/dev.sql`·`demo-pilot.sql`·`in-memory-user.repository.ts`: `선배`/`후배` 카피 치환 + 시드 운영자에 `ops.dispute_resolution` 권한 추가.
- `booking.types.ts`: `BookingStatus = "pending_payment" | "confirmed" | "completed" | "canceled" | "disputed"` + `pg-booking.repository.ts`의 `toPgBookingStatus`(`disputed`→`DISPUTED`)·`fromPgBookingStatus`(`DISPUTED`→`disputed`) 2줄만 보완(이 파일 이후 수정 권한은 V5-C). `apps/web/src/lib/api/bookings.ts`의 `BookingStatus` union도 V5-0이 먼저 `disputed` 포함으로 갱신(이후 파일권 V5-C).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
8. 트랙별 실행 지시
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
### V5-0 — v5-0-contract-freeze (단독, 순차) — 첫 PR
목표: V5-A~F 6트랙이 서로 부딪히지 않도록 **계약·스텁·정책·디자인 계약을 먼저 동결**한다. 도메인 로직 변경 0.
- 위 §7.1~7.3 전부 + §3의 DESIGN.md(Calm v5 전체 토큰·컴포넌트·금지 목록)·`v5.1-screen-map.md`·`policies.md` 갱신.
- openapi: 신규 operation 22개(위 표) + `/sessions/{id}/completion-confirmations` active 전환 + SeasonBadge 필드 추가 + Booking.status `disputed` + Error enum 14개 + `Course.askingPrice` 설명. `pnpm contracts:generate` → `pnpm contracts:check` 그린(스텁 컨트롤러 2개로 active 라우트 전부 대응).
- `@aws-sdk/client-s3`·`@aws-sdk/s3-request-presigner`를 `apps/api/package.json`에 추가(lockfile 갱신; 그 외 의존성 0).
- Part 2 YAML이 제공됐으면 `agent/v5-1/**`에 그대로 커밋.
- DoD: 게이트 G1~G7 그린(기존 테스트 전부 통과 유지), `db:migrate`×2 + `db:seed` + `test:pg` 그린, Playwright 기존 4종 그린. `git diff --stat`이 소유 경로뿐.

### V5-A — v5-a-design-system-home (병렬)
목표: Calm v5 토큰·공용 컴포넌트와 홈 C안·수업 상세 v5.1을 적용한다.
- `globals.css`: §3 D-V51-1 매핑(변수명 유지·값 재매핑, `--electric-chartreuse` 삭제, radius scale·그림자·폰트 스택 복원·max-width 1240·헤더 64, 버튼·입력·칩 필, 포커스 링 차콜, 글로우 0). 모바일 플로팅 nav = 다크 차콜 필(활성 소프트 라임·blur(20px)·1024px 이상 숨김).
- `layout.tsx`: 메타 설명 `전공자에게 배우는 1:1·소규모 전공 튜터링`, 폰트 스택 Pretendard Variable 1순위.
- 홈 `page.tsx`(Stitch `v5.1_c`): **C안 1단 풀와이드** — 우측 `featuredCourse` 카드/aside·`pricePerHour` 삭제, H1 `전공자에게 배우는 딱 필요한 시간`(한 줄, "한" 없음), 아이브로우·서브·필 검색바·전공 칩 6개·CTA 2개·7계열 탐색·`최근 등록된 전공 수업`(createdAt desc 6개, 카드 가격 `총 N원`)·0건 CTA·3단계 안내(선배→전공 튜터)·튜터 CTA(`내 전공 경험을 나눠보세요`)·푸터. 접근성 이름 유지: H1, heading `최근 등록된 전공 수업`.
- 수업 상세 `courses/[id]/page.tsx`(Stitch `v5.1`): **하단 고정 바(:774~841) 삭제**, 데스크톱 2단(좌 본문 / 우 **320px sticky 요약 카드** `position: sticky; top: 80px`), 모바일은 제목 아래 요약 카드 1회(고정 없음). 요약 카드: `희망 수업료 총 N원`(tabular, 가격 색은 차콜/올리브 중 1색 — 브라운 금지), `에스크로 보관 · 완료 확인 후 정산`, `총 N분 · 형태`, 생활권, 주 CTA `전공자에게 수업 협의하기`, 보조 `가격 제안하기`. 본문: 칩→제목→튜터 카드(이름+재학 인증+시즌 배지 칩[E가 구현할 `SeasonBadgeChip` 그대로 사용]+`왜 이 등급인지`)→`이런 걸 배워요` 주차별 커리큘럼→추천 대상(전공자 문구)→준비물→기본 정보→후기 빈 상태. 큰 라임 면은 아이보리/화이트+소프트 라임 태그로. `희망 수업료 (N분 기준)`·"기본 기준 수업료" 문구를 총액 문구로 정리.
- 나머지 소유 화면(`login`·`signup`·`schedule`·`recommendations`·`reviews/new`): 토큰·필 버튼·800 정리·하드코딩 v4 hex 제거. 공용 컴포넌트 9개 파일(`navbar`·`bottom-nav`·`avatar`·`verification-badges`·`freelancer-notice`·`availability-calendar`·`role-guard`·`auth-provider`·`page-transition`) + `packages/ui/**` 토큰화(800 금지).
- `season-badge-chip.tsx`·`tutors/[id]`·`courses/page.tsx`·`courses/_components/**`·`tutor/**`·`chat/**`·`bookings/**`·`admin/**`·`rooms/**`·`my-classes/**`·`student/**`는 **건드리지 않는다**(다른 트랙 소유).
- DoD: G1~G7 + `pnpm build` 라우트 목록 정상 + Playwright 기존 4종 그린(360px 홈 오버플로 포함). 소유 파일에 `#D2F824`·`#1E5B45`·`#B45309`·`fontWeight: 800`·`position: fixed; bottom: 72px` 0건. 하드코딩 v4 hex(`#FAFAF7` 등) 0건.

### V5-B — v5-b-discovery-search-copy (병렬)
목표: 검색 품질 버그를 고치고 `/courses`·수업 카드·학습 요청서를 Stitch v5(+v5.1 가격 규칙)에 맞춘다.
- API 검색(`course.service.ts`·`courses.controller.ts`·`courses.repository.ts`·`pg-courses.repository.ts`): `common/search/search-policy.ts`의 `SEARCH_MIN_SCORE=2`·AND·제목/과목명/세부주제 필수 매칭 적용(q 존재 시), `createdAt desc` 정렬, q 없음 → `createdAt desc`. 대소문자·공백·전각 정규화는 기존 `query-normalizer` 사용. 인메모리·PG **둘 다 동일 동작**.
- 웹 `/courses`(`courses/page.tsx`): Stitch `_2`·`_3` 구조 — 계열 칩 7+전체, 형식(전체/1:1/1:N)·생활권(전체/부산대역/장전동/온천장/서면)·정렬(최신순), 결과 수 `등록된 전공 수업 N개`, 카드 그리드, 빈 상태(`조건에 맞는 수업이 없어요` + `원하는 전공 주제와 총 예산을 남기면 맞는 전공 튜터를 찾아드려요.` + `학습 요청서 남기기`→`/learning-requests/new` + `필터 초기화`). **IME 조합 중 자동검색 차단·350~400ms 디바운스·2글자 이상/제출 시 검색**. 예시 키워드 칩은 실데이터/6과목(`공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학`)에서만, **검색어가 있으면 숨김**, placeholder `과목명, 주제, 툴 검색 (예: 자료구조, 회귀분석, 피그마)`(파이썬 금지). 접근성 이름 유지: heading `전공 수업 검색`, searchbox aria-label `수업 키워드 검색`, form `role="search"` + submit 버튼. 하드코딩 v4 hex 폴백 치환 + 800 정리.
- 수업 카드(`course-search-card.tsx`): Stitch 카드 순서(과목/계열 칩 → 제목 → 1:1/그룹 배지 → 튜터명+재학 인증 → 2×2 정보 블록 → **`총 N원`**). `"/시간"`·"시간당 수강료" 주석 제거.
- 학습 요청서(`learning-requests/new/page.tsx` Stitch `_6`·`_7`, `learning-requests/page.tsx`): `총 지불 희망 금액` 단일 필드·프리셋 3만/5만/10만/직접 입력·1만 원 미만 안내(제출 차단 아님)·요약 카드(학습자 수수료 0원·계열·형식·생활권·희망 시간대·총액). `선배 튜터`→`전공 튜터`, 800 정리.
- 문구 치환(소유 파일): `ai-quota.service.ts` "시간당 AI 커리큘럼 초안 생성 한도" → "매 시간 AI 커리큘럼 초안 생성 한도", `v4-search.spec.ts` 기대값 갱신 + `v5-search-quality.spec.ts` 신규(수학→공업수학 외 0, 회귀→파이썬 0, '수' 0건, 자구→자료구조, 없는 키워드 0건, createdAt desc).
- DoD: G1~G7 + Playwright `discovery-and-search.spec.ts` 그린. 소유 파일에 `시간당|시급|/시간|1시간당|선배|후배` 0건(비가격 `매 시간 N회` 예외).

### V5-C — v5-c-trust-safety-checkin (병렬)
목표: D-V51-5(체크인·3겹 안전망·노쇼·악용 방어·L2 완료 증명)를 API·DB·화면·문서로 구현한다.
- `safety` 모듈: 체크인 코드 생성(6자리, 해시 저장, 단계별 1회용·창 관리)·검증(`check-ins`), 완료 상호 확인(`sessions/:id/completion-confirmations`, 24h 창, 상태 계산), 3겹 안전망(알림 레코드 생성 이벤트 — `booking.checkin_reminder` 등 events.yaml, 무응답·엇갈림 시 `safety_queue` 이관, **자동 완료·자동 환불 코드 0**), 튜터/학습자 노쇼 규칙(`POLICY_*` 경유, 튜터 노쇼 100% 환불 `BillingService.refundEscrow`, 제재 strike 누적·행동), 분쟁 유예 타이머(계산형), 일정·장소 변경 요청/양측 승인(`change-requests`, 승인 시 booking·TimeSlotOccupation 갱신), 워시 트레이딩 가드(동일 `X-Device-Id`·IP 해시·결제수단·동일 쌍 상한 → `MATCHING_RESTRICTED`), 운영 대기열 API(`admin/safety-queue`, `ops.dispute_resolution` + 감사 로그).
- `negotiation`: 메시지 전송 시 `assertNoContactInfo`(결제 전·전 구간), 협의방 `sendMessage`는 기존 시그니처 유지. `booking`: 예약 생성 시 워시 가드·결제 후 confirmed 전이 시 알림·체크인 초기화. **`BookingStatus.disputed` 전이 구현**: 이의·노쇼 신고 시 `BookingService.markDisputed(bookingId)`(`confirmed|completed → disputed`), 운영 대기열 해결 시 `completed` 또는 `canceled`로 전이(전이 권한은 운영자 `ops.dispute_resolution`, 감사 로그). 기존 4값 전이 규칙은 깨지 않는다. 방 열림·동결 상태는 D가 `booking.status`로 파생한다(booking→classroom 이벤트 의존 없음).
- Base L2 완료 증명: `contracts/completion-anchor/**` Foundry(`CompletionRegistry.sol`: `anchor(bytes32 leafHash)` + 이벤트·AccessControl·pause + `test/CompletionRegistry.t.sol`), `safety/anchor/completion-anchor.adapter.ts`(off|dry-run|base-sepolia; dry-run은 calldata만, 네트워크 0; mainnet 거부), 양측 positive 시만 leaf 생성·기록(`CompletionStatusView.anchor`), PII 0.
- DB: `db/migrations/0011_v5_1_checkin_safety.sql`(checkin_codes/checkins, completion_confirmations, completion_anchors, booking_change_requests, safety_queue_items, notifications, no_show_strikes, abuse_signals) + 인메모리·PG 저장소 각각.
- 웹: `bookings/[id]/checkout`·`confirmation`(총액 문구 정리·800 정리·`학습방 가기` 링크는 confirmed 후), `admin/**`(800 정리 16곳 + `admin/safety/page.tsx` 대기열 목록·해결 버튼, 기존 admin 메뉴에 Safety 진입 추가). `lib/api/bookings.ts`·`lib/api/admin.ts`에 호출 함수 추가(`v5-types.ts` 타입).
- 문서: `docs/policies/checkin-and-no-show-policy.md`(확정 원칙 vs 제안 파라미터 구분·§6 결정표), `docs/operations/completion-anchor-runbook.md`(사람용 배포·앵커·검증 명령).
- 테스트: `apps/api/test/v5-trust-safety.e2e-spec.ts`(체크인 정상·오류 코드·최소경과·노쇼 환불·3겹 안전망 무응답→ops_queue·자동완료/환불 0·변경 양측 승인·연락처 필터·워시 가드·대기열 resolve 권한 403/200·완료 앵커 dry-run leaf), `tests/integration/v5-checkin-policy.spec.ts`(env로 deposit 20→30% 바꾸면 계산이 따라 바뀜 = 하드코딩 0 증명), `v5-completion-anchor.spec.ts`(PII 0·mainnet 거부·off 기본).
- DoD: G1~G7 + db-schema(test:pg) + Playwright 그린. 소유 코드에 정책 숫자 리터럴(20·0.2·45·48·24·15 등) 0건(정책 레지스트리 경유). 실제 트랜잭션·키 0.

### V5-D — v5-d-learning-room-storage (병렬)
목표: D-V51-6(슬랙형 1:1 학습방 + Cloudflare R2 스토리지)을 API·저장소·화면으로 구현한다.
- `common/storage/**`: `local-object-storage.adapter.ts`(파일 시스템 `var/room-storage/`, 서명 URL은 API 단기 토큰 경로 또는 예시 `/rooms/{roomId}/files/{fileId}/download-url` 재발급 — 외부 노출 없는 로컬 서명), `r2-object-storage.adapter.ts`(`@aws-sdk/client-s3` + presigner, endpoint `https://<account>.r2.cloudflarestorage.com`, 비공개 버킷, `getSignedUrl` 만료, 테스트에서 S3Client 스텁 주입 — 실호출 0), `storage-config.ts`(STORAGE_MODE·env, staging/production+local 부팅 거부, r2 누락 부팅 거부), `storage.module.ts`(useFactory로 local|r2 선택, `OBJECT_STORAGE` 토큰).
- `classroom` 모듈: 방 뷰(`GET /bookings/{id}/room` — booking 상태에서 상태 파생: pending_payment→locked, confirmed→active, completed→archived, disputed→frozen, canceled→archived; `BookingService.requireParticipant`·`getBookingDetail`/`CourseService.findById`만 주입), 메시지·스레드·삭제 tombstone·ack, 파일 업로드(서버 경유 multipart — 20MB/200MB/화이트리스트/매직바이트·MIME 검증 → ObjectStoragePort), 서명 다운로드 URL, 자료함 검색(q·uploaderRole·기간), 체크리스트·Pin(5개), 상태별 쓰기 차단(locked 403·archived/frozen 409). 메시지·note 연락처 필터(`assertNoContactInfo`). 운영자 열람 감사 로그.
- DB: `db/migrations/0012_v5_1_learning_room_storage.sql`(learning_rooms, room_messages, room_message_reactions, room_files, room_checklist_items, room_pins, room_access_logs) + 인메모리·PG.
- 웹: `apps/web/src/app/rooms/[bookingId]/page.tsx`(Stitch `_8` — 상태 pill `결제 완료 · 에스크로 보관 중`, 고정 공지, 3구획 탭 `#수업-채팅`/`#자료함`/`#수업-기록`, 모바일 하단 3탭, 드래그&드롭·Ctrl+V·파일 선택, 인라인 미리보기(PDF/이미지), 코드 블록·복사, 스레드 답글, 파일 카드, composer `파일당 최대 20MB · PDF, PPT, 이미지, 코드`; `#수업-기록`은 `GET /bookings/{id}/check-ins/status`·`GET /bookings/{id}/completion-status`로 체크인 코드·원탭 확인을 표시하고 `POST /bookings/{id}/check-ins`·`POST /sessions/{id}/completion-confirmations`을 호출 — safety 코드 import 없이 HTTP·`v5-types.ts`만). locked 화면(결제 전 잠금 안내), archived(읽기 전용 아카이브+「같은 튜터로 재수강」), frozen(동결 안내). `lib/api/room.ts` 신규. `chat/**` 800 정리 21곳 + 토큰 정리(동작 유지).
- 문서: `docs/architecture/learning-room-and-storage.md`(상태 연동·구획·가드·R2 설정·로컬 어댑터·서명 URL·비용 메모).
- 테스트: `apps/api/test/v5-learning-room.e2e-spec.ts`(결제 전 locked·첨부 403 → confirmed 자동 active·업로드/메시지/스레드/검색/다운로드 URL → completed archived 쓰기 409·다운로드 200 → disputed frozen; 20MB·200MB·확장자·매직바이트 오류 코드; 연락처 422; 타인 방 403; 저장 한도), `tests/integration/v5-storage-adapter.spec.ts`(local put/head/signed/delete, R2 어댑터 스텁 클라이언트로 키·만료 검증·네트워크 0, staging/production+local 부팅 거부), `tests/integration/v5-room-guards.spec.ts`(화이트리스트·매직바이트·용량·비공개 버킷 가정).
- DoD: G1~G7 + db-schema + Playwright 그린. 소유 코드에 R2 실키·`하드코딩 자격증명` 0건. `ObjectStoragePort` 외부 저장 접근 0.

### V5-E — v5-e-season-badge-naming (병렬)
목표: D-V51-4 시즌 배지 5등급 명칭 확정을 API·화면·테스트에 반영한다.
- `badge-ledger/**`: V5-0이 바꾼 `season-badge.types.ts`(name·percentileLabel·label)를 사용해 공개 응답(`GET /tutors/{id}/season-badges`)에 `tierName`·`percentileLabel`·`tierLabel`("펠로우 · 상위 5%" 형식)을 내려준다. 스냅샷·머클 leaf·`onChainTierCode` 값·enum 키·정책 해시 산식은 **바꾸지 않는다**(정책 JSON에 표시 라벨이 들어가면 policyHash가 바뀌므로 — 표시 메타(`SEASON_BADGE_TIER_META`)는 정책 해시 대상이 아님을 확인하고, 포함돼 있으면 해시 대상 필드에서 표시 라벨을 분리하되 버전 문자열은 유지·문서화). shadow 30명 임계·비활동 라벨·고지문 유지.
- 웹 `season-badge-chip.tsx`: 칩 = `이름 · 백분위`(예: `마스터 · 상위 1%`), 모달 제목 `시즌 활동 배지 안내`·3줄 요약·고지문·`고급 검증 정보 보기` 접힘 유지, **"온체인 검증됨" → "기록 검증됨"**, `외부 원장에서 기록 확인 ↗` 유지. Web3 용어 0건. `tutors/[id]/page.tsx`(Stitch `_5`): 프로필 v5 레이아웃·시즌 배지 칩·신뢰 지표(평점·완료 수업)와 **활동 등급 분리 표기**·가격 `총 N원`·`/시간` 제거·800 정리·토큰(Calm v5) 적용. `lib/api/badge-claim.ts` 타입 필드 추가.
- 테스트 갱신: `apps/api/test/v4-badge-ledger.e2e-spec.ts`(`tierLabel`/`tierName`), `apps/api/test/v4-final-integration.e2e-spec.ts`(`tierLabel` 단언만), `tests/integration/v4-badge-ledger.spec.ts`, `tests/e2e/tutor-profile-and-badge-ui.spec.ts`(새 라벨·"기록 검증됨"), 신규 `tests/integration/v5-badge-naming.spec.ts`(5등급 이름·백분위·tierCode 1~5 매핑·금속명 0·Web3 용어 0·tierCode/enum 불변).
- 문서: `docs/policies/season-badge-policy-v3-naming.md`(5등급 표·표기·온체인 코드 불변·금속명/Web3 0·신뢰지표 분리).
- DoD: G1~G7 + Playwright 4종 그린. `season-badge-chip.tsx`·배지 API 응답·`tutors/[id]`에 금속명/Web3 용어 0건. `onChainTierCode`·enum 키 diff 0.

### V5-F — v5-f-tutor-center-screens (병렬)
목표: 튜터 센터·내 수업·학생 화면을 Calm v5·총액 원칙·학습방 진입에 맞춘다.
- `apps/web/src/app/tutor/**`: 토큰(Calm v5)·800 정리(`courses/new` 4곳)·`tutor/courses/new` 가격 입력 라벨을 **`총 수업료(총액)`**으로(시간 단가 문구 0, 기본값 25000은 총액 기본값으로 유지 가능하되 도움말 "수업 1회 전체 금액"), 에러 메시지 `매 시간 AI 초안 생성 한도`(비가격 rate limit), `courses/page.tsx`·`dashboard`·`profile`·`availability`·`reviews`·`settlements` 토큰·문구 정리(V3 수수료 등급 라벨 브론즈/실버/골드 유지 — 시즌 배지와 섞지 않음, 800 0, `/시간` 0, `선배` 0).
- `my-classes/**`·`student/**`: 토큰·총액 표시, confirmed 예약 카드에 **`학습방 가기` → `/rooms/{bookingId}`** 버튼(계약 라우트), 완료 수업은 학습방 아카이브로. `disputed` 예약은 `분쟁 검토 중` 배지로 지난 수업 목록에 표시(새 상태 탭 추가 금지). Stitch `v5.1_c` 카드 표현(총 N원·전공 튜터)과 일관.
- DoD: G1~G7 + `pnpm build` 그린. 소유 파일에 800 0·`/시간|시간당|시급|선배|후배` 0(비가격 `매 시간 N회` 예외)·v4 hex 0.

### V5-INT — v5-int-integration-guards (단독, 순차 — V5-A~F 전부 머지 후)
목표: 통합 검증·보안 가드·정적 게이트로 6묶음이 실제로 다 붙었는지 확인하고 보고서를 낸다.
- openapi 최종 정합(필요 시 설명·오류 코드만) + `pnpm contracts:generate` + `contracts:check`.
- 정적 계약 게이트 `tests/integration/v5-contract-gates.spec.ts`(vitest, `pnpm test:unit`에 포함) — 아래를 **실패 시 실패**로 단언:
  * 문구: `apps/web/src`·API 시드에 `선배|후배` 0 / `전공 선배` 0 / 홈 H1에 `전공자에게 배우는 딱 필요한 시간` 존재·`한 시간` 0 / `SEARCH_SUGGESTION_KEYWORDS`·placeholder에 `파이썬` 0.
  * 총액: `apps/web/src`·`apps/api/src`(시드 포함) `시간당|시급|/ 시간|/시간|1시간당` 0 — 예외 허용어 `매 시간 \d+회`만. `12500`/`12,500` 코드 0, `policies.md`에 폐기 표기 존재. 카드·상세·요청서가 `총` 표기.
  * 디자인: `#D2F824`·`#1E5B45`·`#174837`·`#B45309`·`#E6F0EA`·`#FAFAF7`·`#F3F2EC`·`#E5E3DB`·`#14161A` 0(전 `apps/web/src`), `fontWeight: 800|900`·`font-weight: 800|900` 0, `data-theme="brutal"` 0, `bottom: "72px"`/`bottom: 72px` fixed 0, `--electric-chartreuse` 0, `globals.css`에 Calm v5 핵심 토큰(`#FBF9F4`·`#F5F3EC`·`#D8EE6F`·`#566500`·`#121316`·`1240px`·`64px`·`9999px`)과 Pretendard Variable 1순위 폰트 스택 존재.
  * 배지: `SEASON_BADGE_TIER_META` 이름 = `[메이트, 튜터, 프로, 펠로우, 마스터]`, 백분위 = `[활동 중, 상위 40%, 상위 15%, 상위 5%, 상위 1%]`, tierCode 1~5, 금속명 0(배지 UI·응답), Web3 7용어 0(`apps/web/src`).
  * 안전망: 무응답 시 자동 완료·자동 환불 경로 없음(서비스 단위 테스트), 정책 파라미터 env 변경 반응, `assertNoContactInfo` 적용.
  * 스토리지: `STORAGE_MODE=local`+production 부팅 거부, 화이트리스트·매직바이트·20MB/200MB, R2 실호출 0.
  * PII: 완료 증명 leaf·calldata·앵커 레코드 PII 0(`tests/integration/v5-pii-completion-anchor.spec.ts`).
- 통합 E2E `apps/api/test/v5-integration.e2e-spec.ts`: 검색(`자구`)→상세(총액)→요청서(총 지불 희망 금액)→채팅(연락처 필터)→제안·동의→예약·모의결제→ confirmed(방 active)→학습방 메시지·스레드·파일 업로드(local)·자료함 검색·다운로드 URL→시작 체크인→종료 체크인(최소경과)→양측 `정상 진행했어요`→완료(archived)·앵커 dry-run leaf→시즌 배지 새 명칭 조회.
- 보안 가드 `apps/api/test/v5-security-guards.e2e-spec.ts`: 비참여자 방 접근 403, 결제 전 첨부 403, archived/frozen 쓰기 409, 대기열 `ops.dispute_resolution` 없음 403, `PAYMENT_MODE=live` 차단 유지, `AI_PROVIDER_MODE=disabled` 외부 호출 0, `COMPLETION_ANCHOR_MODE=off` 기본(앵커 시도 0), production+STORAGE_MODE=local 부팅 거부.
- Playwright 신규(`tests/e2e/v5-*.spec.ts`, `playwright.config.ts`에 `STORAGE_MODE=local`·`COMPLETION_ANCHOR_MODE=off`·`PERSISTENCE_MODE=memory` env 명시): 홈/`/courses`/상세/요청서/튜터 프로필/`/rooms/[bookingId]`(+locked·archived)/`/my-classes`/`/bookings/[id]/checkout`/`/admin/safety`의 **360px 가로 오버플로 0·하단 고정 바 0(모바일 nav 1겹)**, 학습방 3탭·스레드·파일 카드·체크인 코드·원탭 확인·아카이브 읽기 전용, 배지 칩 새 명칭·모달 금지 용어 0.
- 문서: `docs/qa/v5-1-verification-report.md`(게이트별 실제 명령·종료코드·테스트 수, 정적 게이트 결과, 시나리오 결과), `docs/qa/v5-1-release-checklist.md`(사람이 할 일: PR 머지, R2 버킷·키 env 설정, Base Sepolia 배포·앵커 실행, Foundry/Playwright 설치, 정책 파라미터 env 확정값 입력, 미결 결정 5개).
- DoD: G1~G7 + db-schema + browser-e2e 전부 그린, 정적 게이트 0 위반, 모든 검증 PASS 또는 사유 기록.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
9. Definition of Done (전체)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- [ ] 기준선 `main@7ae22f5`(+PR #15 선행) 확인, 모든 PR이 그 위에서 파생·머지(사람)됨.
- [ ] V5-0 머지 전 V5-A~F 시작 0, V5-A~F PR 상호 파일 충돌 0(`git diff --stat`), 각 PR `owned_paths` 외 수정 0.
- [ ] 각 PR 게이트 G1~G7 실제 실행·종료코드 0, PG 관련 PR `db-schema` 그린, Playwright `browser-e2e` 그린(스킵·약화 0).
- [ ] V5-0: openapi↔컨트롤러 1:1(신규 active 전부 스텁 대응), Error enum↔errors.ts 1:1, generated 재생성, ports·policy·contact-filter·search-policy·DESIGN.md·screen-map·policies.md·.env.example.
- [ ] V5-A: Calm v5 토큰·폰트 스택·홈 C안 1단(우측 카드 0·H1 `전공자에게 배우는 딱 필요한 시간`)·상세 sticky 요약·하단 고정 바 0·800 0.
- [ ] V5-B: IME 차단·임계 score≥2·AND·동의어 정리·createdAt desc·예시 칩 6과목/파이썬 0·`/courses`·카드 `총 N원`·요청서 총액.
- [ ] V5-C: 체크인·3겹 안전망(자동 완료/환불 0)·노쇼·변경 양측 승인·연락처 필터·워시 가드·완료 앵커(off/dry-run, PII 0)·정책 파라미터(리터럴 0).
- [ ] V5-D: 학습방 상태 연동·3구획·스레드·자료함·기록·ObjectStoragePort(local+R2)·20MB/200MB·화이트리스트·매직바이트·서명 URL·production local 거부.
- [ ] V5-E: 5등급 명칭·백분위·tierCode 1~5 불변·금속명 0·Web3 용어 0·신뢰지표 분리·튜터 프로필 v5.
- [ ] V5-F: 튜터 센터·내 수업 총액·`매 시간 N회`·`학습방 가기`·800 0.
- [ ] V5-INT: 정적 게이트·통합 E2E·보안 가드·PII·Playwright 신규·검증 보고서·릴리스 체크리스트.
- [ ] 완료 보고서(아래 §11 템플릿)에 미실행·미검증·사람이 할 일·다음 액션 3개 이내.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
10. 막히면
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- 소유 밖 파일 수정이 필요하면 하지 말고 PR 본문·보고서에 "필요 파일·이유"를 적어 오케스트레이터/사람에게 넘긴다. 계약(openapi·타입) 변경이 필요하면 V5-INT로 이관 보고.
- 결정이 필요한 사안(미정 정책값·비용·계정·실결제·메인넷·R2 실키)은 멈추지 말고 안전 범위(제안 기본값은 local/test만)까지 진행한 뒤 보고서에 남긴다.
- 도구가 없어 못 한 검증(forge, Playwright Chromium, 로컬 Postgres)은 실패가 아니라 "미실행 + 사유 + 사람이 할 명령"으로 보고한다.
- PR #15가 아직 열려 있어 충돌하면 `git rebase origin/main` 후 `.env.example`·`package.json`은 추가분만 반영한다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
11. 완료 보고 템플릿 (오케스트레이터가 채워서 돌려줄 것)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
## 전공한시간 V5.1 오케스트레이션 완료 보고
### 1. 기준선·PR — 기준 SHA, V5-0 / V5-A~F / V5-INT PR 번호·URL·상태(open/merged), PR #15 처리
### 2. 게이트 실제 결과 — PR별·최종 main G1~G7 / db-schema / browser-e2e (명령·종료코드·테스트 수)
### 3. 소유권 감사 — 각 PR `git diff --stat` vs owned_paths, 병렬 트랙 충돌 0
### 4. 요구사항 6묶음 체크 — D-V51-1~6 각 항목 PASS/미실행·사유 (정적 게이트 결과 포함)
### 5. V5-INT 검증 — 정적 게이트·통합 E2E·보안 가드·PII·Playwright 신규 결과
### 6. 사람이 실행할 일 — R2 버킷·키 env, Base Sepolia 배포·앵커, 정책 파라미터 확정값, PR 머지
### 7. 미실행 · 미검증 · 위험
### 8. 미결 결정 (정책 파라미터·보존 기간·KaTeX 등)
### 9. 다음 액션 (3개 이내)
```

---
## Part 2. 고응집·저결합 위상 정렬 & 병렬 실행 그래프

### 2.0 실행 그래프

```
[Wave 1 · 순차]  V5-0 컨트랙트 동결 (openapi active + 501 스텁 + ports + policy + DESIGN.md + .env.example)
                        │
        ┌───────────────┼───────────────┬───────────────┬───────────────┬───────────────┐
        ▼               ▼               ▼               ▼               ▼               ▼
[Wave 2 · 병렬 6트랙 · 각자 워크트리, 파일 소유권 교집합 0]
     V5-A            V5-B            V5-C            V5-D            V5-E            V5-F
  디자인·홈·상세   검색·탐색·문구   안전망·체크인   학습방·R2      시즌 배지 명칭   튜터센터·내수업
        │               │               │               │               │               │
        └───────────────┴───────────────┼───────────────┴───────────────┴───────────────┘
                                        ▼
[Wave 3 · 순차]  V5-INT 통합 E2E · 보안 가드 · 정적 계약 게이트 · Playwright 신규 · 검증 보고서
```

- **의존 그래프**: `V5-0 → { V5-A, V5-B, V5-C, V5-D, V5-E, V5-F } → V5-INT`
- **위상 정렬 근거**: V5-0이 `openapi.yaml`·`api-operations.ts`·`api-client.ts`·`v5-types.ts`·`errors.ts`·`common/ports/**`·`common/policy/**`·`common/search/**`·`common/contact-filter/**`·`app.module.ts`·`package.json`·`.env.example`을 단일 소유로 동결하고, 새 모듈 스텁(safety/classroom 501 라우트)까지 만들어 두므로 Wave 2의 6트랙은 **서로의 파일을 import·수정하지 않고** 독립 브랜치에서 CI 그린을 낼 수 있다. Wave 3(V5-INT)만 전 트랙 결과를 가로질러 통합 검증한다.
- **교차 의존이 생길 수 있는 지점과 해소**:
  * 학습방 화면(D)이 체크인·완료 원탭(C)을 표시 → **HTTP 계약 + `v5-types.ts`**만 사용(서버 모듈 import 0).
  * 체크인 코드 노출·완료 확인은 room 레코드 응답(D)에 넣지 않고, C의 `GET /bookings/{id}/check-ins/status`·`GET /bookings/{id}/completion-status`를 웹이 직접 호출.
  * classroom 모듈(D)은 main에 이미 있는 `BookingService.requireParticipant`·`BookingService.getBookingDetail`·`CourseService.findById`만 주입(기존 공개 메서드 시그니처 불변을 V5-0이 문서화).
  * 연락처·계좌 필터는 V5-0의 `common/contact-filter/contact-filter.ts`를 C(협의방)·D(학습방 메시지·파일 note)가 공용 사용.
  * 시즌 배지 명칭은 V5-0의 `season-badge.types.ts`(name·percentileLabel·label)를 E가 사용.
  * 튜터 프로필(E)·수업 상세(A)는 E의 `SeasonBadgeChip` 컴포넌트(A의 `courses/[id]`가 import)를 제외하면 화면 파일이 겹치지 않는다 — A는 기존 `SeasonBadgeChip` import만 유지한다(컴포넌트 파일 수정 0).
  * 내 수업(F)의 `학습방 가기` 링크 → D의 라우트 `/rooms/[bookingId]`(V5-0 `v5.1-screen-map.md`에 라우트 확정).
- **머지 순서**: V5-0 PR 머지 → V5-A~F PR 6개는 **머지 순서 무관**(서로 다른 파일) → V5-INT PR. PR #15(open)는 V5-0 전에 머지하거나 V5-0이 rebase한다.

### 2.1 노드 요약

| 위상 | 노드 | 모드 | 선행 | 브랜치 | owned 경로 수 | 수용 기준 수 |
|---|---|---|---|---|---|---:|---:|
| 1 | **V5-0** `v5-0-contract-freeze` | 단독 순차 | main@7ae22f5 (+#15) | `kwakyun/v5-0-contract-freeze` | 38 | 11 |
| 2 | **V5-A** `v5-a-design-system-home` | 병렬 | V5-0 | `kwakyun/v5-a-design-system-home` | 19 | 9 |
| 2 | **V5-B** `v5-b-discovery-search-copy` | 병렬 | V5-0 | `kwakyun/v5-b-discovery-search-copy` | 13 | 9 |
| 2 | **V5-C** `v5-c-trust-safety-checkin` | 병렬 | V5-0 | `kwakyun/v5-c-trust-safety-checkin` | 16 | 10 |
| 2 | **V5-D** `v5-d-learning-room-storage` | 병렬 | V5-0 | `kwakyun/v5-d-learning-room-storage` | 10 | 9 |
| 2 | **V5-E** `v5-e-season-badge-naming` | 병렬 | V5-0 | `kwakyun/v5-e-season-badge-naming` | 10 | 8 |
| 2 | **V5-F** `v5-f-tutor-center-screens` | 병렬 | V5-0 | `kwakyun/v5-f-tutor-center-screens` | 3 | 5 |
| 3 | **V5-INT** `v5-int-integration-guards` | 단독 순차 | V5-A~F 머지 | `kwakyun/v5-int-integration-guards` | 10 | 12 |

### 2.2 파일 소유권 매트릭스 (병렬 6트랙 교집합 0 · 경로 단위 검증)

| 트랙 | owned_paths (이 경로만 수정) | 이번 작업에서 바꾸는 것 |
|---|---|---|
| **V5-0** (순차) | `agent/v5-1/**`, `packages/contracts/{openapi,events}.yaml`, `apps/api/src/common/{errors.ts,ports/**(신규 3+season-badge.types.ts),policy/**,search/**,contact-filter/**}`, `apps/api/src/modules/{safety,classroom}/{*.module.ts,*.controller.ts}`(501 스텁), `app.module.ts`, `in-memory-user.repository.ts`, `booking/booking.types.ts`(disputed union), `booking/pg-booking.repository.ts`(매핑 2줄만), `apps/web/src/lib/api/bookings.ts`(BookingStatus union만), `apps/web/src/lib/{api-client.ts,api/v5-types.ts,generated/api-operations.ts}`, `db/seeds/{dev,demo-pilot}.sql`, `docs/design/{DESIGN.md,v5.1-screen-map.md}`, `docs/decisions/policies.md`, `docs/architecture/{v5-contract-freeze,module-boundaries}.md`, `scripts/check-module-boundaries.mjs`, `.env.example`, `.gitignore`, `package.json`, `pnpm-lock.yaml`, `apps/api/package.json` | openapi 22 op active + 오류 14 + SeasonBadge 필드 + Booking.status `disputed` + `@aws-sdk` 2 deps + 포트/정책/검색정책/연락처필터 + DESIGN.md + 시드 카피 |
| **V5-A** | `globals.css`, `layout.tsx`, `page.tsx`, `courses/[id]/page.tsx`, `login·signup·schedule·recommendations·reviews/new/page.tsx`, 공용 컴포넌트 9파일(`auth-provider`·`availability-calendar`·`avatar`·`bottom-nav`·`freelancer-notice`·`navbar`·`page-transition`·`role-guard`·`verification-badges`), `packages/ui/**` | Calm v5 토큰·폰트 스택·필 버튼·모바일 다크 필 nav, 홈 C안 1단, 상세 sticky 요약(고정 바 제거), 800 0 |
| **V5-B** | `apps/api/src/modules/course/{course.service,courses.controller,courses.repository,pg-courses.repository}.ts`, `ai-studio/quota/ai-quota.service.ts`, `apps/web/src/app/courses/page.tsx`, `courses/_components/course-search-card.tsx`, `learning-requests/{new/page,page}.tsx`, `apps/web/src/lib/search/course-search.ts`, `tests/integration/{v4-search,v5-search-quality}.spec.ts`, `tests/e2e/discovery-and-search.spec.ts` | 검색 품질(IME·score≥2·AND·동의어·createdAt desc), 채널 6과목·파이썬 0, 카드 `총 N원`, 요청서 총액, '매 시간 N회' |
| **V5-C** | `apps/api/src/modules/safety/**`, `booking/**`, `negotiation/**`, `billing/**`, `admin/**`, `contracts/completion-anchor/**`, `db/migrations/0011_v5_1_checkin_safety.sql`, `apps/web/src/app/bookings/**`, `apps/web/src/app/admin/**`, `apps/web/src/lib/api/{bookings,admin}.ts`, `apps/api/test/v5-trust-safety.e2e-spec.ts`, `tests/integration/v5-{checkin-policy,completion-anchor}.spec.ts`, `docs/policies/checkin-and-no-show-policy.md`, `docs/operations/completion-anchor-runbook.md` | 체크인 6자리 코드·3겹 안전망·노쇼·변경 양측 승인·연락처 필터·워시 가드·`CompletionRegistry.sol`·대기열 API·`/admin/safety` |
| **V5-D** | `apps/api/src/modules/classroom/**`, `apps/api/src/common/storage/**`, `db/migrations/0012_v5_1_learning_room_storage.sql`, `apps/web/src/app/rooms/**`, `apps/web/src/app/chat/**`, `apps/web/src/lib/api/room.ts`, `apps/api/test/v5-learning-room.e2e-spec.ts`, `tests/integration/v5-{storage-adapter,room-guards}.spec.ts`, `docs/architecture/learning-room-and-storage.md` | classroom 모듈·ObjectStoragePort(local+R2)·업로드 가드·`/rooms/[bookingId]` 3구획·`/chat` 800 21곳 정리 |
| **V5-E** | `apps/api/src/modules/badge-ledger/**`, `apps/web/src/components/season-badge-chip.tsx`, `apps/web/src/app/tutors/[id]/page.tsx`, `apps/web/src/lib/api/badge-claim.ts`, `apps/api/test/{v4-badge-ledger,v4-final-integration}.e2e-spec.ts`, `tests/integration/{v4-badge-ledger,v5-badge-naming}.spec.ts`, `tests/e2e/tutor-profile-and-badge-ui.spec.ts`, `docs/policies/season-badge-policy-v3-naming.md` | 5등급 명칭·백분위·`tierName`/`percentileLabel` 응답, "기록 검증됨" 교체, 튜터 프로필 v5·총액·등급/지표 분리 |
| **V5-F** | `apps/web/src/app/tutor/**`, `my-classes/**`, `student/**` | 튜터 센터·내 수업 총액·`매 시간 N회`·`학습방 가기`→`/rooms/{bookingId}`·800 4곳 정리 |
| **V5-INT** (순차) | `packages/contracts/openapi.yaml`(최종 정합만), `generated/api-operations.ts`, `playwright.config.ts`, `tests/e2e/v5-*.spec.ts`, `apps/api/test/v5-{integration,security-guards}.e2e-spec.ts`, `tests/integration/v5-{contract-gates,pii-completion-anchor}.spec.ts`, `docs/qa/v5-1-{verification-report,release-checklist}.md` | 정적 계약 게이트·통합 E2E·보안 가드·PII·Playwright 신규(360px 등)·검증 보고서 |

### 2.3 겹쳐 보이지만 안 겹치는 쌍 (검증 메모)

| 쌍 | 겹쳐 보이는 이유 | 실제 |
|---|---|---|
| V5-A ↔ V5-E | `apps/web/src/components/**` 안의 `season-badge-chip.tsx` | A는 공용 컴포넌트 **9개 파일을 명시 열거**(chip 제외), E는 `season-badge-chip.tsx` 단독 → 교집합 0 |
| V5-E ↔ V5-F | `tutor` vs `tutors` | `apps/web/src/app/tutor/**`(F, 튜터 센터) vs `apps/web/src/app/tutors/[id]/page.tsx`(E, 공개 프로필) → 다른 디렉터리, 교집합 0 |
| V5-A ↔ V5-B | `courses/[id]/page.tsx` vs `courses/page.tsx`·`courses/_components/**` | 상세(A) / 목록·카드(B) 분리, 교집합 0 |
| V5-A ↔ V5-D | 상세의 `SeasonBadgeChip` import | A는 import만(수정 0), E가 컴포넌트 수정. A↔D 파일 교집합 0 |
| V5-C ↔ V5-D | 체크인 UI가 학습방 `#수업-기록`에 보임 | API는 C(`safety`), 화면은 D(`rooms`). D는 `v5-types.ts` 타입 + HTTP 호출만(코드 import 0) → 파일 교집합 0 |
| V5-B ↔ V5-C | 검색·요청서와 결제·예약 | B는 `course/**`·`learning-requests/**`, C는 `booking/negotiation/billing/admin/**` → 교집합 0 |
| 공용 파일 | openapi·generated·api-client·errors·ports·policy·app.module·package.json·.env.example | **V5-0 단일 소유**. 병렬 6트랙은 수정 0 (V5-INT만 최종 정합) |

### 2.4 트랙별 YAML 명세

> 아래 `yaml` 블록 **9개**(실행 그래프 1 + 트랙 8)는 전부 `yaml.safe_load`로 파싱 검증했고, V5-0이 첫 PR에서 `agent/v5-1/` 아래에 파일명 그대로 커밋한다.
> 파일명: `orchestrator.yaml`, `v5-0-contract-freeze.yaml`, `v5-a-design-system-home.yaml`, `v5-b-discovery-search-copy.yaml`, `v5-c-trust-safety-checkin.yaml`, `v5-d-learning-room-storage.yaml`, `v5-e-season-badge-naming.yaml`, `v5-f-tutor-center-screens.yaml`, `v5-int-integration-guards.yaml`.

#### 2.4.1 V5.1 실행 그래프 — `agent/v5-1/orchestrator.yaml`

```yaml
spec: v5-1-orchestration-graph
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
baseline_note: '2026-12-26 16:16 KST PR #14 머지. PR #10·#11·#12 머지 완료, PR #13·#14 머지 완료, PR #15 open(.env.example·package.json·ci.yml·scripts/run-seed.mjs 수정) → V5-0이 rebase 선행.'
nodes:
- id: V5-0
  track: v5-0-contract-freeze
  mode: sequential
  depends_on: []
  branch: kwakyun/v5-0-contract-freeze
- id: V5-A
  track: v5-a-design-system-home
  mode: parallel
  depends_on:
  - V5-0
  branch: kwakyun/v5-a-design-system-home
- id: V5-B
  track: v5-b-discovery-search-copy
  mode: parallel
  depends_on:
  - V5-0
  branch: kwakyun/v5-b-discovery-search-copy
- id: V5-C
  track: v5-c-trust-safety-checkin
  mode: parallel
  depends_on:
  - V5-0
  branch: kwakyun/v5-c-trust-safety-checkin
- id: V5-D
  track: v5-d-learning-room-storage
  mode: parallel
  depends_on:
  - V5-0
  branch: kwakyun/v5-d-learning-room-storage
- id: V5-E
  track: v5-e-season-badge-naming
  mode: parallel
  depends_on:
  - V5-0
  branch: kwakyun/v5-e-season-badge-naming
- id: V5-F
  track: v5-f-tutor-center-screens
  mode: parallel
  depends_on:
  - V5-0
  branch: kwakyun/v5-f-tutor-center-screens
- id: V5-INT
  track: v5-int-integration-guards
  mode: sequential
  depends_on:
  - V5-A
  - V5-B
  - V5-C
  - V5-D
  - V5-E
  - V5-F
  branch: kwakyun/v5-int-integration-guards
edges:
- - V5-0
  - V5-A
- - V5-0
  - V5-B
- - V5-0
  - V5-C
- - V5-0
  - V5-D
- - V5-0
  - V5-E
- - V5-0
  - V5-F
- - V5-A
  - V5-INT
- - V5-B
  - V5-INT
- - V5-C
  - V5-INT
- - V5-D
  - V5-INT
- - V5-E
  - V5-INT
- - V5-F
  - V5-INT
parallel_groups:
- wave: 1
  nodes:
  - V5-0
  mode: sequential
- wave: 2
  nodes:
  - V5-A
  - V5-B
  - V5-C
  - V5-D
  - V5-E
  - V5-F
  mode: parallel
  worktree_each: true
  ownership_overlap_required: 0
- wave: 3
  nodes:
  - V5-INT
  mode: sequential
rules:
- PR 하나 = 트랙 하나. 머지는 리포 소유자(사람)만 한다.
- 병렬 트랙은 openapi.yaml·api-operations.ts·api-client.ts·v5-types.ts를 수정하지 않는다 (V5-0 동결).
- 소유 밖 파일이 필요하면 수정하지 말고 PR 본문·보고서에 필요 파일·이유를 기록한다.
- 각 트랙 PR 전 git diff --stat으로 owned_paths 외 수정 0을 확인한다.
```

#### 2.4.2 V5-0 — `agent/v5-1/v5-0-contract-freeze.yaml`

```yaml
spec: v5-1-track
track_id: V5-0
name: v5-0-contract-freeze
mode: sequential
depends_on: []
branch: kwakyun/v5-0-contract-freeze
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: V5-A~F 6트랙이 서로 부딪히지 않도록 계약(OpenAPI·오류 코드·포트·타입)·501 스텁 라우트·정책 파라미터 레지스트리·검색/연락처 필터 유틸·DESIGN.md(Calm v5)·화면 라우트 맵·.env.example·시드 카피를 먼저 동결한다. 도메인 로직 변경 0.
requirements_refs:
- D-V51-1
- D-V51-2
- D-V51-3
- D-V51-4
- D-V51-5
- D-V51-6
- D-V51-7
owned_paths:
- agent/v5-1/**
- packages/contracts/openapi.yaml
- packages/contracts/events.yaml
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/index.ts
- apps/api/src/common/ports/object-storage.port.ts
- apps/api/src/common/ports/completion-anchor.port.ts
- apps/api/src/common/ports/checkin.types.ts
- apps/api/src/common/ports/season-badge.types.ts
- apps/api/src/common/policy/policy-params.ts
- apps/api/src/common/search/query-normalizer.ts
- apps/api/src/common/search/search-policy.ts
- apps/api/src/common/contact-filter/contact-filter.ts
- apps/api/src/modules/safety/safety.module.ts
- apps/api/src/modules/safety/safety.controller.ts
- apps/api/src/modules/classroom/classroom.module.ts
- apps/api/src/modules/classroom/classroom.controller.ts
- apps/api/src/app.module.ts
- apps/api/src/modules/auth/in-memory-user.repository.ts
- apps/api/src/modules/booking/booking.types.ts
- apps/api/src/modules/booking/pg-booking.repository.ts
- apps/web/src/lib/api/bookings.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/web/src/lib/generated/api-operations.ts
- db/seeds/dev.sql
- db/seeds/demo-pilot.sql
- docs/design/DESIGN.md
- docs/design/v5.1-screen-map.md
- docs/decisions/policies.md
- docs/architecture/v5-contract-freeze.md
- docs/architecture/module-boundaries.md
- scripts/check-module-boundaries.mjs
- .env.example
- .gitignore
- package.json
- pnpm-lock.yaml
- apps/api/package.json
forbidden_paths:
- apps/web/src/app/** (화면 코드)
- apps/api/src/modules/*/** (safety·classroom의 module.ts·controller.ts 스텁, booking.types.ts의 disputed union, pg-booking 매핑 2줄 예외)
- db/migrations/0001*.sql ~ 0010*.sql
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 기존 테스트의 단언 변경(신규 게이트 테스트 추가 제외)
api_contract:
  new_active_operations:
  - POST /bookings/{id}/check-ins
  - GET /bookings/{id}/check-ins/status
  - POST /sessions/{id}/completion-confirmations
  - GET /bookings/{id}/completion-status
  - POST /bookings/{id}/change-requests
  - GET /bookings/{id}/change-requests
  - POST /bookings/{id}/change-requests/{requestId}/decision
  - GET /admin/safety-queue
  - POST /admin/safety-queue/{id}/resolve
  - GET /bookings/{id}/room
  - GET /rooms/{roomId}/messages
  - POST /rooms/{roomId}/messages
  - DELETE /rooms/{roomId}/messages/{messageId}
  - POST /rooms/{roomId}/messages/{messageId}/reactions
  - GET /rooms/{roomId}/files
  - POST /rooms/{roomId}/files
  - GET /rooms/{roomId}/files/{fileId}/download-url
  - DELETE /rooms/{roomId}/files/{fileId}
  - GET /rooms/{roomId}/records
  - PUT /rooms/{roomId}/records/checklist
  - POST /rooms/{roomId}/records/pins
  - DELETE /rooms/{roomId}/records/pins/{pinId}
  schema_changes:
  - 'SeasonBadge: tierName·percentileLabel 추가, tierLabel 설명 갱신 (enum 키·onChainTierCode 불변)'
  - Booking.status enum에 disputed 추가 (기존 4값 + disputed; PG booking_status에 DISPUTED 이미 존재 — TS union·pg 매핑 2줄 보완)
  - Course.askingPrice 설명을 '총 수업료(총액, KRW)'로 갱신
  - Error.code enum에 신규 14개 추가 (errors.ts HTTP_STATUS_BY_CODE와 1:1)
  new_error_codes:
    CHECKIN_CODE_INVALID: 400
    CHECKIN_WINDOW_CLOSED: 409
    CHECKIN_ALREADY_RECORDED: 409
    CHECKIN_TOO_EARLY: 409
    CONTACT_INFO_BLOCKED: 422
    ROOM_LOCKED: 403
    ROOM_ARCHIVED: 409
    ROOM_FROZEN: 409
    FILE_TOO_LARGE: 413
    ROOM_STORAGE_QUOTA_EXCEEDED: 413
    UNSUPPORTED_FILE_TYPE: 415
    FILE_TYPE_MISMATCH: 415
    MATCHING_RESTRICTED: 409
    CHANGE_REQUEST_NOT_PENDING: 409
  stub_controllers:
  - apps/api/src/modules/safety/safety.controller.ts — 22개 중 safety 9개 경로 모두 NotImplementedException(501) 스텁
  - apps/api/src/modules/classroom/classroom.controller.ts — classroom 13개 경로 모두 NotImplementedException(501) 스텁
type_contract:
- apps/api/src/common/ports/object-storage.port.ts — ObjectStoragePort, OBJECT_STORAGE 토큰, StorageMode local|r2, DEFAULT_MAX_FILE_BYTES=20971520, DEFAULT_MAX_ROOM_BYTES=209715200, DEFAULT_SIGNED_URL_TTL_SECONDS=300
- apps/api/src/common/ports/completion-anchor.port.ts — CompletionAnchorPort, CompletionAnchorReceipt, computePseudoId, COMPLETION_ANCHOR 토큰, BASE_SEPOLIA_CHAIN_ID=84532 (메인넷 거부)
- apps/api/src/common/ports/checkin.types.ts — CheckInKind, CompletionDecision, CheckInRecord, CheckInPhaseView, CheckInStatusView, CompletionStatusView, BookingChangeRequest, SafetyQueueItem
- apps/api/src/common/ports/season-badge.types.ts — name(메이트/튜터/프로/펠로우/마스터), percentileLabel(활동 중/상위 40%/상위 15%/상위 5%/상위 1%), label 결합, SEASON_BADGE_NAMES
- apps/api/src/common/policy/policy-params.ts — getPolicyParams(env?) 레지스트리(§D-V51-7 env 목록), local/test 제안 기본값, staging/production 미설정 시 throw
- apps/api/src/common/search/query-normalizer.ts — 회귀→[회귀분석,통계], 파이썬→[python] (역방향 대칭)
- apps/api/src/common/search/search-policy.ts — SEARCH_MIN_SCORE=2, SEARCH_SUBJECT_FIELDS=[title, subjectName, customTopic]
- apps/api/src/common/contact-filter/contact-filter.ts — detectContactInfo(text), assertNoContactInfo(text)
- apps/web/src/lib/api/v5-types.ts — 신규 API 요청·응답 DTO의 웹 타입 동결본
acceptance_criteria:
- AC-0-1 openapi active operation ↔ NestJS 컨트롤러 라우트 1:1 (pnpm contracts:check 그린)
- AC-0-2 errors.ts HTTP_STATUS_BY_CODE 키 ↔ openapi Error.code enum 1:1
- AC-0-3 pnpm contracts:generate 실행 후 generated/api-operations.ts에 신규 22개 operation 키 존재
- AC-0-4 docs/design/DESIGN.md에 Calm v5 토큰·컴포넌트·금지 목록이 §3 D-V51-1과 일치하게 동결
- AC-0-5 docs/design/v5.1-screen-map.md에 화면→라우트→트랙→Stitch 폴더 매핑 기재(/rooms/[bookingId] 포함)
- AC-0-6 docs/decisions/policies.md에 시간당 12,500원 하한 폐기 표기 + POLICY_MIN_TOTAL_PRICE_KRW 제안(미정) 행 + 신규 정책 파라미터 행
- AC-0-7 .env.example에 신규 env 전부 스텁(실키 0), .gitignore에 var/room-storage/ 추가
- AC-0-8 db/seeds/*.sql·in-memory-user.repository.ts에 선배·후배 0건, 시드 운영자에 ops.dispute_resolution 추가
- AC-0-9 apps/api/package.json에 @aws-sdk/client-s3·@aws-sdk/s3-request-presigner만 추가(그 외 신규 의존성 0)
- AC-0-10 기존 테스트 전부 통과 유지(단언 약화 0), 도메인 로직 변경 0
- AC-0-11 BookingStatus(TS·웹)에 disputed 포함 5값, pg-booking 매핑 toPg('disputed'→'DISPUTED')·fromPg('DISPUTED'→'disputed') 반영, 기존 4값 동작 불변
test_commands:
- pnpm install --frozen-lockfile
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm db:migrate && pnpm db:migrate && pnpm db:seed && pnpm test:pg
- pnpm exec playwright install chromium && pnpm test:e2e
handoff: safety 9경로는 V5-C가, classroom 13경로는 V5-D가 스텁 본문을 교체한다. safety/classroom의 *.module.ts는 V5-0 뼈대를 각 트랙이 확장한다.
```

#### 2.4.3 V5-A — `agent/v5-1/v5-a-design-system-home.yaml`

```yaml
spec: v5-1-track
track_id: V5-A
name: v5-a-design-system-home
mode: parallel
depends_on:
- V5-0
branch: kwakyun/v5-a-design-system-home
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: Calm v5 디자인 토큰·공용 컴포넌트를 globals.css·packages/ui에 적용하고, 홈 C안 1단 풀와이드 히어로와 수업 상세 v5.1(우측 320px sticky 요약 카드, 하단 고정 바 제거)을 구현한다.
requirements_refs:
- D-V51-1
- D-V51-2
- D-V51-3
owned_paths:
- apps/web/src/app/globals.css
- apps/web/src/app/layout.tsx
- apps/web/src/app/page.tsx
- apps/web/src/app/courses/[id]/page.tsx
- apps/web/src/app/login/page.tsx
- apps/web/src/app/signup/page.tsx
- apps/web/src/app/schedule/page.tsx
- apps/web/src/app/recommendations/page.tsx
- apps/web/src/app/reviews/new/page.tsx
- apps/web/src/components/auth-provider.tsx
- apps/web/src/components/availability-calendar.tsx
- apps/web/src/components/avatar.tsx
- apps/web/src/components/bottom-nav.tsx
- apps/web/src/components/freelancer-notice.tsx
- apps/web/src/components/navbar.tsx
- apps/web/src/components/page-transition.tsx
- apps/web/src/components/role-guard.tsx
- apps/web/src/components/verification-badges.tsx
- packages/ui/**
forbidden_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/**
- apps/api/src/common/policy/**
- apps/api/src/common/search/**
- apps/api/src/common/contact-filter/**
- apps/api/src/app.module.ts
- .env.example
- package.json
- pnpm-lock.yaml
- apps/api/package.json
- db/migrations/0001*.sql ~ 0010*.sql (기존 마이그레이션)
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 다른 병렬 트랙의 owned_paths 전체
- apps/web/src/components/season-badge-chip.tsx
- apps/web/src/app/tutors/**
- apps/web/src/app/courses/page.tsx
- apps/web/src/app/courses/_components/**
- apps/web/src/app/learning-requests/**
- apps/web/src/app/tutor/**
- apps/web/src/app/my-classes/**
- apps/web/src/app/student/**
- apps/web/src/app/chat/**
- apps/web/src/app/bookings/**
- apps/web/src/app/admin/**
- apps/web/src/app/rooms/**
- apps/web/src/lib/search/**
api_contract:
  operations_used:
  - GET /courses
  - GET /courses/{id}
  - GET /tutors/{id}/season-badges (SeasonBadgeChip 컴포넌트 경유)
  - GET /tutors/{id}/activity-summary
  - 제안가 제출은 기존 상세 페이지 흐름 유지
  notes: 상세 페이지는 기존 API 호출·파라미터 흐름을 유지하고 레이아웃·문구·디자인만 바꾼다. 새 API 호출이 필요하면 V5-0이 generated에 넣은 키만 사용한다.
type_contract:
- 'globals.css :root 변수명 유지 + Calm v5 값 재매핑 (--bg #FBF9F4, --surface #FFFFFF, --surface-subtle #F5F3EC, --ink #121316, --ink-2 #2A2D32, --ink-3 #525965, --line #E8E6DF, --line-strong #D5D3CC, --brand #121316, --brand-hover #2A2D32, --brand-soft #D8EE6F, --accent #566500, --max-width 1240px)'
- '--font-sans: "Pretendard Variable", "Pretendard", "Plus Jakarta Sans", "Noto Sans KR", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", Roboto, sans-serif'
- '라운드 10/16/24/32/9999px, 버튼·입력·칩 필(9999px), 그림자 xs/sm/md/lg, 포커스 outline 2px solid #121316 offset 2px'
- --electric-chartreuse 토큰 삭제, --tone-chartreuse-* 등 형광 잔재 제거
- '상세 페이지 우측 요약 카드: 320px, 24px 라운드, position: sticky; top: 80px (모바일은 본문 안 1회, 고정 없음)'
acceptance_criteria:
- AC-A1 globals.css에 Calm v5 핵심 토큰(#FBF9F4·#F5F3EC·#D8EE6F·#566500·#121316·1240px·64px·9999px)과 Pretendard Variable 1순위 폰트 스택 존재
- 'AC-A2 홈 히어로: 우측 featuredCourse 카드/aside 없음(1단 풀와이드), H1 정확히 ''전공자에게 배우는 딱 필요한 시간'', ''한 시간'' 0건'
- AC-A3 홈 전공 칩 6개 = 공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학, 파이썬 0건
- AC-A4 최근 등록된 전공 수업이 createdAt desc 정렬 6개
- 'AC-A5 courses/[id] 하단 고정 바(position: fixed; bottom: 72px) 0건, 우측 320px sticky 요약 카드 존재, 모바일 고정 없음'
- 'AC-A6 소유 파일에 #D2F824·#1E5B45·#174837·#B45309·#E6F0EA·#FAFAF7·#F3F2EC·#E5E3DB·#14161A 0건, fontWeight 800/900 0건, data-theme=brutal 0건'
- AC-A7 선배·후배 0건 (layout.tsx 메타 설명·page.tsx·courses/[id] 버튼/추천 대상)
- AC-A8 모바일 플로팅 nav = 다크 차콜 필 1겹(1024px 이상 숨김), 그 위 두 번째 고정 바 0건, 360px 홈 가로 오버플로 0
- 'AC-A9 기존 접근성 이름 유지: heading ''최근 등록된 전공 수업''·''이런 걸 배워요''·H1 level 1, Playwright 기존 4종 그린'
test_commands:
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm test:e2e
handoff: V5-INT가 정적 게이트(토큰·hex·800·고정 바)와 360px 신규 Playwright로 검증한다.
```

#### 2.4.4 V5-B — `agent/v5-1/v5-b-discovery-search-copy.yaml`

```yaml
spec: v5-1-track
track_id: V5-B
name: v5-b-discovery-search-copy
mode: parallel
depends_on:
- V5-0
branch: kwakyun/v5-b-discovery-search-copy
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: 검색 품질 버그(IME 중간검색·파이썬 하드코딩·회귀 동의어·score>0 남발·q 없음 id순)를 API·웹 양쪽에서 고치고, /courses·수업 카드·학습 요청서를 Stitch v5와 총액 원칙에 맞춘다.
requirements_refs:
- D-V51-2
- D-V51-3
owned_paths:
- apps/api/src/modules/course/course.service.ts
- apps/api/src/modules/course/courses.controller.ts
- apps/api/src/modules/course/courses.repository.ts
- apps/api/src/modules/course/pg-courses.repository.ts
- apps/api/src/modules/ai-studio/quota/ai-quota.service.ts
- apps/web/src/app/courses/page.tsx
- apps/web/src/app/courses/_components/course-search-card.tsx
- apps/web/src/app/learning-requests/new/page.tsx
- apps/web/src/app/learning-requests/page.tsx
- apps/web/src/lib/search/course-search.ts
- tests/integration/v4-search.spec.ts
- tests/integration/v5-search-quality.spec.ts
- tests/e2e/discovery-and-search.spec.ts
forbidden_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/**
- apps/api/src/common/policy/**
- apps/api/src/common/search/**
- apps/api/src/common/contact-filter/**
- apps/api/src/app.module.ts
- .env.example
- package.json
- pnpm-lock.yaml
- apps/api/package.json
- db/migrations/0001*.sql ~ 0010*.sql (기존 마이그레이션)
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 다른 병렬 트랙의 owned_paths 전체
- apps/api/src/modules/course/course.types.ts
- apps/api/src/modules/course/course.module.ts
- apps/api/src/modules/course/courses.repository.port.ts
- apps/web/src/app/courses/[id]/page.tsx
- apps/web/src/app/page.tsx
- apps/web/src/app/globals.css
api_contract:
  operations_used:
  - GET /courses (q·category·classFormat·campusId·정렬)
  - GET /learning-requests
  - POST /learning-requests
  behavior_changes:
  - 'q 존재 시: 정규화 → 동의어 확장 → 모든 토큰 AND + 최소 1토큰은 title/subjectName/customTopic 매칭 + score >= SEARCH_MIN_SCORE(2)'
  - 'q 없음·빈 문자열: createdAt desc 정렬'
  - q=수학 → 공업수학 계열 1건(파이썬 0건), q=회귀 → 파이썬 0건, q=수 → 0건, q=자구 → 자료구조 노출
  - 인메모리(courses.repository.ts)와 PG(pg-courses.repository.ts) 동일 동작
type_contract:
- apps/web/src/lib/search/course-search.ts — SEARCH_SUGGESTION_KEYWORDS에서 파이썬 제거, 예시는 6과목(공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학) 기반
- '수업 카드 가격: ''{askingPrice}원'' + ''총'' 표기 (시간 단가 금지), tabular numerals'
- '학습 요청서: totalBudgetAmount 단일 필드 유지, 프리셋 3만/5만/10만/직접 입력, 1만 원 미만 안내(제출 차단 아님)'
acceptance_criteria:
- AC-B1 /courses 페이지에 IME 조합 중 자동검색 차단(onCompositionStart/End), 디바운스 350~400ms, 2글자 이상 또는 제출 시 검색
- AC-B2 SEARCH_SUGGESTION_KEYWORDS·placeholder·예시 칩에 '파이썬' 0건, 검색어가 있는 동안 예시 칩 줄 숨김
- 'AC-B3 query-normalizer 소비: 회귀 검색 시 파이썬 0건, 수학 검색 시 공업수학 계열만(파이썬 0), ''수'' 0건, 없는 키워드 0건 + 학습 요청서 남기기 CTA'
- AC-B4 q 없음 결과가 createdAt 내림차순
- 'AC-B5 수업 카드: ''총 N원'' 표기, ''/시간''·''시간당'' 0건, 2×2 정보 블록·계열/형식 칩·재학 인증 배지'
- 'AC-B6 /courses 접근성 이름 유지: heading ''전공 수업 검색'', searchbox aria-label ''수업 키워드 검색'', form role=search + submit, ''필터 초기화'' 버튼, 빈 상태 heading ''조건에 맞는 수업이 없어요'' + link ''학습 요청서 남기기'' href=/learning-requests/new'
- 'AC-B7 학습 요청서 화면: ''총 지불 희망 금액'' 단일 필드, 프리셋 3만·5만·10만·직접 입력, 1만 원 미만 안내 + 제출 가능, 선배·후배 0건'
- AC-B8 소유 파일에 시간당·시급·/시간·1시간당 0건(비가격 문구는 '매 시간 N회'), fontWeight 800 0건, v4 hex 0건
- AC-B9 v5-search-quality.spec.ts 신규 통과 + v4-search.spec.ts 갱신 통과 + Playwright discovery-and-search.spec.ts 그린
test_commands:
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm test:e2e
handoff: V5-INT가 정적 게이트(파이썬 0·단가 표현 0·선배 0)와 검색 시나리오 Playwright로 검증한다.
```

#### 2.4.5 V5-C — `agent/v5-1/v5-c-trust-safety-checkin.yaml`

```yaml
spec: v5-1-track
track_id: V5-C
name: v5-c-trust-safety-checkin
mode: parallel
depends_on:
- V5-0
branch: kwakyun/v5-c-trust-safety-checkin
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: 체크인(시작/종료 6자리 코드)·3겹 안전망·노쇼 규칙·악용 방어 5가지·Base L2 하이브리드 완료 증명을 safety 모듈·booking/negotiation/billing 확장·DB·화면·문서로 구현한다.
requirements_refs:
- D-V51-5
- D-V51-7
owned_paths:
- apps/api/src/modules/safety/**
- apps/api/src/modules/booking/**
- apps/api/src/modules/negotiation/**
- apps/api/src/modules/billing/**
- apps/api/src/modules/admin/**
- contracts/completion-anchor/**
- db/migrations/0011_v5_1_checkin_safety.sql
- apps/web/src/app/bookings/**
- apps/web/src/app/admin/**
- apps/web/src/lib/api/bookings.ts
- apps/web/src/lib/api/admin.ts
- apps/api/test/v5-trust-safety.e2e-spec.ts
- tests/integration/v5-checkin-policy.spec.ts
- tests/integration/v5-completion-anchor.spec.ts
- docs/policies/checkin-and-no-show-policy.md
- docs/operations/completion-anchor-runbook.md
forbidden_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/**
- apps/api/src/common/policy/**
- apps/api/src/common/search/**
- apps/api/src/common/contact-filter/**
- apps/api/src/app.module.ts
- .env.example
- package.json
- pnpm-lock.yaml
- apps/api/package.json
- db/migrations/0001*.sql ~ 0010*.sql (기존 마이그레이션)
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 다른 병렬 트랙의 owned_paths 전체
- apps/web/src/app/rooms/**
- apps/web/src/app/chat/**
- apps/api/src/modules/classroom/**
- apps/api/src/common/storage/**
- apps/api/src/common/ports/**
- BookingStatus의 disputed를 제거하거나 기존 4값을 바꾸는 변경(disputed 포함 5값 유지)
- contracts/season-anchor/**, contracts/season-sbt/**
- apps/web/src/components/**
api_contract:
  operations_implemented:
  - POST /bookings/{id}/check-ins
  - GET /bookings/{id}/check-ins/status
  - POST /sessions/{id}/completion-confirmations
  - GET /bookings/{id}/completion-status
  - POST /bookings/{id}/change-requests
  - GET /bookings/{id}/change-requests
  - POST /bookings/{id}/change-requests/{requestId}/decision
  - GET /admin/safety-queue
  - POST /admin/safety-queue/{id}/resolve
  operations_untouched:
  - 기존 booking/negotiation/billing/admin 컨트롤러의 기존 경로·응답 형태는 바꾸지 않는다
  authorization:
  - '체크인·완료 확인·변경 요청: 해당 booking 참여자만 (BookingService.requireParticipant)'
  - '관리자 대기열: @RequireOperatorPermission(''ops.dispute_resolution'') + 감사 로그'
  errors:
  - CHECKIN_CODE_INVALID 400 / CHECKIN_WINDOW_CLOSED 409 / CHECKIN_ALREADY_RECORDED 409 / CHECKIN_TOO_EARLY 409
  - CONTACT_INFO_BLOCKED 422 / MATCHING_RESTRICTED 409 / CHANGE_REQUEST_NOT_PENDING 409 / FORBIDDEN 403
type_contract:
- 'getPolicyParams()에서만 정책 수치를 읽는다: POLICY_CHECKIN_MIN_ELAPSED_MIN, POLICY_CHECKIN_REMINDER_BEFORE_MIN, POLICY_CHECKIN_REMINDER_AFTER_MIN, POLICY_TUTOR_NOSHOW_GRACE_MIN, POLICY_DEPOSIT_RATE_PERCENT, POLICY_POST_CONFIRM_WINDOW_HOURS, POLICY_DISPUTE_GRACE_HOURS, POLICY_CANCEL_FREE_HOURS_BEFORE, POLICY_NOSHOW_STRIKE_LADDER, POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON, POLICY_MIN_TOTAL_PRICE_KRW(미정·강제 금지)'
- 'contact-filter: assertNoContactInfo(text) → 협의방 메시지·프로필 제안 메시지 차단'
- 'completion leaf: keccak256(utf8(''cmt-completion-v1|'' + bookingId + ''|'' + decidedAtIso + ''|'' + learnerPseudoId + ''|'' + tutorPseudoId)), pseudoId = keccak256(utf8(''cmt-pseudo-v1|'' + pepper + ''|'' + userId))'
- CompletionAnchorPort only (off|dry-run|base-sepolia, chainId 84532 — 메인넷 8453 거부)
- X-Device-Id 헤더(있으면 해시 저장) + IP 해시 + 동일 쌍 상한 → 워시 가드
acceptance_criteria:
- 'AC-C1 체크인: 시작·종료 6자리 코드(해시 저장, 참여자·창 안·미사용 시에만 노출), 종료 최소 경과(기본 45분) 미달 거부, 중복·코드 불일치·창 밖 오류 코드 정확; 이의·노쇼 신고 시 BookingService.markDisputed(confirmed|completed→disputed), 운영 해결 시 completed|canceled 전이'
- 'AC-C2 3겹 안전망: 알림 레코드(시작 5분 전·직후 10분) 생성, 사후 상호 원탭 24h 창, 무응답·엇갈림 시 safety_queue 이관, 자동 완료·자동 환불 코드 0건'
- 'AC-C3 튜터 노쇼: 시작 15분 경과+체크인 없음 → 100% 전액 환불(refundEscrow) + strike 1/2/3 단계 기록; 학습자 노쇼: POLICY_DEPOSIT_RATE_PERCENT 비율 튜터 보상·나머지 환불(중복 몰수 0)'
- AC-C4 일정·장소 변경은 상대방 approve 시에만 booking에 반영, 요청자 본인 결정 403, pending 아닌 요청 409
- 'AC-C5 연락처·계좌 필터: 결제 전 협의방 메시지 차단(422 CONTACT_INFO_BLOCKED), 학습 요청서/채팅 경고 문구'
- 'AC-C6 워시 가드: 동일 X-Device-Id/IP/동일 쌍 상한 초과 시 MATCHING_RESTRICTED + safety_queue 기록'
- 'AC-C7 완료 증명: 양측 positive일 때만 leaf 생성·앵커 시도; off 기본(앵커 0), dry-run은 calldata만(네트워크 0); leaf·calldata·DB에 PII 0; CompletionRegistry.sol Foundry 테스트(forge 있으면 실행, 없으면 미실행 사유 기록)'
- AC-C8 정책 파라미터 env 변경 반응 테스트 통과(20→30% 변경 시 계산 변화), 소유 코드에 정책 숫자 리터럴 0건, 12500 리터럴 0건
- 'AC-C9 웹 bookings·admin 화면: 총액 문구, 800 정리(bookings 6곳·admin 16곳), admin/safety 대기열 화면(목록·해결), 기존 모의결제 Playwright 그린'
- AC-C10 db:migrate 2회 멱등 + test:pg 그린(인메모리·PG 동일 동작)
test_commands:
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm db:migrate && pnpm db:migrate && pnpm db:seed && pnpm test:pg
- pnpm test:e2e
- (선택, forge 존재 시) cd contracts/completion-anchor && forge test
handoff: V5-D의 /rooms/[bookingId] 화면이 이 트랙의 HTTP 응답(check-ins/status, completion-status, POST check-ins, completion-confirmations)을 표시·호출한다. V5-INT가 통합 E2E·보안 가드로 검증한다.
```

#### 2.4.6 V5-D — `agent/v5-1/v5-d-learning-room-storage.yaml`

```yaml
spec: v5-1-track
track_id: V5-D
name: v5-d-learning-room-storage
mode: parallel
depends_on:
- V5-0
branch: kwakyun/v5-d-learning-room-storage
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: 슬랙형 1:1 학습방(classroom 모듈, 3구획, 스레드·자료함·수업기록)과 ObjectStoragePort(local dev + Cloudflare R2 S3 호환) 어댑터, 업로드 보안 가드, /rooms/[bookingId] 화면을 구현한다.
requirements_refs:
- D-V51-6
- D-V51-7
owned_paths:
- apps/api/src/modules/classroom/**
- apps/api/src/common/storage/**
- db/migrations/0012_v5_1_learning_room_storage.sql
- apps/web/src/app/rooms/**
- apps/web/src/app/chat/**
- apps/web/src/lib/api/room.ts
- apps/api/test/v5-learning-room.e2e-spec.ts
- tests/integration/v5-storage-adapter.spec.ts
- tests/integration/v5-room-guards.spec.ts
- docs/architecture/learning-room-and-storage.md
forbidden_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/**
- apps/api/src/common/policy/**
- apps/api/src/common/search/**
- apps/api/src/common/contact-filter/**
- apps/api/src/app.module.ts
- .env.example
- package.json
- pnpm-lock.yaml
- apps/api/package.json
- db/migrations/0001*.sql ~ 0010*.sql (기존 마이그레이션)
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 다른 병렬 트랙의 owned_paths 전체
- apps/api/src/modules/safety/**
- apps/api/src/modules/booking/**
- apps/api/src/modules/negotiation/**
- apps/api/src/modules/billing/**
- apps/web/src/app/my-classes/**
- apps/web/src/app/tutor/**
- apps/web/src/components/**
- public 버킷·공개 URL 생성 코드
api_contract:
  operations_implemented:
  - GET /bookings/{id}/room
  - GET /rooms/{roomId}/messages
  - POST /rooms/{roomId}/messages
  - DELETE /rooms/{roomId}/messages/{messageId}
  - POST /rooms/{roomId}/messages/{messageId}/reactions
  - GET /rooms/{roomId}/files
  - POST /rooms/{roomId}/files
  - GET /rooms/{roomId}/files/{fileId}/download-url
  - DELETE /rooms/{roomId}/files/{fileId}
  - GET /rooms/{roomId}/records
  - PUT /rooms/{roomId}/records/checklist
  - POST /rooms/{roomId}/records/pins
  - DELETE /rooms/{roomId}/records/pins/{pinId}
  cross_track_http_calls_from_web:
  - GET /bookings/{id}/check-ins/status (V5-C API, v5-types.ts 타입)
  - POST /bookings/{id}/check-ins (V5-C API)
  - GET /bookings/{id}/completion-status (V5-C API)
  - POST /sessions/{id}/completion-confirmations (V5-C API)
  module_dependencies:
  - classroom module은 기존 BookingModule(BookingService.requireParticipant·getBookingDetail)과 CourseModule(CourseService.findById)만 import한다
  - safety 모듈 import 금지 (체크인·완료 상태는 웹이 HTTP로 읽는다)
  state_mapping:
    pending_payment / 협의 전: state=locked, roomId=null, 첨부 불가
    confirmed: state=active, 학습방 자동 표시(roomId 난수 생성), 첨부 해금
    completed: state=archived, 읽기 전용(다운로드·열람만)
    disputed: state=frozen, 당사자 편집·삭제 불가
    canceled: state=archived, 운영자만 열람
type_contract:
- 'ObjectStoragePort만 사용(OBJECT_STORAGE 토큰). local: STORAGE_LOCAL_DIR(기본 var/room-storage). r2: R2_ACCOUNT_ID·R2_BUCKET·R2_ACCESS_KEY_ID·R2_SECRET_ACCESS_KEY(+R2_ENDPOINT 선택), 서명 URL 만료 STORAGE_SIGNED_URL_TTL_SECONDS(기본 300)'
- '가드: STORAGE_MAX_FILE_BYTES(20971520)·STORAGE_MAX_ROOM_BYTES(209715200), 확장자 화이트리스트(PDF·PPT·PPTX·DOC·DOCX·XLS·XLSX·JPG·JPEG·PNG·WEBP·HEIC·TXT·MD·IPYNB·PY·JAVA·C·CPP·SQL·ZIP), 매직바이트·MIME 확인, 실행파일·스크립트 차단'
- assertNoContactInfo(text)를 메시지 본문·파일 note에 적용
- STORAGE_MODE=local이면서 APP_ENV가 staging/production이면 부팅 거부(storage-config에서 throw)
acceptance_criteria:
- 'AC-D1 상태 연동: pending_payment→locked(첨부 403 ROOM_LOCKED) / confirmed→active(업로드·메시지 가능) / completed→archived(쓰기 409 ROOM_ARCHIVED, 다운로드 200) / disputed→frozen(쓰기 409 ROOM_FROZEN)'
- AC-D2 3구획 UI(#수업-채팅 스레드·#자료함 검색/인라인 미리보기·#수업-기록 체크인 코드/원탭 확인/체크리스트/Pin), 모바일 하단 3탭, 고정 공지 문구
- AC-D3 메시지 스레드·삭제 tombstone(운영자 감사 로그 원문 보존)·ack 리액션 1종·연락처 필터 422
- 'AC-D4 파일: 20MB 초과 413 FILE_TOO_LARGE, 방 200MB 초과 413 ROOM_STORAGE_QUOTA_EXCEEDED, 비허용 확장자 415 UNSUPPORTED_FILE_TYPE, 매직바이트 불일치 415 FILE_TYPE_MISMATCH, 서명 URL 만료 응답'
- AC-D5 ObjectStoragePort 구현 2종(local·r2), R2 어댑터는 스텁 S3Client로만 단위검증(네트워크 0), 실키·하드코딩 자격증명 0건
- AC-D6 production/staging + STORAGE_MODE=local 부팅 거부 테스트 통과, storage 설정 누락 r2도 부팅 거부
- AC-D7 타인 방 접근 403, 방 id 추측 불가 난수, 운영자 열람 감사 로그
- AC-D8 chat/** 800 정리 21곳 + 토큰 정리(동작 유지), /rooms/[bookingId] 360px 가로 오버플로 0, 코드 블록 복사·드래그&드롭·Ctrl+V 업로드 UI
- AC-D9 db:migrate 2회 멱등 + test:pg 그린(인메모리·PG 동일 동작), e2e v5-learning-room.e2e-spec.ts 그린
test_commands:
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm db:migrate && pnpm db:migrate && pnpm db:seed && pnpm test:pg
- pnpm test:e2e
handoff: V5-INT가 통합 E2E(예약→결제→학습방→체크인→완료 아카이브)와 보안 가드(비참여자 403·결제 전 첨부 403·R2 실호출 0)로 검증한다.
```

#### 2.4.7 V5-E — `agent/v5-1/v5-e-season-badge-naming.yaml`

```yaml
spec: v5-1-track
track_id: V5-E
name: v5-e-season-badge-naming
mode: parallel
depends_on:
- V5-0
branch: kwakyun/v5-e-season-badge-naming
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: 시즌 배지 5등급 명칭(메이트·튜터·프로·펠로우·마스터)과 백분위 라벨을 API·배지 UI·튜터 프로필에 반영하고, 금속명·Web3 용어 0건·신뢰지표 분리 표기를 확보한다.
requirements_refs:
- D-V51-4
- D-V51-1
- D-V51-3
owned_paths:
- apps/api/src/modules/badge-ledger/**
- apps/web/src/components/season-badge-chip.tsx
- apps/web/src/app/tutors/[id]/page.tsx
- apps/web/src/lib/api/badge-claim.ts
- apps/api/test/v4-badge-ledger.e2e-spec.ts
- apps/api/test/v4-final-integration.e2e-spec.ts
- tests/integration/v4-badge-ledger.spec.ts
- tests/integration/v5-badge-naming.spec.ts
- tests/e2e/tutor-profile-and-badge-ui.spec.ts
- docs/policies/season-badge-policy-v3-naming.md
forbidden_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/**
- apps/api/src/common/policy/**
- apps/api/src/common/search/**
- apps/api/src/common/contact-filter/**
- apps/api/src/app.module.ts
- .env.example
- package.json
- pnpm-lock.yaml
- apps/api/package.json
- db/migrations/0001*.sql ~ 0010*.sql (기존 마이그레이션)
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 다른 병렬 트랙의 owned_paths 전체
- apps/api/src/modules/identity/tutor-tier.policy.ts (V3 수수료 등급 불변)
- contracts/season-anchor/**, contracts/season-sbt/**
- apps/web/src/app/tutor/**
- apps/web/src/app/page.tsx
- apps/web/src/app/globals.css
- apps/web/src/app/courses/**
api_contract:
  operations_used:
  - GET /seasons/current
  - GET /tutors/{id}/season-badges
  - GET /tutors/{id}/activity-summary
  - GET /tutors/{id}
  response_fields_added:
  - 'tierName: 메이트|튜터|프로|펠로우|마스터'
  - 'percentileLabel: 활동 중|상위 40%|상위 15%|상위 5%|상위 1%'
  - 'tierLabel: ''<tierName> · <percentileLabel>'' 예) ''펠로우 · 상위 5%'''
  invariants:
  - SEASON_TOP_1/5/15/40/ACTIVE enum 키와 onChainTierCode(5..1) 불변
  - 머클 leaf·policyHash 산식 불변(표시 메타는 정책 해시 대상이 아님을 코드로 확인·문서화)
  - SEASON_BADGE_ACTIVATION_MIN_TUTORS=30, 고지문, 비활동 라벨 '이번 시즌 활동 대기' 유지
type_contract:
- apps/api/src/common/ports/season-badge.types.ts(V5-0 동결)에서 name·percentileLabel·label·SEASON_BADGE_NAMES를 import해 사용
- '배지 UI: 금속명(브론즈·실버·골드·플래티넘·다이아) 0건, Web3 용어(NFT·SBT·지갑·가스·토큰·블록체인·온체인) 0건 — ''온체인 검증됨'' → ''기록 검증됨'''
- 신뢰 지표(평점·완료 수업·완료율)와 시즌 활동 등급은 별도 줄/별도 블록으로 분리 표기
- tutors/[id] 가격 '총 N원'(시간 단가 0), Calm v5 토큰, 800 0건
acceptance_criteria:
- AC-E1 season-badge.types.ts의 5등급 이름·백분위·tierCode 매핑이 메이트(활동 중,1)·튜터(상위 40%,2)·프로(상위 15%,3)·펠로우(상위 5%,4)·마스터(상위 1%,5)
- AC-E2 GET /tutors/{id}/season-badges 응답에 tierName·percentileLabel·tierLabel(결합) 포함, 기존 tierCode·verified·anchorTxHash·explorerUrl 유지
- AC-E3 배지 칩·모달·튜터 프로필·API 응답에 금속명 0건, Web3 7용어 0건(기본 화면·모달 본문)
- AC-E4 '왜 이 등급인지' 모달 3줄 요약·고지문·'고급 검증 정보 보기' 접힘·'외부 원장에서 기록 확인 ↗' 유지
- AC-E5 신뢰 지표와 시즌 배지 분리 표기(같은 문장/합산 등급처럼 표기 0)
- AC-E6 tutor-profile-and-badge-ui.spec.ts 새 명칭·'기록 검증됨'으로 갱신 통과, v5-badge-naming.spec.ts 신규 통과
- AC-E7 onChainTierCode·enum 키·정책 해시 산식 diff 0 (정책 해시 테스트 기존 기대값 유지)
- AC-E8 tutors/[id] 페이지 360px 가로 오버플로 0, 가격 총액 표기, 800 0건
test_commands:
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm test:e2e
handoff: V5-INT가 정적 게이트(이름 배열·금속명 0·Web3 0)와 Playwright 배지 시나리오로 검증한다.
```

#### 2.4.8 V5-F — `agent/v5-1/v5-f-tutor-center-screens.yaml`

```yaml
spec: v5-1-track
track_id: V5-F
name: v5-f-tutor-center-screens
mode: parallel
depends_on:
- V5-0
branch: kwakyun/v5-f-tutor-center-screens
baseline: 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741
goal: 튜터 센터(/tutor/**)·내 수업·학생 화면을 Calm v5 토큰·총액 원칙·비가격 '매 시간 N회'·학습방 진입(/rooms/[bookingId])에 맞춘다.
requirements_refs:
- D-V51-1
- D-V51-3
- D-V51-6
owned_paths:
- apps/web/src/app/tutor/**
- apps/web/src/app/my-classes/**
- apps/web/src/app/student/**
forbidden_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- apps/web/src/lib/api-client.ts
- apps/web/src/lib/api/v5-types.ts
- apps/api/src/common/errors.ts
- apps/api/src/common/ports/**
- apps/api/src/common/policy/**
- apps/api/src/common/search/**
- apps/api/src/common/contact-filter/**
- apps/api/src/app.module.ts
- .env.example
- package.json
- pnpm-lock.yaml
- apps/api/package.json
- db/migrations/0001*.sql ~ 0010*.sql (기존 마이그레이션)
- apps/api/src/common/persistence/postgres/**
- apps/archive/**
- agent/v1-*/**, agent/v2-*/**, agent/v3-*/**, agent/v4-*/**
- 다른 병렬 트랙의 owned_paths 전체
- apps/web/src/app/tutors/**
- apps/web/src/components/**
- apps/web/src/app/globals.css
- apps/web/src/app/page.tsx
- apps/web/src/app/courses/**
- apps/web/src/app/rooms/**
- apps/web/src/app/admin/**
- apps/web/src/app/bookings/**
- apps/api/**
api_contract:
  operations_used:
  - 기존 /tutor/**·/student/**·/bookings·/courses API 호출 유지
  - POST /tutor/courses(가격 totalAmount 의미) — 기존 경로·페이로드 필드명 불변
  route_contract:
  - confirmed 예약 카드의 '학습방 가기' 링크 → /rooms/{bookingId} (V5-D 라우트)
type_contract:
- 'tutor/courses/new: 가격 입력 라벨 ''총 수업료(총액)'', 도움말 ''수업 1회 전체 금액'', 시간 단가 문구 0건'
- 'AI 초안 rate limit 문구: ''매 시간 AI 초안 생성 한도'' (시간당 금지)'
- V3 수수료 등급 라벨(브론즈·실버·골드)은 수수료 감면 전용 문맥에서만 유지 — 시즌 배지와 혼합 금지
- Calm v5 토큰·필 버튼·800 0건
acceptance_criteria:
- AC-F1 소유 파일에 fontWeight 800 0건(tutor/courses/new 4곳 포함), v4 hex 0건, 시간당·시급·/시간·1시간당 0건('매 시간 N회' 예외)
- AC-F2 tutor/courses/new 가격 라벨·도움말이 총액 기준, 에러 문구 '매 시간 AI 초안 생성 한도'
- AC-F3 my-classes·student 예약 카드에 confirmed일 때 '학습방 가기' → /rooms/{bookingId} 링크, 가격 '총 N원', disputed는 '분쟁 검토 중' 배지(새 상태 탭 없음)
- AC-F4 선배·후배 0건, 800 0건, 360px 가로 오버플로 0(/tutor/dashboard·/my-classes·/student/my-classes)
- AC-F5 pnpm build 그린, Playwright 기존 4종 그린(로그인 후 /tutor/dashboard 이동 포함)
test_commands:
- pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm test:e2e
handoff: V5-INT가 정적 게이트(800·단가 표현·선배 0)와 360px/학습방 링크 Playwright로 검증한다.
```

#### 2.4.9 V5-INT — `agent/v5-1/v5-int-integration-guards.yaml`

```yaml
spec: v5-1-track
track_id: V5-INT
name: v5-int-integration-guards
mode: sequential
depends_on:
- V5-A
- V5-B
- V5-C
- V5-D
- V5-E
- V5-F
branch: kwakyun/v5-int-integration-guards
baseline: V5-A~F 전부 머지된 main
goal: 통합 E2E·보안 가드·정적 계약 게이트·Playwright 신규·검증 보고서로 v5.1 6묶음이 실제로 붙었음을 증명한다.
requirements_refs:
- D-V51-1
- D-V51-2
- D-V51-3
- D-V51-4
- D-V51-5
- D-V51-6
- D-V51-7
owned_paths:
- packages/contracts/openapi.yaml
- apps/web/src/lib/generated/api-operations.ts
- playwright.config.ts
- tests/e2e/v5-*.spec.ts
- apps/api/test/v5-integration.e2e-spec.ts
- apps/api/test/v5-security-guards.e2e-spec.ts
- tests/integration/v5-contract-gates.spec.ts
- tests/integration/v5-pii-completion-anchor.spec.ts
- docs/qa/v5-1-verification-report.md
- docs/qa/v5-1-release-checklist.md
forbidden_paths:
- apps/web/src/app/**
- apps/api/src/modules/**
- db/migrations/**
- apps/archive/**
- 기존 테스트 삭제·skip (필요한 최소 갱신만 사유와 함께)
api_contract:
  openapi_final:
  - 문서 설명·오류 코드 정합만. 동작·스키마 필드 추가 금지(문제 발견 시 보고서에 기록)
  playwright_env: playwright.config.ts webServer env에 STORAGE_MODE=local, COMPLETION_ANCHOR_MODE=off, PERSISTENCE_MODE=memory, PAYMENT_MODE=fake, AI_PROVIDER_MODE=disabled 명시
type_contract:
- 정적 게이트(vitest)가 파일 텍스트를 직접 검사한다 — 아래 acceptance_criteria가 곧 게이트 사양이다
- 게이트 실패 메시지에 파일·줄·검색어를 포함한다
acceptance_criteria:
- AC-I1 게이트 G1~G7 + db-schema + browser-e2e 전부 그린(실제 명령·종료코드·테스트 수 보고서 기재)
- 'AC-I2 문구 게이트: apps/web/src·API 시드에 선배|후배 0, ''전공 선배'' 0, 홈 H1 ''전공자에게 배우는 딱 필요한 시간'' 존재·''한 시간'' 0, SEARCH_SUGGESTION_KEYWORDS·placeholder 파이썬 0'
- 'AC-I3 총액 게이트: apps/web/src·apps/api/src에 시간당|시급|/ 시간|/시간|1시간당 0(허용: 매 시간 \d+회), 12500·12,500 코드 0, policies.md에 폐기 표기, 카드·상세·요청서 총 표기'
- 'AC-I4 디자인 게이트: #D2F824·#1E5B45·#174837·#B45309·#E6F0EA·#FAFAF7·#F3F2EC·#E5E3DB·#14161A 0, fontWeight 800/900 0, data-theme=brutal 0, fixed bottom 72px 0, --electric-chartreuse 0, Calm v5 토큰·Pretendard Variable 1순위·1240px·64px·9999px 존재'
- 'AC-I5 배지 게이트: 이름 [메이트,튜터,프로,펠로우,마스터], 백분위 [활동 중,상위 40%,상위 15%,상위 5%,상위 1%], tierCode 1~5, 배지 영역 금속명 0, apps/web/src Web3 7용어 0'
- 'AC-I6 안전망 게이트: 무응답 자동 완료·자동 환불 경로 0(서비스 테스트), 정책 env 변경 반응, contact-filter 적용(협의방·학습방)'
- 'AC-I7 스토리지 게이트: production+STORAGE_MODE=local 부팅 거부, 화이트리스트·매직바이트·20MB·200MB 오류 코드, R2 실호출 0'
- 'AC-I8 통합 E2E(v5-integration.e2e-spec.ts): 검색→상세→요청서→채팅→예약·모의결제→학습방 active→메시지·파일·체크인→양측 확인→archived·앵커 dry-run leaf→배지 새 명칭'
- 'AC-I9 보안 가드(v5-security-guards.e2e-spec.ts): 비참여자 403, 결제 전 첨부 403, archived/frozen 409, ops.dispute_resolution 없음 403, PAYMENT_MODE=live 차단, AI_PROVIDER_MODE=disabled 외부 호출 0, COMPLETION_ANCHOR_MODE=off 기본'
- 'AC-I10 Playwright 신규: 홈·/courses·상세·요청서·튜터 프로필·/rooms/[bookingId]·/my-classes·checkout·/admin/safety 360px 가로 오버플로 0·고정 바 0, 학습방 3탭·체크인·원탭 확인·아카이브 읽기 전용, 배지 새 명칭·금지 용어 0'
- 'AC-I11 PII 게이트(v5-pii-completion-anchor.spec.ts): leaf·calldata·앵커 레코드에 이름·이메일·학번·금액·채팅·후기 0'
- 'AC-I12 docs/qa/v5-1-verification-report.md·v5-1-release-checklist.md 작성(사람이 할 일: R2 버킷·키, Base Sepolia 배포·앵커, 정책 파라미터 확정값, PR 머지)'
test_commands:
- pnpm contracts:generate && pnpm contracts:check
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm --filter @campus-major-tutoring/api test
- pnpm test:unit
- pnpm check:boundaries
- pnpm db:migrate && pnpm db:migrate && pnpm db:seed && pnpm test:pg
- pnpm test:e2e
handoff: 최종 보고(Part 1 §11 템플릿)를 사람에게 제출. 머지는 리포 소유자.
```

### 2.5 YAML 파싱 · 소유권 중복 검증 결과

- **YAML 블록 수**: 9개 (`orchestrator.yaml` 1 + 트랙 8) — 전부 `yaml.safe_load` 파싱 성공, 원본 dict와 round-trip 일치 (`all_parsed_ok: True`).
- **병렬 6트랙(V5-A~F) 쌍 검사**: 15쌍 × owned_paths 전수(glob `**` 확장 포함) 비교 → **겹침 0건** `[]`.
- **트랙별 owned_paths 수**: V5-0 38 · V5-A 19 · V5-B 13 · V5-C 16 · V5-D 10 · V5-E 10 · V5-F 3 · V5-INT 10.
- **수용 기준(DoD) 수**: V5-0 11 · V5-A 9 · V5-B 9 · V5-C 10 · V5-D 9 · V5-E 8 · V5-F 5 · V5-INT 12.
- **검증 스크립트**: `scratch/v51_parts/build_part2.py`(파싱·중복 검사 포함) — 최종 문서에 다시 넣은 9개 블록도 별도 스크립트로 재파싱했다(Part 3 말미 "문서 검증" 참고).
- **V5-0 → 트랙 인계 경로(순차라 겹침 허용)**: `modules/safety/safety.module.ts`·`safety.controller.ts` 스텁 → V5-C, `modules/classroom/classroom.module.ts`·`classroom.controller.ts` 스텁 → V5-D. 그 외 V5-0 소유 파일은 어떤 트랙도 수정하지 않는다(V5-INT의 openapi 최종 정합·generated 재생성만 예외).

## Part 3. 노션·Stitch 근거 매핑표 & `main` 대비 체크리스트

### 3.1 노션 근거 매핑

| 노션 페이지(ID) | 확정한 것 | 반영 위치 |
|---|---|---|
| `44284879-d81e-81d6-bfd3-e00af80de18b` — 🛠️ 전공한시간 v4 UI·검색·문구 피드백 정리 (2026-12-26) | ・디자인: v3 Stitch(Chartreuse & Charcoal) 계열로 복귀, 형광·글로우·800·브루탈만 제거<br>・문구: `전공 선배`→`전공자`(H1·버튼) / `전공 튜터`, `후배` 1줄 정리<br>・검색: IME 중간검색·`파이썬` 예시 칩/placeholder·동의어 `회귀→파이썬`·`score>0` 남발·q 없음 id순<br>・하단 고정 바 제거 → 우측 320px sticky 요약 카드<br>・히어로: 대표성 없는 파이썬 카드 제거(→ v5.1 C안 1단), `최근 등록된`은 createdAt desc | Part 1 · D-V51-1 / D-V51-2 / D-V51-3<br>V5-A(홈·상세·토큰) · V5-B(검색·카드·요청서) · V5-0(동의어·검색정책) · V5-INT(정적 게이트 I2~I4) |
| `44284879-d81e-8106-abb0-e9bcfb7f9316` — 🛡️ 전공한시간 에스크로·노쇼·체크인·악용 방지 정책 초안 (2026-12-26) | ・이미 확정: 학습자 0원·튜터 15%/정산 85%·에스크로 authorized→captured·완료 미응답 자동 완료 금지·분쟁 중 보류·보증금/수업료 중복 몰수 금지<br>・제안(미정): 시작·종료 2회 체크인·튜터 노쇼 15분/전액 환불/1·2·3회 제재·학습자 노쇼 보증금 20%·정산 유예 24~48h·사후 상호 확인 24h<br>・체크인 3겹 안전망(사전 알림 → 사후 원탭 → 무응답 시 운영 대기열, 자동 완료·자동 환불 금지)<br>・악용 루트 5가지 방어<br>・Base L2 하이브리드: 평소 DB, 양측 동의 완료 시점에만 `수업ID + 해시(시각·익명ID)` 앵커, PII 오프체인<br>・시즌 배지 5등급 명칭 확정: 메이트/튜터/프로/펠로우/마스터 + 백분위, 금속명·Web3 용어 0 | Part 1 · D-V51-4 / D-V51-5 / D-V51-7<br>V5-C(체크인·안전망·노쇼·악용·앵커) · V5-E(배지 명칭) · V5-0(정책 파라미터·`season-badge.types.ts`·완료앵커 포트) · V5-INT(게이트 I5~I8) |
| `44284879-d81e-8187-8f53-c6fa5caa5eaa` — 💬 전공한시간 슬랙형 1:1 학습방 기획안 (2026-12-26) | ・`confirmed` 순간 1:1 학습방 자동 개설 → `completed` 읽기 전용 아카이브 → `disputed` 스냅샷 동결<br>・구획 3개 `#수업-채팅`·`#자료함`·`#수업-기록`(Slack의 스레드·파일 탭·Pin·검색만 가져오고 워크스페이스·봇·화상·DM은 뺀다)<br>・가드: 파일당 20MB·방당 200MB·확장자 화이트리스트+매직바이트·서명 URL·결제 전 첨부 잠금+연락처·계좌 필터<br>・결정 제안: 보존 기간 6개월(미정), KaTeX 수식(미정), 모바일 3탭 | Part 1 · D-V51-6<br>V5-D(classroom·storage·`/rooms/[bookingId]`) · V5-0(ObjectStoragePort·오류 코드·공통 필터) · V5-INT(게이트 I7·I10) |
| `3de84879d81e8030a4aafe73ff637c3f` — 전공한시간 (부모) | 프로젝트 상위 페이지 | 참조(수정 없음) |
| `44184879d81e8112b024ebc9f93536de` — 🧭 전공한시간 v4 개선·블록체인·AI 총정리 | v4 이전 총정리(D-C1~C5 배경) | 기존 확정값 유지 근거(Part 1 §3 끝) |

보조 근거 파일: `handoffs/🛡️-전공한시간-먹튀-체크인-정책-노션-정리/page.md`, `handoffs/💬-전공한시간-슬랙형-학습방-노션-정리/page.md`, `scratch/cmt-v4-feedback-notion.md`, `drafts/stitch-reference-pack-jeongong-2026-12-26.md`, `drafts/stitch-jeongong-v5-DESIGN.md`.

### 3.2 Stitch v5.1 추출물 매핑 (`downloads/stitch_v5_1_redesign_extracted/`)

| 폴더 | 화면(HTML `<title>`) | 캡처 | 라우트 | 적용 트랙 | 반영 포인트 / 보정 |
|---|---|---|---|---|---|
| `v5.1_c/` | 전공한시간 — 홈 v5.1 (**C안**) · 1280×1971 | `v5.1_c/screen.png` | `/` | **V5-A** | **1단 풀와이드**(우측 카드 없음) · 아이브로우 `부산대학교 정문~부산대역 생활권 · 검증된 전공 튜터` · H1 `전공자에게 배우는 딱 필요한 시간` · 검색 필 `전공 과목 검색` · 전공 칩 6개(공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학) · CTA 2개 · `전공 영역 탐색` 7계열 · `부산대 생활권 대면 튜터링` · `최근 등록된 전공 수업`(총 28,000원 등 `총` 표기) · 0건 CTA |
| `v5.1/` | 자료구조 시험 대비 1:1 튜터링 — 전공한시간 v5.1 · 1280×1909 | `v5.1/screen.png` | `/courses/[id]` | **V5-A** | 칩→제목→튜터 카드(재학 인증 + `펠로우 · 상위 5%` + `왜 이 등급인지`)→`이런 걸 배워요` 주차별→추천 대상→준비물→기본 정보→후기 빈 상태 · 우측 요약 `희망 수업료 총 28,000원`·`에스크로 보관 · 완료 확인 후 정산`·`총 60분`·`전공자에게 수업 협의하기`·`가격 제안하기`(320px sticky) |
| `_8/` | 전공한시간 — 학습방 (**슬랙형**) · 1280×1161 | `_8/screen.png` | `/rooms/[bookingId]` | **V5-D** | `결제 완료 · 에스크로 보관 중` · 고정 안내(수업 시작 5분 전 시작 코드, 외부 메신저·직거래 불가) · 3구획 탭 · 스레드 답글·파일 카드(미리보기/다운로드)·composer `파일당 최대 20MB · PDF, PPT, 이미지, 코드` · `#수업-기록`(시작/종료 코드 `482 913`/`731 204`, `정상 진행했어요`/`문제가 있었어요`, 체크리스트 2/4, 고정 자료) · `파일함 3.4MB / 200MB` · `자료와 대화는 분쟁 시 증거로 보관됩니다.` |
| `_2/` | 수업 찾기 — 전공한시간 · 1280×1957 | `_2/screen.png` | `/courses` | **V5-B** | 계열 칩 7+전체 · 형식(전체/1:1/1:N) · 생활권(부산대역·장전동·온천장·서면) · 정렬(최신순) · 카드 2×2 정보 · 예시 키워드 6과목. **보정**: Stitch `_2`는 카드를 `28,000원 / 시간`으로 표기 → D-V51-3에 따라 **`총 28,000원`**으로 바꾼다(스크린샷 문구 맹신 금지) |
| `_3/` | 수업 찾기 (검색 결과 없음) · 1280×1024 | `_3/screen.png` | `/courses` 0건 | **V5-B** | `조건에 맞는 수업이 없어요` · `원하는 전공 주제와 총 예산을 남기면 맞는 전공 튜터를 찾아드려요.` · `학습 요청서 남기기` · `필터 초기화` |
| `_5/` | 박민서 전공 튜터 — 전공한시간 · 1280×1765 | `_5/screen.png` | `/tutors/[id]` | **V5-E** | 프로필·인용·재학 인증·배지(`시즌 상위 5%` → 새 명칭 `펠로우 · 상위 5%`)·수업 스타일·등록 수업·후기 빈 상태. **보정**: `28,000원 / 시간` → `총 28,000원`, 금속명·Web3 용어 0, 신뢰 지표와 배지 분리 |
| `_6/` | 맞춤 학습 요청서 — 전공한시간 · 1280×1487 | `_6/screen.png` | `/learning-requests/new` | **V5-B** | 계열·형식·생활권·희망 시간대 · `총 지불 희망 금액`(3만/5만/10만/직접 입력) · 요약(수수료 0원·총액 50,000원) |
| `_7/` | 맞춤 학습 요청서 (소액 안내) · 1280×1547 | `_7/screen.png` | `/learning-requests/new` | **V5-B** | 1만 원 미만 안내(`지금도 제출할 수 있어요`) · 제출 차단 아님 |
| `_1/` | 전공한시간 — 부산대 생활권 전공 튜터링(홈 v5 구안) · 1280×2004 | `_1/screen.png` | — | 미채택 | v5.1 C안(`v5.1_c`)으로 대체 |
| `_4/` | 자료구조 시험 대비 1:1 튜터링(상세 v5 구안) · 1280×1909 | `_4/screen.png` | — | 미채택 | v5.1 상세(`v5.1`)로 대체 |
| `design_system.md` / `stitch_jeongong_v5_design_521cff.md` | **Chartreuse & Charcoal Editorial — Calm v5** 디자인 시스템(토큰·타이포·컴포넌트·Do/Don't) | — | — | **V5-0** (`docs/design/DESIGN.md`로 동결) | 두 파일은 같은 내용의 다른 포맷(YAML front-matter vs 본문 yaml 코드블록). 토큰·컴포넌트 규칙을 그대로 DESIGN.md로 옮기고 Part 1 D-V51-1의 금지 목록을 추가 |
| `01_stitch_home_a7530e.png/` ~ `04_stitch_educator_profile_a21ffc.png/` | v3 Stitch 모바일 캡처 4장(501/342/350/355×1600) | `screen.png` | — | 참고 | 업로드용 레퍼런스(`downloads/stitch-refs/`). 이번 구현 대상 아님 |

**Stitch 산출물 공통 주의**
- 모든 `code.html`(10개)은 `cdn.tailwindcss.com`, Google Fonts `Plus Jakarta Sans`(1순위)·`Noto Sans KR`·`Material Symbols Outlined`를 CDN으로 불러온다. **프로덕션에 그대로 복사 금지** — Next.js 코드·`globals.css` 토큰으로 재구현하고, **폰트 1순위는 `Pretendard Variable`로 복원**(Plus Jakarta Sans는 영문 폴백 3순위), 아이콘은 기존 `Material Symbols Outlined` 방식을 유지한다.
- 캡처 10장 모두 **1280px 데스크톱**만 있다. 360px 모바일은 Stitch에 없으므로 `docs/design/DESIGN.md`의 모바일 규칙(4열·1.25rem 여백·터치 44px·3탭)으로 구현하고 V5-INT Playwright로 검증한다.
- `v5.1_c`는 예시 칩을 `전공 과목 검색` 아래에 6과목으로 두었고, `_2`의 예시 키워드도 같은 6과목으로 맞춰져 있다 → 홈·`/courses`·placeholder의 예시 단어를 이 6과목으로 통일한다(파이썬 0).

### 3.3 확정 요구사항 6묶음 → 트랙 커버리지

| 묶음 | 핵심 항목 | V5-0 | V5-A | V5-B | V5-C | V5-D | V5-E | V5-F | V5-INT |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| 1. Calm v5 디자인 시스템·화면 | 토큰·폰트 스택·라운드·1240/64·금지 목록, 홈 C안·상세 v5.1·v5 화면 5종, 800 0건(49→0), 하단 고정 바 제거, 360px | DESIGN.md 동결 | ● 토큰·홈·상세·공용 | ○ 카드·목록·요청서 | ○ admin·bookings 800 22곳 | ○ chat 800 21곳 | ○ 튜터 프로필 | ○ tutor/courses/new 800 4곳 | ● 정적 게이트·360px |
| 2. 문구·히어로·검색 | H1 `전공자에게 배우는 딱 필요한 시간`·C안 1단·6칩·파이썬 0·createdAt desc, `선배`→`전공자`/`전공 튜터`(11→0), IME·디바운스·동의어·score≥2 | 동의어·검색정책·시드 카피 | ● 히어로·상세·layout | ● 검색 API·UI·카드·요청서 | — | — | — | — | ● 게이트 I2 |
| 3. 무조건 총액 단위 | `시간당`·`/ 시간`·`시급`·`1시간당` 0, `총 X원`·`총 지불 희망 금액`, 비가격은 `매 시간 N회`, 하한 12,500원 폐기→`POLICY_MIN_TOTAL_PRICE_KRW` | openapi 설명·policies.md·시드 | ● 상세 | ● 카드·목록·요청서 | ○ checkout·confirmation | — | ○ 튜터 프로필 | ○ 튜터 센터·내 수업 | ● 게이트 I3 |
| 4. 시즌 배지 5등급 명칭 | 메이트/튜터/프로/펠로우/마스터(tierCode 1~5), 금속명 0, Web3 7용어 0, 신뢰 지표 분리 | types(name·percentileLabel) | — | — | — | — | ● API·칩·모달·프로필·테스트 | — | ● 게이트 I5 |
| 5. 에스크로·노쇼·체크인 안전망·악용 방어·L2 | 6자리 코드·최소경과, 3겹 안전망(자동 완료/환불 금지), 튜터/학습자 노쇼, 유예 타이머, 악용 5방어, 하이브리드 완료 증명 | 포트·오류·정책·필터·`disputed` | — | — | ● API·DB·화면·Foundry·문서 | ○ room `#수업-기록` 표시(HTTP) | — | ○ disputed 배지 | ● 통합·보안·PII |
| 6. 슬랙형 학습방 + R2 | 상태 연동(locked→active→archived→frozen), 3구획, 스레드·자료함·기록, ObjectStoragePort(local+R2), 20MB/200MB·화이트리스트·매직바이트·서명 URL·production local 금지 | 포트·오류·env·스텁 | — | — | ○ 상태 전이(`disputed`) | ● 모듈·어댑터·화면 | — | ○ `학습방 가기` 링크 | ● 통합·스토리지 게이트 |

(● = 주 구현, ○ = 화면·일부 반영)

### 3.4 `main @ 7ae22f5` 대비 체크리스트 (실측 → 목표)

| # | 항목 | `main` 현재(실측) | v5.1 목표 | 담당 | 검증 |
|---|---|---|---|---|---|
| 1 | `globals.css` 토큰 | v4: `--bg #FAFAF7`, `--brand #1E5B45`, `--accent #B45309`, `--max-width 1120px`, radius 12/16/24 | Calm v5: `#FBF9F4`·`#F5F3EC`·`#FFFFFF`·`#121316`·`#D8EE6F`·`#566500`, 1240px, 64px, 10/16/24/32/9999 | V5-A | AC-A1 / I4 |
| 2 | 폰트 스택 | `"Pretendard Variable","Pretendard","Noto Sans KR",…` | `"Pretendard Variable","Pretendard","Plus Jakarta Sans","Noto Sans KR",…` | V5-A | AC-A1 / I4 |
| 3 | `fontWeight: 800` | **49곳 / 14파일** (chat 21 · admin 16 · bookings 6 · tutor/courses/new 4 · learning-requests 2) | **0곳** | V5-B(2)·V5-C(22)·V5-D(21)·V5-F(4) | AC-B8/C9/D8/F1 / I4 |
| 4 | 하단 고정 바 | `courses/[id]/page.tsx:774~841` `position: fixed; bottom: 72px` (+ 모바일 nav와 두 겹 ~148px) | 삭제 · 데스크톱 우측 320px sticky 요약 카드 · 모바일 본문 카드 1회 · nav 1겹 | V5-A | AC-A5 / I4 |
| 5 | 모바일 nav | 흰 96% + radius 16 (line 457~) | 다크 차콜 필 `rgba(18,19,22,.94)` + blur(20px) + 활성 소프트 라임, ≥1024 숨김 | V5-A | AC-A8 / I10 |
| 6 | 홈 히어로 | 2단: 우측 `featuredCourse = classes[0]`(파이썬) 카드(:164, :268~388), H1 `같은 전공 선배에게 배우는 / 딱 필요한 한 시간`(:195~197) | **C안 1단 풀와이드**(우측 카드 0), H1 `전공자에게 배우는 딱 필요한 시간` | V5-A | AC-A2 / I2 |
| 7 | 홈 칩·최근 수업 | 주요 키워드 빈도순(파이썬 포함), 최근 수업 id순 | 전공 칩 6과목, `createdAt desc` 6개 | V5-A / V5-B | AC-A3·A4 / B4 |
| 8 | `선배`/`후배` | **11줄**: `layout.tsx:11`, `page.tsx:47·191·195·626·703·725`, `courses/[id]/page.tsx:662·834`, `learning-requests/new:125`, `in-memory-user.repository.ts:48` | **0줄** (`전공자` / `전공 튜터`) | V5-A(9)·V5-B(1)·V5-0(1) | AC-A7/B7 / I2 |
| 9 | 검색 IME | `onCompositionStart/End` 없음, 280ms 디바운스 | 조합 중 검색 차단, 350~400ms, 2글자+/제출 | V5-B | AC-B1 |
| 10 | `파이썬` 하드코딩 | `SEARCH_SUGGESTION_KEYWORDS`(:46)·`courses/page.tsx:401` placeholder·홈 키워드 | 0건, 예시 6과목, 검색 중 예시 줄 숨김 | V5-B | AC-B2 / I2 |
| 11 | 동의어 | `회귀: ["회귀분석","통계","r","파이썬"]`, `파이썬: [python, 데이터분석]` | `회귀: ["회귀분석","통계"]`, `파이썬: ["python"]` | V5-0, 소비 V5-B | AC-B3 / I2 |
| 12 | 점수 임계·정렬 | `.filter(score > 0)` + OR 합산, q 없음 id 오름차순 | 토큰 AND + 제목/과목명/세부주제 1개 이상 + `score ≥ 2`, q 없음 `createdAt desc` | V5-0(정책) + V5-B | AC-B3·B4 |
| 13 | 카드 가격 | `{askingPrice}원` + `/시간` (`course-search-card.tsx:130`) | `총 {askingPrice}원`, 단가 표현 0 | V5-B | AC-B5 / I3 |
| 14 | 상세 가격·요약 | `희망 수업료 (N분 기준)`(:802), 고정 바 안 가격 | `희망 수업료 총 N원` + 우측 sticky 요약 | V5-A | AC-A5 / I3 |
| 15 | 시간 단가 표현 | `시간당`(ai-quota:43,60,90,97 · curriculum-draft:167 · tutor/courses/new:245), `/시간`(카드), `희망 수업료 (N분 기준)` | 가격 문맥 0건, AI rate limit `매 시간 N회` | V5-B(API 문구)·V5-F(웹 문구) | AC-B8/F1 / I3 |
| 16 | 하한 정책 | `policies.md` `1:1 시간당 가격 하한 제안(미정) 12,500원` | **폐기 표기** + `POLICY_MIN_TOTAL_PRICE_KRW`(제안·미정, 강제 코드 0, `12500` 리터럴 0) | V5-0 | AC-0-6 / I3 |
| 17 | 시즌 배지 라벨 | `시즌 상위 1%`…`시즌 활동`, `tierLabel`, 온체인 코드 5..1 | `마스터 · 상위 1%`…`메이트 · 활동 중`, `tierName`+`percentileLabel` 추가(enum 키·tierCode 불변) | V5-0(types) + V5-E | AC-E1·E2 / I5 |
| 18 | "온체인 검증됨" | `season-badge-chip.tsx:164,392` | `기록 검증됨` (Web3 용어 UI 0) | V5-E | AC-E3 / I5 |
| 19 | 체크인·안전망 | 없음 (`state-machines.md` 설계만, 코드 0) | check-ins·completion-confirmations·change-requests·safety-queue·앵커(off/dry-run) | V5-C | AC-C1~C10 / I6·I8 |
| 20 | 학습방·스토리지 | 없음 (협의 채팅 `/chat/[id]`만), R2 SDK 0 | classroom 모듈·ObjectStoragePort(local+R2)·`/rooms/[bookingId]`·20MB/200MB·화이트리스트·서명 URL | V5-0(포트·env) + V5-D | AC-D1~D9 / I7·I10 |
| 21 | `BookingStatus` | 4값(TS) / PG enum은 `DISPUTED` 포함 | TS·웹 5값(+`disputed`), `disputed`→방 `frozen`, 매핑 보완 | V5-0(타입) + V5-C(전이) | AC-0-11 / C1 / D1 |
| 22 | 360px 모바일 검증 | 홈 1개 테스트만 | 홈·검색·상세·요청서·튜터·학습방·my-classes·checkout·admin/safety 전부 오버플로 0 | V5-INT | AC-I10 |
| 23 | CI 게이트 | G1~G7 + db-schema + browser-e2e | 기존 그대로 + 신규 정적 게이트(`pnpm test:unit`에 포함)·Playwright v5 추가 | V5-INT | AC-I1 |

**기준선에서 달라진 점(기존 문서와의 차이)** — 이전 `scratch/cmt-v4-feedback-notion.md`·`drafts/stitch-reference-pack-jeongong-2026-12-26.md`는 `main @ 1bdc44b`(PR #12 머지 시점)을 기준으로 썼다. 그 후 **PR #13(Playwright E2E 도입)·PR #14(서비스 async 전환)·PR #15(open, 스테이징 패키징)**가 추가돼 기준선을 `7ae22f5`로 올렸다. `1bdc44b` 이후 `apps/api` 서비스가 async로 바뀌었고(새 메서드도 async 필수), `tests/e2e`가 Playwright 4종(.spec.ts)으로 교체됐으며 CI에 `browser-e2e` job이 생겼다. 800 굵기 49곳·`선배` 11줄·`/시간` 1곳·하단 바 774~841 등 웹 실측치는 `7ae22f5`에서 동일함을 재확인했다.

### 3.5 미결 정책 파라미터 목록 (하드코딩 대신 env/정책 레지스트리로 뺀 것)

원칙: `local`/`test`는 env 미설정 시 아래 **제안 기본값**으로 동작하고 응답·로그에 `source: "proposed-default"`를 남긴다. `staging`/`production`은 env 미설정 시 **부팅 실패**. 미정 항목(`POLICY_MIN_TOTAL_PRICE_KRW` 등)은 값이 없으면 **해당 규칙 비활성**(하한 강제 0).

| env 이름 | 의미 | 제안 기본값(local/test) | 상태 | 사용 트랙 |
|---|---|---|---|---|
| `POLICY_CHECKIN_MIN_ELAPSED_MIN` | 종료 체크인 최소 경과 분 | 45 (제안 45~50) | 🟡 제안 | V5-C |
| `POLICY_CHECKIN_REMINDER_BEFORE_MIN` | 시작 전 사전 알림 | 5 | 🟡 제안 | V5-C |
| `POLICY_CHECKIN_REMINDER_AFTER_MIN` | 시작 직후 사전 알림 | 10 | 🟡 제안 | V5-C |
| `POLICY_TUTOR_NOSHOW_GRACE_MIN` | 튜터 노쇼 판정 경과 분 | 15 | 🟡 제안 | V5-C |
| `POLICY_DEPOSIT_RATE_PERCENT` | 보증금율 = 학습자 노쇼 보상 비율 | 20 | 🟡 제안(기존 정책 초안과 동일) | V5-C |
| `POLICY_POST_CONFIRM_WINDOW_HOURS` | 사후 상호 원탭 확인 기한 | 24 | 🟡 제안 | V5-C |
| `POLICY_DISPUTE_GRACE_HOURS` | 완료 확인 후 정산 유예 | 48 (24~48 범위) | 🟡 제안 | V5-C |
| `POLICY_CANCEL_FREE_HOURS_BEFORE` | 무료 취소 기준 시간 전 | 24 | 🟡 제안(기존 정책 초안) | V5-C |
| `POLICY_NOSHOW_STRIKE_LADDER` | 튜터 노쇼 제재 단계(JSON) | `[{"strike":1,"action":"warning_public"},{"strike":2,"action":"restrict_and_demote"},{"strike":3,"action":"suspend"}]` | 🟡 제안 | V5-C |
| `POLICY_MIN_TOTAL_PRICE_KRW` | 1회 수업 **총액** 가격 하한 | (비어 있음 — 없음) | 🔴 미정 · 시간당 12,500원 폐기 대체 | V5-0(레지스트리), V5-B(안내 문구만) |
| `POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON` | 동일 쌍 반복 매칭 상한(워시 트레이딩) | 2 | 🟡 제안 | V5-C |
| `POLICY_ARCHIVE_RETENTION_MONTHS` | 완료 후 아카이브 보존(열람) 기간 | 6 | 🔴 미정 · 값 없으면 삭제/콜드 전환 비활성 | V5-D |
| `STORAGE_MODE` | `local` \| `r2` (staging/production은 `r2` 필수) | local | ✅ 구현 확정(운영값은 사람이) | V5-D |
| `STORAGE_MAX_FILE_BYTES` | 파일당 상한 | 20971520 (20MB) | ✅ 확정 | V5-D |
| `STORAGE_MAX_ROOM_BYTES` | 방당 총량 상한 | 209715200 (200MB) | ✅ 확정 | V5-D |
| `STORAGE_SIGNED_URL_TTL_SECONDS` | 서명 URL 만료(초) | 300 | ✅ 확정(예: 5분) | V5-D |
| `STORAGE_LOCAL_DIR` | 로컬 dev 저장 경로(gitignore) | `var/room-storage` | ✅ 구현 | V5-D |
| `R2_ACCOUNT_ID` · `R2_BUCKET` · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` · `R2_ENDPOINT` | Cloudflare R2 자격증명(비공개 버킷) | 빈 스텁 — **실키 커밋 금지** | 사람이 설정 | V5-0(스텁) · V5-D(어댑터) |
| `COMPLETION_ANCHOR_MODE` | `off` \| `dry-run` \| `base-sepolia` | off | ✅ 확정(기본 off) | V5-0(포트) · V5-C(어댑터) |
| `COMPLETION_ANCHOR_CHAIN_ID` | 체인 ID(84532만 허용) | 84532 | ✅ 확정(메인넷 8453 거부) | V5-0 · V5-C |
| `COMPLETION_ANCHOR_CONTRACT_ADDRESS` · `COMPLETION_ANCHOR_RPC_URL` | 배포 주소·RPC(사람이 설정) | 빈 스텁 | 사람이 설정 | V5-C |
| `COMPLETION_PSEUDO_PEPPER` | 익명 ID 해시 pepper | 빈 스텁(테스트 전용 상수 허용) | 사람이 설정 | V5-0(포트) · V5-C |

기존 확정 env(`SEASON_ANCHOR_MODE/CHAIN_ID/CONTRACT_ADDRESS/RPC_URL`, `SEASON_SBT_*`, `PAYMENT_MODE=fake`, `AI_PROVIDER_MODE=disabled`, `PERSISTENCE_MODE`)는 그대로 유지하고 `.env.example` 스텁 정리만 PR #15와 합류한다.

### 3.6 이 문서에서 내린 세부 판단 기록 (근거 포함)

1. **기준선을 `7ae22f5`로 올림** — 이전 피드백 문서는 `1bdc44b` 기준이었으나 그 후 PR #13·#14가 머지됐고(서비스 async 전환·Playwright CI), 그 위에서 작업해야 충돌이 없다. PR #15가 open이라 V5-0 rebase 선행을 명시했다.
2. **V5-0이 신규 operation을 active + 501 스텁으로 동결** — `scripts/check-contract.mjs`는 active인데 컨트롤러가 없으면 실패하고, 웹의 `apiEndpoint()` 타입은 generated 파일에 active로 들어가야 컴파일된다. 병렬 트랙이 각자 openapi·generated를 만지면 같은 파일에서 충돌·CI 불일치가 나므로 "V5-0이 계약+스텁+generated 1회, 트랙은 자기 컨트롤러 본문만 교체"로 단순화했다.
3. **학습방 라우트 = `/rooms/[bookingId]`** — 기존에 없던 라우트다. `/bookings/[id]` 하위(checkout·confirmation)와 섞지 않아 `bookings/**`(V5-C)와 `rooms/**`(V5-D) 소유권을 분리했다. 링크는 F의 `/my-classes`가 건다.
4. **"온체인 검증됨" → "기록 검증됨"** — 이번 확정 요구사항이 `온체인`을 포함한 Web3 용어 UI 노출 0건을 명시하므로, 기존 접힘 영역 문구까지 교체하고 `tutor-profile-and-badge-ui.spec.ts`의 단언을 함께 갱신한다. "외부 원장에서 기록 확인 ↗" 링크는 금지 목록에 없는 표현이라 유지했다(바꾸려면 사람 확인).
5. **금속명 0건의 범위** — 시즌 배지(칩·모달·공개 API·정책 문서)에 한정한다. V3 수수료 감면 등급(브론즈 13%·실버 10%·골드 5%)은 `tutor-tier.policy.ts`의 기존 확정 수수료 체계이며 이번에 바꾸지 않는다(시즌 배지와 같은 화면에서 섞어 부르지 않는다).
6. **체크인 코드 모델** — Stitch `_8`은 `#수업-기록`에 시작 코드와 종료 코드를 나란히 보여 준다. 그래서 "코드를 한쪽이 보여 주고 상대가 입력"하는 1인 표시 모델이 아니라, **방 안 참여자에게 창(window) 동안 같은 6자리 코드를 보여 주고 양쪽이 각자 입력**하는 상호 입력 모델로 계약했다(해시 저장·단계별 1회용·창 닫히면 숨김). 비참여자 403, 만료 후 409 `CHECKIN_WINDOW_CLOSED`.
7. **`disputed`를 `BookingStatus`에 추가** — Notion 학습방 기획의 `disputed`(스냅샷 동결)와 정책 초안의 `DISPUTED`를 실제 코드에 반영하려면 예약 상태 값이 필요하다. PG enum(`booking_status`)에 이미 `DISPUTED`가 있어 마이그레이션 없이 TS union·매핑 2줄만 보완하면 된다(기존 4값 전이 규칙 불변). `disputed`→방 `frozen`은 D가 `booking.status`로 파생한다.
8. **학습방 레코드 응답에 체크인·완료 상태를 넣지 않음** — `GET /rooms/{roomId}/records`는 체크리스트·Pin·용량만 반환하고, 체크인·완료 상태는 C의 `GET /bookings/{id}/check-ins/status`·`GET /bookings/{id}/completion-status`를 웹이 직접 호출해 표시한다. 병렬 트랙(C·D) 간 코드 import 0을 지키기 위한 선택이며 HTTP 응답이 두 번 늘어나는 대가는 감수했다.
9. **미정·제안값은 전부 정책 레지스트리 경유** — 정책 초안의 수치(45~50분·15분·20%·24h·48h·strike 1/2/3 등)는 아직 "제안(미정)"이므로 운영 상수로 굳지 않게 env로 뺐다. `staging/production`에서 미설정이면 부팅 실패. `POLICY_MIN_TOTAL_PRICE_KRW`는 값 없음을 허용(미정)하고 강제 코드를 두지 않는다.
10. **KaTeX·아카이브 6개월 삭제·삭제 메시지 운영 로그 보존** — 노션 기획의 제안 항목 중 이번 확정 요구사항에 없는 것(KaTeX 수식)은 범위 밖으로 두었고, 보존 기간은 파라미터만 두고 미정이면 비활성, 삭제 메시지는 "삭제된 메시지" 자리표시자 + 운영자 감사 로그 원문 보존으로 계약했다.
11. **R2 의존성은 V5-0만 추가** — `@aws-sdk/client-s3`·`@aws-sdk/s3-request-presigner`(S3 호환 서명 URL) 두 개만 허용. Vitest·CI에서 실호출 0(스텁 클라이언트). `staging/production + local` 부팅 거부로 사고를 막는다.
12. **800 굵기 49곳 배분** — 파일 소유 기준으로 B 2 · C 22 · D 21 · F 4. A의 소유 파일에는 800이 없었다. V5-INT가 전 `apps/web/src` 0건을 최종 확인한다.
13. **`선배` 11줄 배분** — A 9 · B 1 · V5-0(API 시드) 1. 카피 치환이 소유권 경계를 넘지 않게 했다.

### 3.7 문서 검증

- YAML 블록 9개(Part 2) 전부 `yaml.safe_load` 파싱 성공 — 최종 합본 문서에서 재파싱해 블록 수·track_id 확인.
- 병렬 6트랙(V5-A~F) owned_paths 15쌍 전수 비교(glob `**` 포함) → 겹침 0건.
- 이 문서는 **문서 작성만** 했다: `kwakyun/campus-major-tutoring` 코드 수정·커밋·PR·머지 0건, 브랜치 생성 0건, 기존 노션 페이지 수정 0건. 저장소는 `scratch/cmt-v4-diag` 읽기 전용 클론으로 확인했다.
- 작성 산출물: `drafts/campus-major-tutoring-v5-1-orchestrator-prompt-2026-12-26.md` (이 문서).
