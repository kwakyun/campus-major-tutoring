# 파일럿 스테이징 Docker Compose 운영 런북 (`pilot-staging-compose.md`)

> 대상 서비스: 전공한시간 (`campus-major-tutoring`)  
> 목적: 자체 호스팅 리눅스/로컬 서버에서 PostgreSQL 16 + 자동 마이그레이션 + API + Web 4개 서비스를 1커맨드로 기동하고 검증한다.

---

## 1. 사전 준비

### 1.1 필수 소프트웨어
- **Docker Engine** 24+ 및 **Docker Compose v2** (`docker compose version`으로 확인)
- 외부 노출 시 리버스 프록시(Nginx/Caddy 등)에서 TLS(HTTPS)를 종단하고, `.env`의 `NEXT_PUBLIC_API_BASE_URL` 및 `CORS_ALLOWED_ORIGINS`를 실제 도메인에 맞춘다.

### 1.2 환경변수 파일(`.env`) 준비
저장소 루트에서 `.env.example`을 바탕으로 `.env`를 생성한다. **`.env` 파일은 절대 Git에 커밋하지 않는다.**

```bash
# 값이 비어 있는 키의 줄 끝 주석을 지우면서 복사한다 (Linux / macOS / Git Bash)
sed -E 's/^([A-Z0-9_]+=)[[:space:]]+#.*$/\1/' .env.example > .env
```

> **주의 — 값이 빈 줄 끝에 주석을 달지 않는다**: Docker Compose는 `KEY=     # 설명`처럼 값이 빈 줄의 주석을 **값으로 읽는다**. 현재 `.env.example`은 이런 키의 설명을 윗줄에 두므로 `cp`로 복사해도 결과가 같고, 위 `sed`는 안전장치다. `.env`를 직접 고칠 때도 설명은 윗줄에 쓴다.

`.env.example`은 로컬 개발용이라 `APP_ENV=local`, `STORAGE_MODE=local`이다. 스테이징으로 띄우려면 `.env`에서 아래 두 값을 바꾼다:

```dotenv
APP_ENV=staging
STORAGE_MODE=r2
```

아래 표에서 **필수**인 비밀값은 기동 전 반드시 교체한다. 랜덤 시크릿은 32바이트 이상으로 만든다:

```bash
# 랜덤 시크릿 생성 예시 (Linux / macOS / Git Bash)
openssl rand -hex 32
```

| 환경변수 | 필수 교체 여부 | 설명 |
|---|---|---|
| `POSTGRES_PASSWORD` | **필수** | PostgreSQL 16 `postgres` 사용자 비밀번호 |
| `SESSION_COOKIE_SECRET` | **필수** | 세션 쿠키 HMAC 서명 비밀키 (32바이트 이상 랜덤 권장) |
| `SEASON_PSEUDO_PEPPER` | **필수** | 시즌 배지 가명화 해시 페퍼 (`APP_ENV=production`에서 미설정 시 스냅샷 거부) |
| `NEXT_PUBLIC_API_BASE_URL` | 도메인 사용 시 | 브라우저가 호출하는 API 주소 (기본 `http://localhost:4000`, Web 이미지 빌드 시점 `ARG`로 주입됨) |
| `CORS_ALLOWED_ORIGINS` | 도메인 사용 시 | 웹 오리진 허용 목록 (기본 `http://localhost:3000`, 쉼표 구분) |

#### V5.1 환경변수 (`APP_ENV=staging` / `production` 기준)

| 환경변수 | 필수 여부 | compose 기본값 | 설명 |
|---|---|---|---|
| `STORAGE_MODE` | **필수** | `r2` | 학습방 첨부 저장소. staging/production에서 `local`은 부팅 거부 |
| `R2_ACCOUNT_ID` · `R2_BUCKET` · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` | **필수** | 없음 | Cloudflare R2 비공개 버킷 자격증명 4종 |
| `R2_ENDPOINT` | 선택 | 없음 | 비우면 `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `STORAGE_MAX_FILE_BYTES` · `STORAGE_MAX_ROOM_BYTES` · `STORAGE_SIGNED_URL_TTL_SECONDS` | 선택 | `20971520` · `209715200` · `300` | 파일당 20MB · 방당 200MB · 서명 URL 300초 |
| `CHECKIN_CODE_SECRET` | **필수** | 없음 | 체크인 6자리 코드 HMAC 키 (32바이트 이상 랜덤). `.env.example`에는 빈 값으로 있으므로 반드시 채운다. 없거나 32자 미만이면 결제 확정·체크인이 `409`로 거부된다 |
| `COMPLETION_PSEUDO_PEPPER` | **필수** | 없음 | 완료 증명 가명 ID 해시 페퍼 (32바이트 이상 랜덤) |
| `POLICY_CHECKIN_MIN_ELAPSED_MIN` · `POLICY_CHECKIN_REMINDER_BEFORE_MIN` · `POLICY_CHECKIN_REMINDER_AFTER_MIN` · `POLICY_TUTOR_NOSHOW_GRACE_MIN` · `POLICY_DEPOSIT_RATE_PERCENT` · `POLICY_POST_CONFIRM_WINDOW_HOURS` · `POLICY_DISPUTE_GRACE_HOURS` · `POLICY_CANCEL_FREE_HOURS_BEFORE` · `POLICY_NOSHOW_STRIKE_LADDER` · `POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON` | **필수 (10종)** | 없음 | 팀이 확정한 정책값 |
| `POLICY_MIN_TOTAL_PRICE_KRW` · `POLICY_ARCHIVE_RETENTION_MONTHS` | 미정 허용 | 없음 | 비워 두면 비활성 |
| `COMPLETION_ANCHOR_MODE` · `COMPLETION_ANCHOR_CHAIN_ID` | 선택 | `off` · `84532` | 완료 증명 앵커. Base Sepolia 전용 |
| `COMPLETION_ANCHOR_CONTRACT_ADDRESS` · `COMPLETION_ANCHOR_RPC_URL` | 앵커 사용 시 | 없음 | 배포한 `CompletionRegistry` 주소와 RPC |

