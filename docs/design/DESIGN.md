# 전공한시간 디자인 계약 — Chartreuse & Charcoal Editorial · Calm v5 (`DESIGN.md`)

> 상태: **V5.1 Wave 1 (`V5-0`) 계약 동결 (2026-12-26)** · 구현 트랙: **V5-A (토큰·공용·홈·상세) · V5-B/C/D/E/F (도메인 화면)**
> 원본 기준: `docs/design/stitch-v5-1-DESIGN.md` + `docs/design/v5-1-orchestrator-prompt.md` (D-V51-1 ~ D-V51-4)

---

## 1. 브랜드 & 스타일 방향 — Calm v5

따뜻한 종이 질감의 크림 표면(`#FBF9F4`), 깊은 차콜 잉크(`#121316`), 절제된 소프트 라임(`#D8EE6F`) 포인트로 구성된 캠퍼스 에디토리얼 마켓플레이스 톤을 따른다.

- **Warm Neutral Canvas**: 페이지 바탕 `#FBF9F4`, 히어로·묶음 섹션 `#F5F3EC`, 카드·입력 `#FFFFFF`, 선택적 중립 `#F3F3F7`. 차가운 회색·파랑·보라 계열 브랜드 포인트 금지.
- **Restrained Lime Accent**: 소프트 라임 `#D8EE6F`는 **작은 면적**(칩·배지·키워드 밑줄 강조·작은 활성 상태)에만 사용한다. 큰 배경 면·형광 발광 금지.
- **Charcoal Structure**: `#121316`(제목·주 버튼·아이콘), `#1C1E21`(보조 다크 표면), `#2A2D32`(호버·다크 보더).
- **Pill & Pebble Geometry**: 버튼·입력·칩·태그는 완전 필(`9999px`), 카드는 페블(`24px`), 히어로·대형 모듈은 `32px`.
- **Quiet Depth**: 글로우·blur 헤일로·네온·그라데이션 금지. 톤 계층 + `1px solid #E8E6DF` 보더 + 절제된 4단 그림자로만 깊이를 표현한다.

---

## 2. 컬러 토큰 및 `globals.css` `:root` 매핑 (동결)

V5-A는 `apps/web/src/app/globals.css`의 기존 CSS 변수 이름을 유지하고 값을 아래 Calm v5 토큰으로 재매핑한다.

### 2.1 표면 · 잉크 · 브랜드 · 보더 토큰

| CSS 변수 (`globals.css`) | Calm v5 토큰명 | 값 | 용도 |
|---|---|---|---|
| `--bg` | `surface-cream` | `#FBF9F4` | 페이지 기본 바탕 |
| `--surface` | `surface-white` | `#FFFFFF` | 카드·모달·입력 표면 |
| `--surface-subtle` | `surface-ivory` | `#F5F3EC` | 히어로·묶음 섹션·기본 칩 배경 |
| `--surface-neutral` | `surface-subtle` | `#F3F3F7` | 선택적 중립 보조 배경 |
| `--ink` | `charcoal-deep` | `#121316` | 제목·주 버튼·아이콘·포커스 링 |
| `--ink-2` | `charcoal-light` | `#2A2D32` | 보조 제목·호버 보더 |
| `--ink-3` | `text-dim` | `#525965` | 캡션·메타(AA 4.5:1 이상) |
| `--text-main` | `text-main` | `#111827` | 본문 기본 텍스트 |
| `--text-muted` | `text-muted` | `#4B5563` | 보조 설명 텍스트 |
| `--line` | `border-subtle` | `#E8E6DF` | `1px` 카드·섹션 구분선 |
| `--line-strong` | `border-strong` | `#D5D3CC` | 강조 구분선·호버 보더 |
| `--line-input` | `border-input` | `#8F8C7E` | 입력 보더 기준 |
| `--brand` | `charcoal-deep` | `#121316` | 주 버튼 채움·핵심 구조 |
| `--brand-hover` | `charcoal-light` | `#2A2D32` | 주 버튼·다크 요소 호버 |
| `--brand-soft` | `soft-lime` | `#D8EE6F` | 작은 칩·배지·활성 상태 전용(큰 면 금지) |
| `--lime-border` | `lime-border` | `#BBD155` | 소프트 라임 보더 |
| `--accent` | `primary-olive` | `#566500` | 텍스트 링크·아이브로우·포커스 강조 |

### 2.2 상태 틴트 토큰

| 상태 | 배경 | 텍스트 | 보더 |
|---|---|---|---|
| Positive | `#EAF7DB` (`--positive-soft`) | `#325200` (`--positive`) | `#C5E69E` |
| Warning | `#FEF3C7` (`--warning-soft`) | `#92400E` (`--warning`) | `#FDE68A` |
| Critical / Danger | `#FEE2E2` (`--danger-soft`) | `#991B1B` (`--danger`) | `#FCA5A5` |
| Info | `#EEF2FF` (`--info-soft`) | `#1E3A8A` (`--info`) | `#C7D2FE` |
| Neutral | `#F5F3EC` | `#4B5563` | `#E2E2E6` |

