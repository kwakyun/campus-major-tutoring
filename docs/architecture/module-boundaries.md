# 모듈 경계 규칙 및 고응집·저결합 가이드 (`module-boundaries.md`)

> 상태: **V5.1 계약 동결 (2026-12-26)** · 자동 검사 게이트: **CI Gate 7 (`pnpm check:boundaries`)**
> 검사 스크립트: [`scripts/check-module-boundaries.mjs`](../../scripts/check-module-boundaries.mjs)

## 1. 핵심 원칙

`apps/api`는 도메인 경계(`apps/api/src/modules/<domain>`)를 갖는 모듈형 모놀리스다. 모듈 간 통신은 오직 아래 3가지 공식 계약으로만 수행한다.

1. 타 모듈이 export한 `*.service.ts`
2. 공용 포트(`apps/api/src/common/ports/**`) 또는 도메인 포트(`*.port.ts`)의 인터페이스 + `Symbol` DI 토큰
3. 계약 스키마(`packages/contracts/openapi.yaml`) 및 공용 타입(`*.types.ts`, `*.policy.ts`)

---

## 2. 강제 경계 규칙 (B1 ~ B9)

| 규칙 | 검사 대상 | 강제 내용 | 위반 예시 | 검사 수단 |
|---|---|---|---|---|
| **B1 교차 모듈 import 제한** | `apps/api/src/modules/<X>/**` (`*.spec.ts`, `*.e2e-spec.ts`, `apps/api/test/**` 제외) | 타 모듈 `<Y>`(`Y !== X`)로 가는 import는 `*.service`, `*.port`, `*.types`, `*.policy`, `*.module`(단 `*.module.ts` 파일에서만), 그리고 auth 공용 가드/데코레이터(`auth/session.guard`, `auth/session-user`, `auth/current-user.decorator`, `auth/roles.guard`, `auth/operator-permission.guard`)만 허용. 타 모듈의 `*.controller`, `*.repository`(`*.repository.port` 제외), `pg-*.repository`, 내부 구현 파일 import 금지. **추가(V5.1)**: `modules/classroom/**` ↔ `modules/safety/**` 간 상호 import는 모든 파일(`*.service`·`*.types`·`*.module` 포함) 전면 금지(웹 HTTP + `common/ports/**` 경유). | `admin.service` → `booking.repository`, `classroom.service` → `safety.service` | G7 (`check:boundaries`) |
| **B2 포트 순수성** | `**/*.port.ts`, `apps/api/src/common/ports/**` | `@nestjs/*`, `pg` import 전면 금지. `common/ports/**`는 `modules/**`의 값 import 금지(`import type`만 허용). 도메인 `*.port.ts`는 `*.types`·`session-user` 또는 `import type` 외의 서비스/컨트롤러/저장소/모듈 구현 import 금지. | 포트 파일에서 `@Injectable()` 또는 `pg` import | G7 (`check:boundaries`) |
| **B3 DB 접근 격리** | `apps/api/src/**` | `pg` 패키지 import는 `apps/api/src/common/persistence/postgres/**`에서만 허용. 그 외 모듈·저장소는 `PgPoolService` 또는 `PG_POOL` 주입만 사용. | 도메인 모듈에서 `import { Pool } from "pg"` | G7 (`check:boundaries`) |
| **B4 웹 계층 격리** | `apps/web/src/app/**` | `apps/web/src/app/<segment>/**`에서 다른 라우트 폴더(`apps/web/src/app/<other-segment>/**`)로 가는 상대경로 import 금지. 공용 컴포넌트는 `apps/web/src/components/**`, 라우트 전용 컴포넌트는 같은 라우트의 `_components/**`, 공용 API/유틸은 `apps/web/src/lib/**` 사용. | `courses/page.tsx` → `../tutor/.../page` | G7 (`check:boundaries`) |
| **B5 외부 네트워크 격리** | `apps/api/src/modules/**` (테스트 제외) | `fetch(`, `axios`, `node:http`, `node:https`, `http`, `https` 직접 호출/import 금지. **예외 3곳만 허용**: `modules/ai-studio/**/providers/**`, `modules/badge-ledger/**/anchor/**`, **`modules/safety/**/anchor/**`** (모두 기본 모드 `disabled`/`off`에서는 외부 호출 0). | 서비스에서 직접 `fetch("https://...")` | G7 (`check:boundaries`) |
| **B6 순환 import 0** | `apps/api/src/modules/**` (테스트 제외) | 런타임 import 그래프(TypeScript `import type` 제외)에서 DFS 순환 0건. `*.module.ts` 간 NestJS 순환 의존도 금지. | `A.service` → `B.service` → `A.service` | G7 (`check:boundaries`) |
| **B7 계약 우선** | NestJS 컨트롤러 전체 | 모든 공개/업무 컨트롤러 라우트는 `packages/contracts/openapi.yaml`에 동일한 method/path가 active 상태로 선언되어야 하며, `Error.code` enum은 `apps/api/src/common/errors.ts`와 1:1 일치해야 한다. | OpenAPI 없는 신규 `@Get()` 라우트 | G1 (`contracts:check`) |
| **B8 오브젝트 스토리지 SDK 격리** | `apps/api/src/**` (테스트 제외) | `@aws-sdk/*` 패키지 import는 **`apps/api/src/common/storage/**`**에서만 허용한다. 도메인 모듈(`modules/**`)은 `ObjectStoragePort`(`OBJECT_STORAGE` 토큰)만 주입해 사용한다. | `classroom.service` → `@aws-sdk/client-s3` | G7 (`check:boundaries`) |
| **B9 공용 정책·필터 순수성** | `apps/api/src/common/policy/**`, `apps/api/src/common/contact-filter/**` | `modules/**` 런타임 import 및 `pg` import 금지. | `policy-params.ts` → `modules/booking/...` | G7 (`check:boundaries`) |

---

## 3. 고응집 · 저결합 리뷰 체크리스트 (PR 리뷰 · W3 보고서 필수)

PR 머지 전과 W3 최종 검증 보고서 작성 시 아래 5개 항목을 확인한다.

1. **모듈 응집성**: 새 코드는 자기 도메인 모듈 폴더 안에 둔다. 공용화(`apps/api/src/common/**`) 승격은 **3곳 이상에서 중복**될 때만 제안한다.
2. **계약 기반 타입 호출**: 모듈 간 호출은 export된 서비스·포트 인터페이스의 정식 타입만 사용하며 `as any`로 경계를 우회하지 않는다.
3. **소유 경로(`owned_paths`) 준수**: 각 트랙 PR의 `git diff --stat`에 자기 `owned_paths` 외부 파일 수정이 **0건**이다(W2-E·W2-F의 `openapi.yaml` 담당 operation `x-status: planned` 1줄 제거 예외 외 0건).
4. **계약 사전 등록**: 신규 엔드포인트는 `packages/contracts/openapi.yaml`에, 신규 공용 포트는 `apps/api/src/common/ports/**`에 동결된 이름을 그대로 따른다.
5. **테스트 경계 준수**: 신규 통합·E2E 테스트는 모듈 경계를 넘을 때 export된 서비스 또는 HTTP 엔드포인트로만 호출한다(타 모듈 repository 직접 import 금지, 기존 기준선 spec 예외 제외).

---

## 4. 실행 방법

```bash
pnpm check:boundaries
```

- 위반 0건이면 검사 파일 수와 함께 종료 코드 `0`을 반환한다.
- 위반이 있으면 `[규칙코드] 파일경로:라인 — 위반 사유` 형식으로 전체 목록을 출력하고 종료 코드 `1`로 실패한다.