> **정책값 주의**: `.env.example`의 `POLICY_*` 숫자는 **미확정 제안값**이다. 그대로 두면 누락 검사를 통과하므로, 스테이징 전에 확정값인지 하나씩 확인한다.

값을 준비하는 절차는 [`docs/qa/v5-1-release-checklist.md`](../qa/v5-1-release-checklist.md) §2(R2) · §3(완료 증명·시크릿) · §4(정책 확정값)를 따른다.

> **참고 (`NEXT_PUBLIC_API_BASE_URL` 변경 시)**: Next.js 공개 환경변수는 빌드 시점에 번들에 포함되므로, 주소를 바꿨다면 `docker compose up -d --build web`으로 웹 이미지를 다시 빌드해야 한다.

---

## 2. 원커맨드 기동 및 서비스 기동 순서

저장소 루트에서 아래 명령으로 전체 스택을 빌드·기동한다:

```bash
docker compose up -d --build
```

`docker-compose.yml`은 `depends_on` 헬스체크 조건을 통해 다음 순서로 안전하게 기동된다:

1. **`postgres` (`postgres:16-alpine`)**: `pg_isready` 헬스체크가 `healthy`가 될 때까지 대기. 데이터는 명명 볼륨 `pgdata`에 영구 저장.
2. **`migrate` (1회성 잡, `restart: "no"`)**: `postgres`가 `healthy`가 되면 `node scripts/run-migrations.mjs`를 실행해 `db/migrations/0001~0012*.sql`을 순서대로 멱등 적용한 뒤 종료 코드 `0`으로 완료.
3. **`api` (`apps/api/Dockerfile`, 포트 `4000`)**: `postgres(healthy)` 및 `migrate(completed_successfully)` 이후 기동. `PERSISTENCE_MODE=postgres`로 연결하며, 교재 PDF 출력 디렉터리 `/app/var/textbook-exports`는 명명 볼륨 `textbook-exports`에 마운트.
4. **`web` (`apps/web/Dockerfile`, 포트 `3000`)**: `api(healthy)` 이후 기동.

---

## 3. 헬스체크 및 기동 검증

```bash
# 1) 컨테이너 상태 확인 (postgres/api/web: Up (healthy), migrate: Exited (0))
docker compose ps

# 2) API 헬스체크 응답 확인
curl -fsS http://localhost:4000/health

# 3) Web 응답 확인 (HTTP 200)
curl -fsSI http://localhost:3000

# 4) 실시간 로그 점검
docker compose logs -f api web
```

`migrate`가 실패해 `api`가 뜨지 않는 경우 아래 명령으로 마이그레이션 오류 로그를 확인한다:

```bash
docker compose logs migrate
```

---

## 4. 선택: 파일럿 데모 시드 적재 (허구 데이터)

> **경고 — 운영 DB 실행 금지**: `db/seeds/demo-pilot.sql`과 `db/seeds/dev.sql`은 100% 허구 데이터다. **실제 사용자 데이터가 존재하는 운영 DB에서는 절대 실행하지 않는다.**

시연·스테이징 검증 환경에서만 실행 중인 `api` 컨테이너 내부에서 데모 시드를 적재할 수 있다 (`ON CONFLICT DO NOTHING` 기반 멱등 실행):

```bash
docker compose exec api node scripts/run-seed.mjs db/seeds/demo-pilot.sql
```

- `scripts/run-seed.mjs`는 보안상 `db/seeds/` 하위의 `.sql` 파일만 허용하며, 상위 경로 탈출(`..`)이나 비-`.sql` 파일은 즉시 거부한다.
- 인자 없이 `node scripts/run-seed.mjs`를 실행하면 기본 개발 시드(`db/seeds/dev.sql`)가 적용된다.

