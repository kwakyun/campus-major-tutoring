## 요약

- Wave / Track: (예: Wave 0 / `wave0-baseline-audit-and-ci`)
- 변경 목적:
- 주요 산출물:

## 소유 경로(`owned_paths`) 확인

- [ ] `git diff --stat`으로 지정된 `owned_paths` 외부 파일 수정 0건 확인
- [ ] 기존 `agent/v1-*`, `agent/v2-*`, `agent/v3-*` 및 `db/migrations/0001~0006` 미수정 확인

## 검증 게이트 실행 결과

> **규칙: 실행하지 않은 검증은 체크하지 않는다.** 미실행 또는 실패 항목은 아래 사유란에 그대로 기록한다.

- [ ] `pnpm contracts:check`
- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm build`
- [ ] `pnpm --filter @campus-major-tutoring/api test`
- [ ] `pnpm test:unit`
- [ ] `PERSISTENCE_MODE=postgres DATABASE_URL=... pnpm test:pg` (PostgreSQL 작업 트랙 또는 CI `db-schema` job)
- [ ] `pnpm db:migrate && pnpm db:seed` (DB 스키마/시드 변경 시)

### 실제 실행 결과 (종료 코드 · 테스트 수 · 소요 시간)

| 명령 | 종료 코드 | 테스트 수 / 요약 | 소요 시간 |
|---|---|---|---|
| `pnpm contracts:check` | | | |
| `pnpm typecheck` | | | |
| `pnpm lint` | | | |
| `pnpm build` | | | |
| `pnpm --filter @campus-major-tutoring/api test` | | | |
| `pnpm test:unit` | | | |

### 미실행·제한 항목 및 사유

- (없으면 "없음" 기재)

## 안전·경계 체크리스트

- [ ] 실결제(`PAYMENT_MODE=live`) 승인 호출·PG 키 추가 없음
- [ ] 실제 개인정보·신분증/학생증 원본 수집·저장 경로 없음 (시드는 허구 데이터만)
- [ ] 외부 유료 API 호출·자격증명·비밀키 커밋 없음
- [ ] `docs/decisions/policies.md`의 "제안(미정)" 정책값을 운영 상수로 확정하지 않음