### 2.3 컬러 사용 규칙

- 소프트 라임(`#D8EE6F`) 위 텍스트·아이콘 색은 **항상 `#121316`**(흰 글자 절대 금지).
- 다크 표면(`#121316` / `#1C1E21`) 위 텍스트는 `#FBF9F4` 또는 `rgba(255,255,255,0.82)`.
- 금액 표기는 `font-feature-settings: "tnum"`(tabular numerals)을 적용하고 차콜(`#121316`) 또는 올리브(`#566500`) 한 색만 사용한다(브라운 금지).
- 색만으로 상태를 전달하지 않고 아이콘·텍스트 라벨을 반드시 병행한다.

---

## 3. 타이포그래피 (Korean-first 스택 복원)

Stitch HTML이 영문 폰트를 1순위로 둔 것을 되돌려 **Pretendard Variable 1순위** 스택을 고정한다.

```css
--font-sans: "Pretendard Variable", "Pretendard", "Plus Jakarta Sans", "Noto Sans KR",
  -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", Roboto, sans-serif;
```

- 한국어 본문: `16px / 1.65`, `word-break: keep-all`.
- **굵기 상한 `700`**: H1·섹션 제목 `700`, 카드 제목 `600`, 배지·캡션 `500~600`. **`800`·`900` 전면 금지**.
- 제목 자간 `-0.02em`, 행간 `1.25`.

| 역할 | 크기 / 행간 | 굵기 | 자간 |
|---|---|---|---|
| `display-lg` (데스크톱 Hero H1) | `48px / 58px` | `700` | `-0.02em` |
| `display-lg-mobile` (모바일 H1) | `32px / 42px` | `700` | `-0.02em` |
| `headline-lg` (섹션 제목) | `28px / 36px` | `700` | `-0.02em` |
| `headline-md` | `22px / 30px` | `700` | `-0.02em` |
| `headline-sm` (카드 제목) | `18px / 26px` | `600` | `-0.01em` |
| `body-lg` | `18px / 29px` | `400` | `0` |
| `body-md` (기본 본문·입력) | `16px / 26px` | `400` | `0` |
| `body-sm` | `14px / 22px` | `400` | `0` |
| `label-lg` | `16px / 22px` | `600` | `0` |
| `label-md` | `14px / 20px` | `600` | `0` |
| `label-sm` (아이브로우·배지·캡션) | `13px / 18px` | `500~600` | `0.02em` (아이브로우) |

---

## 4. 레이아웃 · 라운드 · 그림자

- **레이아웃**: 최대 폭 `--max-width: 1240px`, 데스크톱 헤더 높이 `64px`, 8pt 간격 리듬, 섹션 간격 `64~96px`.
- **반응형(360px+ 필수)**: 데스크톱 12열 / 모바일 4열 유동, 모바일 바깥 여백 `1.25rem`, 최소 터치 타겟 `44px`, 가로 오버플로 `0`.
- **라운드 스케일**: `sm 10px` / `md 16px` / `lg 24px`(카드) / `xl 32px`(히어로·대형 모듈) / `full 9999px`(버튼·입력·칩·필).
- **그림자 4단(글로우 0건)**:
  - `xs`: `0 1px 3px rgba(18,19,22,.04)`
  - `sm`: `0 4px 12px rgba(18,19,22,.04)`
  - `md`: `0 8px 24px rgba(18,19,22,.06)`
  - `lg` (모달·시트 전용): `0 16px 40px -12px rgba(18,19,22,.10)`
- 카드는 `1px solid #E8E6DF` 보더와 `sm` 그림자를 병행한다.

---

## 5. 핵심 컴포넌트 규칙

1. **버튼 (필 `9999px`)**:
   - Primary: `#121316` 채움, `#FFFFFF` 텍스트, `padding: 0.875rem 2rem`, `16px/600`, hover `#D8EE6F` 배경 + `#121316` 텍스트(글로우 금지) 또는 `#2A2D32`.
   - Accent: `#D8EE6F` 채움, `#121316` 텍스트.
   - Ghost / Secondary: `#FFFFFF` 배경, `1.5px solid rgba(18,19,22,.15)`, `#121316` 텍스트, hover `#F5F3EC`.
   - Text link: 올리브 `#566500` + 화살표.
2. **입력 폼**: 완전 필(`9999px`), 높이 `52px`, `#FFFFFF`, `1px solid rgba(18,19,22,.12)`, `16px` 폰트(모바일 자동 확대 방지). 포커스: `outline: 2px solid #121316; outline-offset: 2px`(글로우 금지).
3. **수업 카드**: `#FFFFFF`, `24px` 라운드, `1px solid #E8E6DF`, `sm` 그림자, `24px` 패딩.
   - 콘텐츠 순서: 과목/계열 칩 → 제목(`600`) → 형태 배지(1:1 / 1:N) → 튜터명 + 재학 인증 배지 → 2×2 정보 블록(총 시간/가능 시간/생활권/형태) → **총액 가격(`총 N원`, tabular numerals)**.
