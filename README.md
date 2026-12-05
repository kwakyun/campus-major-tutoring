# 전공한시간 (campus-major-tutoring)

검증된 대학생 튜터와 학습자를 1:1로 연결하는 전공 튜터링 서비스입니다.
수업 이력을 블록체인 증명서·뱃지로 남겨 취업 경력으로 활용할 수 있는 서비스를 목표로 합니다.

> **현재 상태:** MVP를 마치고 정식 서비스로 전환하는 중입니다. 결제·인증·저장소 일부는 아직 로컬 개발용 구현입니다.
> MVP 시점의 전체 코드와 문서는 git 태그 `mvp-final`에, 사업 자료와 디자인 시안은 `archive/mvp/`에 보관되어 있습니다.

## 목표 기능

| 영역 | 내용 |
|---|---|
| 블록체인 결제 | 수업료 에스크로와 정산 |
| 튜터 신원 확인 | 영지식증명으로 개인정보 노출 없이 "○○대 ○○학과 재학"만 증명 |
| AI 인증 시험 | 커리큘럼 기반 시험을 AI가 등록하고, 튜터·학습자 모두 당일에 퀴즈 형식으로 응시 |
| 증명서·뱃지 | 블록체인 기반 과외 증명서 발급, 후기·시험 결과에 따른 브론즈/실버/골드 뱃지 토큰 |
| 수요 분석 (유료) | 학습자 요청을 RAG로 분석해 튜터에게 수요 제공, 요청 항목 열람, 소비 트렌드 분석 |
| 커리큘럼 자동 생성 (유료) | AI 커리큘럼 생성 |

## 디렉터리 구조

```text
campus-major-tutoring/
├── apps/
│   ├── api/            # NestJS 업무 서버 (포트 4000)
│   └── web/            # Next.js 14 웹 프론트엔드 (포트 3000)
├── packages/
│   ├── contracts/      # OpenAPI·이벤트 계약 명세
│   ├── domain/time/    # 시간대 겹침 판정 등 순수 도메인 로직
│   └── ui/             # 공통 UI 컴포넌트
├── db/
│   ├── migrations/     # PostgreSQL 스키마 마이그레이션
│   └── seeds/          # 로컬 개발용 시드 (허구 데이터)
├── docs/               # 아키텍처·정책·API 문서
├── tests/              # 통합·e2e 테스트
├── scripts/            # 마이그레이션·시드 실행 스크립트
└── archive/mvp/        # MVP 사업 자료·디자인 시안 보관
```

## 시작하기

### 요구 사항
- Node.js 22 LTS (`.nvmrc` 참고)
- pnpm 10 (`corepack enable`로 활성화)

### 설치 및 실행
```powershell
corepack enable
pnpm install
Copy-Item .env.example .env

# 터미널 1 — API 서버
pnpm run dev:api

# 터미널 2 — 웹
pnpm run dev:web
```

- 웹: http://localhost:3000
- API 헬스체크: http://localhost:4000/health

### 로컬 개발용 로그인
실제 인증이 연동되기 전까지 `APP_ENV=local`에서만 개발용 세션을 쓸 수 있습니다. 운영 환경에서는 서버가 이 세션을 거부합니다.
`/login`에서 아래 키 중 하나를 선택하세요.

| 세션 키 | 역할 |
|---|---|
| `dev-learner-prep` | 학습자 (편입·전과 준비생) |
| `dev-learner-enrolled` | 학습자 (재학생) |
| `dev-tutor` | 튜터 |
| `dev-operator` | 운영자 |

## 스크립트

```powershell
pnpm run typecheck          # 전체 타입 검사
pnpm run build              # 전체 빌드
pnpm run test               # 테스트
pnpm run db:migrate         # DB 마이그레이션
pnpm run db:seed            # 로컬 개발용 시드
pnpm run contracts:generate # 계약 기반 클라이언트 생성
```
