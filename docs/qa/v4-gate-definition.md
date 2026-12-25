# V4 검증 게이트 정의 및 통과 기준

작성: Wave 0 (`wave0-baseline-audit-and-ci`) · 기준선: `main` @ `6e1f276`

## 1. 필수 검증 게이트 (모든 PR 공통)

모든 Wave / Track PR은 아래 6개 명령을 실제로 실행하고 종료 코드 `0`을 확인해야 한다.

| 게이트 | 명령 | 검증 내용 | 통과 기준 |
|---|---|---|---|
| G1 | `pnpm contracts:check` | `packages/contracts/openapi.yaml`과 NestJS 컨트롤러 라우트·오류 코드 일치 | 종료 코드 `0`, 미일치 0건 |
| G2 | `pnpm typecheck` | 전체 워크스페이스 TypeScript 정적 타입 검사 | 종료 코드 `0`, 타입 오류 0건 |
| G3 | `pnpm lint` | `apps/api`(ESLint) 및 `apps/web`(`next lint`) 정적 분석 | 종료 코드 `0`, ESLint error 0건 |
| G4 | `pnpm build` | `packages/domain/time`, `apps/api`, `apps/web` 프로덕션 빌드 | 종료 코드 `0` |
| G5 | `pnpm --filter @campus-major-tutoring/api test` | API E2E 테스트 (`apps/api/test/*.e2e-spec.ts`) | 종료 코드 `0`, 실패 0, 스킵 0 |
| G6 | `pnpm test:unit` | 루트 단위·통합 테스트 (`vitest run`) | 종료 코드 `0`, 실패 0, 스킵 0 |

## 2. 조건부 검증 게이트 (PostgreSQL / DB 스키마·시드 작업)

| 게이트 | 명령 | 대상 | 통과 기준 |
|---|---|---|---|
| G-PG1 | `pnpm db:migrate` (2회 실행) | DB 마이그레이션 추가·수정 PR 및 CI `db-schema` job | 1차 적용 성공 + 2차 재실행 시 멱등(`skip`)으로 종료 코드 `0` |
| G-PG2 | `pnpm db:seed` | DB 마이그레이션·시드 PR 및 CI `db-schema` job | 허구 데이터 시드 적용 종료 코드 `0` |
| G-PG3 | `PERSISTENCE_MODE=postgres DATABASE_URL=... pnpm test:pg` | Wave 1 Track 1·2 및 영속화 관련 PR, CI `db-schema` job | 실 PostgreSQL 16 환경에서 종료 코드 `0` (로컬에 `DATABASE_URL`이 없으면 테스트 파일이 명시적 skip 사유를 출력하되, CI `db-schema` job에서는 반드시 실제 실행·통과해야 함) |

## 3. 금지되는 게이트 우회 행위

1. **스킵 0 원칙:** 기존 테스트를 `.skip` / `.todo`로 바꾸거나 삭제해 통과 처리하는 것을 금지한다.
2. **Assertion 약화 0 원칙:** 실패하는 기대값(HTTP 상태, 오류 코드, 금액·수수료, 동시성 제약 등)을 느슨하게 바꾸는 것을 금지한다.
3. **미실행 허위 보고 금지:** 실제로 실행하지 않은 명령은 PR 템플릿 체크박스에 체크하지 않는다. 실행 환경 제약이 있으면 사유를 그대로 기록한다.
4. **소유 경로 이탈 0 원칙:** 각 트랙 PR은 `git diff --stat` 기준으로 자기 `owned_paths` 내 파일만 변경해야 한다.
5. **계약 우선 원칙:** OpenAPI 스키마나 엔드포인트를 변경하는 트랙(Wave 2A 등)은 `packages/contracts/openapi.yaml` 수정 후 `pnpm contracts:generate` → `pnpm contracts:check`를 반드시 통과해야 한다.

## 4. CI 자동화 매핑 (`.github/workflows/ci.yml`)

- **`verify` job** (Node 22, pnpm 10.28.0): `pnpm install --frozen-lockfile` 후 G1 → G2 → G3 → G4 → G5 → G6 순서대로 실행.
- **`db-schema` job** (Node 22, pnpm 10.28.0, `postgres:16` 서비스): `pnpm install --frozen-lockfile` 후 G-PG1(2회) → G-PG2 → G-PG3 실행.
- 트리거: `pull_request`, `push` (`main`), `workflow_dispatch`.