---

## 5. 백업 · 복구 · 종료

### 5.1 PostgreSQL 논리 백업 (`pg_dump`)
```bash
# 현재 시점 SQL 백업 파일 생성 (호스트 로컬 저장, Git 커밋 금지)
docker compose exec -T postgres pg_dump \
  -U "${POSTGRES_USER:-postgres}" \
  "${POSTGRES_DB:-campus_major_tutoring}" \
  > "backup-$(date +%Y%m%d-%H%M%S).sql"
```

### 5.2 안전한 종료 (데이터 보존)
```bash
# 컨테이너·네트워크만 종료하며 pgdata / textbook-exports 볼륨은 보존
docker compose down
```

> **주의**: `docker compose down -v`는 `pgdata`와 `textbook-exports` 볼륨을 **영구 삭제**하므로, 초기화를 의도한 스테이징 리셋 외에는 사용하지 않는다.

---

## 6. 안전 가드 및 운영 제약사항

1. **실결제 차단 (`PAYMENT_MODE=fake` 고정)**
   - `docker-compose.yml`은 `PAYMENT_MODE: fake`로 고정되어 있다.
   - `docs/qa/v4-release-checklist.md` §6의 **D1(사업자등록·통신판매업 신고) · D2(PG 계약·정산 구현) · D3(미정 정책값 확정)**이 모두 완료되기 전까지 `PAYMENT_MODE=live`로 전환하지 않는다.
2. **`APP_ENV=production` 부팅 가드**
   - `APP_ENV=production`으로 실행 시 `AUTH_TEST_BYPASS=true`가 설정되어 있으면 API 서버가 부팅 단계에서 즉시 종료된다(`AUTH_TEST_BYPASS` 미설정 또는 `false` 유지 필수).
   - `APP_ENV=production`에서는 `SESSION_COOKIE_SECRET`과 `SEASON_PSEUDO_PEPPER`를 반드시 32바이트 이상 랜덤 시크릿으로 주입해야 한다.
3. **V5.1 환경변수 가드 (`APP_ENV=staging` / `production`)**

   | 상황 | API 동작 |
   |---|---|
   | `STORAGE_MODE=local` | **부팅 거부** |
   | `STORAGE_MODE=r2`인데 R2 자격증명 4종 중 하나라도 없음 | **부팅 거부** (누락된 키 이름을 로그에 출력) |
   | 필수 `POLICY_*` 10종 중 하나라도 없음 | 부팅되고 `/health`도 정상이지만, 결제 확정·체크인처럼 정책값을 읽는 요청이 `500`으로 실패 |

   - `/health`가 정상이어도 정책값 누락은 드러나지 않는다. 기동 후 `docker compose logs api | grep "Missing required policy env"`로 확인하고, 예약 결제와 체크인을 한 번씩 실행해 본다.
   - compose는 정책값과 비밀값에 기본값을 두지 않는다. 미확정 제안값이 운영 상수로 굳는 것을 막기 위해서다.
   - `APP_ENV=local`로 띄우면 `STORAGE_MODE=local`을 쓸 수 있지만, 저장 경로에 볼륨이 없어 컨테이너를 다시 만들면 첨부 파일이 사라진다.
4. **온체인 앵커·SBT 테스트넷 전용 (Base Sepolia `84532`)**
   - 기본값은 `SEASON_ANCHOR_MODE=off`, `SEASON_SBT_MODE=off`, `COMPLETION_ANCHOR_MODE=off`다.
   - 테스트넷 검증을 켤 때도 **Base Sepolia(`chainId: 84532`) 전용**으로만 사용하며, **Base 메인넷(`chainId: 8453`) 배포·연동은 절대 금지**한다.
5. **AI 제공자 기본 비활성 (`AI_PROVIDER_MODE=disabled`)**
   - 기본값은 `disabled`(무료 규칙 기반 폴백)다. 유료 Gemini API를 활성화할 때만 `AI_PROVIDER_MODE=gemini`와 `GEMINI_API_KEY`를 주입한다(월 쿼터 초안 20·교재 2, 하드캡 30·3 적용).
6. **런타임 참고 (`pg` 의존성 및 Typst PDF)**
   - `pg` 패키지가 루트 `devDependencies`에 위치하므로 `apps/api/Dockerfile`은 `--prod` 제거 없이 워크스페이스 전체 `node_modules`를 유지해 `PERSISTENCE_MODE=postgres` 런타임 안정성을 보장한다.
   - 컨테이너 이미지에 Typst 바이너리가 포함되지 않은 경우 AI② 교재 PDF 요청은 안전하게 폴백/실패 처리되며, 실 PDF 컴파일이 필요하면 `docs/qa/v4-release-checklist.md` §3 절차에 따라 Typst `0.14.2`를 배치한다.
