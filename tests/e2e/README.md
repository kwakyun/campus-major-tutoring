# E2E(브라우저) 테스트

전공한시간 웹(`apps/web`)과 API(`apps/api`)를 실제 Chromium 브라우저로 연결해 핵심 사용자 여정을 검증하는 Playwright E2E 스위트다.

## 실행 방법

### 1) 브라우저 바이너리 설치 (최초 1회)

```bash
pnpm exec playwright install chromium
```

### 2) 워크스페이스 빌드 (`next start` 및 API `dist_app` 준비)

```bash
pnpm build
```

### 3) Playwright E2E 전체 실행

```bash
pnpm test:e2e
```

- `playwright.config.ts`의 `webServer` 2종이 자동으로 아래 서버를 기동한다(기본값은 항상 신규 기동, 기존 서버 재사용이 필요할 때만 `E2E_REUSE_SERVER=true` 설정):
  - API: `http://localhost:4000` (`E2E_API_PORT`로 포트 변경 가능, `PERSISTENCE_MODE=memory`, `PAYMENT_MODE=fake`, `AI_PROVIDER_MODE=disabled`, `SEASON_ANCHOR_MODE=off`)
  - Web: `http://localhost:3000` (`E2E_WEB_PORT`로 포트 변경 가능, `NEXT_PUBLIC_API_BASE_URL=http://localhost:${E2E_API_PORT ?? 4000}`)
- 로컬 3000/4000 포트가 이미 점유된 환경에서는 `NEXT_PUBLIC_API_BASE_URL=http://localhost:4100`으로 빌드한 뒤 `E2E_API_PORT=4100 E2E_WEB_PORT=3100 pnpm test:e2e`로 우회 실행할 수 있다.
- 모든 요청은 `localhost` 오리진 조합(`3000` ↔ `4000`, 또는 지정 포트)으로 동작해 `SameSite=Lax` + `credentials: "include"` 쿠키 인증이 정상 유지된다.

## 시나리오 4종

1. **`tests/e2e/auth-flow.spec.ts`** — 인증 흐름
   - `/login` 오입력(잘못된 비밀번호) 시 `role="alert"` 오류 경고 표시 확인
   - `learner-enrolled@campus.ac.kr` 로그인 → `/courses` 이동 → 로그인 상태 확인 → 로그아웃 및 `/auth/me` 세션 해제(401) 확인
   - `tutor-verified@campus.ac.kr` 로그인 → `/tutor/dashboard` 진입 확인
2. **`tests/e2e/discovery-and-search.spec.ts`** — 탐색 · 검색 · 리다이렉트
   - 홈(`/`) 모바일 뷰포트(`360×800`) 가로 오버플로 없음 확인
   - `/courses` 동의어 검색(`자구` → 자료구조 수업 노출) 및 미존재 키워드 0건 안내 + 학습 요청 유도 CTA 확인
   - 수업 상세(`/courses/[id]`) 이동 확인
   - `/bookings` 진입 시 404 없이 역할별 목록 또는 로그인으로 리다이렉트 확인
3. **`tests/e2e/booking-and-mock-checkout.spec.ts`** — 협의 · 예약 · 모의결제
   - 학습자 로그인 → 공개 수업 협의·제안 → 상대 튜터(`tutor-verified@campus.ac.kr`) API 동의 보조 → 협의방에서 예약 생성
   - `/bookings/[id]/checkout` 모의결제/테스트 안내 문구 확인 → 에스크로·프리랜서 필수 동의 체크 → 모의결제 실행
   - `/bookings/[id]/confirmation` 이동 및 영수증 번호(`RCP-`) 확인
4. **`tests/e2e/tutor-profile-and-badge-ui.spec.ts`** — 튜터 프로필 · 시즌 활동 배지 UI
   - `/tutors/seed-tutor-0003` 기본 shadow 모드 배지 미표시 확인
   - 활성 시즌 + 배지 0건 모킹 시 `"이번 시즌 활동 대기"` 중립 상태 확인
   - 활성 배지 1건 모킹 시 배지 칩·`"온체인 검증됨"` 확인, 모달 열기 전 기본 화면 금지 용어(`지갑 주소`, `가스비`, `NFT`, `SBT`, `머클`, `정책 해시`) 0건 확인, `"왜 이 등급인지"` 모달 3줄 요약·고정 고지문·접힌 `"활동 기록 확인"` 외부 원장 링크(`href`)·ESC 닫힘 확인

## CI 연동

`.github/workflows/ci.yml`의 `browser-e2e` 잡이 PR/Push마다 Ubuntu 환경에서 Chromium을 설치하고 `pnpm build` → `pnpm test:e2e`를 실행한다. 실패 시 `playwright-report/` 아티팩트를 7일간 업로드한다.