4. **홈 히어로 (C안 1단 풀와이드)**: 아이보리 `#F5F3EC` 패널, `32px` 라운드, 우측 카드/aside 없음, H1 `전공자에게 배우는 딱 필요한 시간`, 검색 필(`전공 과목 검색`), 6과목 칩(`공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학`).
5. **수업 상세 우측 Sticky 요약 카드**: 데스크톱 `320px`, `24px` 라운드, `position: sticky; top: 80px`, `희망 수업료 총 N원`·에스크로 안내·주/보조 CTA. 모바일에서는 본문 흐름 안에 1회만 배치하고 하단 고정 바를 두지 않는다.
6. **모바일 플로팅 내비게이션**: 다크 차콜 필(`rgba(18,19,22,.94)` + `backdrop-filter: blur(20px)`), `position: fixed; bottom: 16px`, `border-radius: 9999px`, `max-width: 480px`, 아이템 `48px`, 활성 `#D8EE6F` + `#121316`, 비활성 82% white, **`1024px` 이상 숨김**. 이 위에 두 번째 고정 바 금지.

---

## 6. 총액 원칙 · 카피 · 시즌 배지 명칭 규칙 (D-V51-2 / D-V51-3 / D-V51-4)

- **총액 원칙 (D-V51-3)**: 모든 가격 표기는 **`총 X원`** / **`총 지불 희망 금액`** 단일 총액 기준을 사용한다. `시간당`, `/ 시간`, `/시간`, `시급`, `1시간당`, `(N분 기준)` 표현은 가격 문맥에서 0건. 비가격 속도 제한(AI 초안 쿼터)은 **`매 시간 N회`**로 표기한다.
- **튜터 호칭 (D-V51-2)**: H1·핵심 CTA는 **`전공자`**, 나머지 안내·카피는 **`전공 튜터`**를 사용한다. `선배`·`후배` 0건, 신규 `교육자` 호칭 증가 금지.
- **예시 과목·지역**: 히어로·예시 칩·검색 placeholder에 `파이썬` 하드코딩 금지(6과목 `공업수학·자료구조·회로이론·경제학원론·회계원리·유기화학` 사용). 생활권은 부산대학교 생활권(정문~부산대역·장전동·온천장·서면 등)만 사용.
- **시즌 배지 5등급 명칭 (D-V51-4)**:
  - `tierCode 1` (`SEASON_ACTIVE`): **`메이트 · 활동 중`**
  - `tierCode 2` (`SEASON_TOP_40`): **`튜터 · 상위 40%`**
  - `tierCode 3` (`SEASON_TOP_15`): **`프로 · 상위 15%`**
  - `tierCode 4` (`SEASON_TOP_5`): **`펠로우 · 상위 5%`**
  - `tierCode 5` (`SEASON_TOP_1`): **`마스터 · 상위 1%`**
  - 시즌 배지 영역에 금속명(`브론즈·실버·골드·플래티넘·다이아`) 0건(V3 수수료 감면 등급과 분리).
  - UI 전체에 Web3 용어(`NFT·SBT·지갑·가스·토큰·블록체인·온체인`) 0건 — 검증 표시 문구는 **`기록 검증됨`**.
  - 신뢰 지표(평점·완료율·완료 수업 수)와 시즌 활동 등급(배지)을 항상 분리 표기한다.

---

## 7. 절대 금지 목록 (Strict Bans — 정적 게이트 검증 대상)

아래 항목은 프로덕션 프론트엔드(`apps/web/src/**`)에서 **0건**이어야 한다:

1. **전기 형광·구 토큰**: `#D2F824` (대소문자 무관), `--electric-chartreuse` 토큰
2. **v4 구 색상 hex**: `#1E5B45`, `#174837`, `#E6F0EA`, `#B45309`, `#FAFAF7`, `#F3F2EC`, `#E5E3DB`, `#14161A`
3. **글로우·헤일로·브루탈**: 발광 `box-shadow`, 히어로 라임 blur 원, focus glow, `data-theme="brutal"`, `theme-toggle` (유일한 blur 예외: 모바일 플로팅 nav의 `backdrop-filter: blur(20px)`)
4. **과도한 폰트 굵기**: `fontWeight: 800`, `fontWeight: 900`, `font-weight: 800`, `font-weight: 900`
5. **하단 2겹 고정 바**: `position: fixed; bottom: 72px` 등 모바일 플로팅 nav 위 추가 고정 바
6. **다크모드 신규 제작**: 라이트 크림 표면 전용
7. **금지 카피**: `선배`, `후배`, `전공 선배`, 히어로 `"한 시간"`, `시간당`/`시급`/`/시간`/`1시간당`(가격 문맥), `12500`/`12,500` 코드 리터럴, "합격·취업 보장", "1위·최고·전문가 추천", 가짜 별점·가짜 수치
8. **배지·Web3 금지어**: 시즌 배지 금속명, UI `NFT·SBT·지갑·가스·토큰·블록체인·온체인`
