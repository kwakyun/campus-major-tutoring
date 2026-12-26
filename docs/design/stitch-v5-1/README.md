# 전공한시간 v5.1 — 오케스트레이터 프롬프트 · Stitch v5.1 시안 (문서 전용)

> **문서 전용 PR** — `main` 대비 앱 코드(`apps/`), `package.json`, `.env.example`, `.github/workflows/` 변경 **0건**. 열린 PR #15(스테이징 Docker 패키징)·#16(V4 QA 문서·Foundry CI)과 파일 겹침 **0건**. 머지는 저장소 소유자(사람)가 한다.

작성 기준: 2026-12-26 (KST) · 기준선 `main @ 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741` (PR #14 머지 직후)

## 폴더 구성

```
docs/design/
├── v5-1-orchestrator-prompt.md      # v5.1 최종 오케스트레이터 프롬프트 (Part 1 마스터 프롬프트 · Part 2 YAML · Part 3 근거)
├── stitch-v5-1-DESIGN.md            # Calm v5 (Chartreuse & Charcoal Editorial) 디자인 시스템 토큰·타이포·컴포넌트
└── stitch-v5-1/
    ├── README.md                    # 이 파일
    ├── 01_home_C/                   # 홈 v5.1 C안 → `/` (V5-A)
    │   ├── code.html
    │   └── screen.png               # 1280×1971
    ├── 02_study_room_slack/         # 학습방 (슬랙형) → `/rooms/[bookingId]` (V5-D)
    │   ├── code.html
    │   └── screen.png               # 1280×1161
    └── 03_class_detail/             # 자료구조 시험 대비 1:1 튜터링 상세 v5.1 → `/courses/[id]` (V5-A)
        ├── code.html
        └── screen.png               # 1280×1909
```

| 저장소 폴더 | Stitch 원본 폴더 | 화면 (`<title>`) | 라우트 | 적용 트랙 |
|---|---|---|---|---|
| `stitch-v5-1/01_home_C/` | `v5.1_c/` | 전공한시간 — 홈 v5.1 (C안) | `/` | V5-A |
| `stitch-v5-1/02_study_room_slack/` | `_8/` | 전공한시간 — 학습방 (슬랙형) | `/rooms/[bookingId]` | V5-D |
| `stitch-v5-1/03_class_detail/` | `v5.1/` | 자료구조 시험 대비 1:1 튜터링 — 전공한시간 v5.1 | `/courses/[id]` | V5-A |

### 참고

- **넣지 않은 화면** — 나머지 7개 Stitch 화면(`_1`~`_7`)은 이번에 확정한 3화면이 아닌 구버전·보조 화면이라 뺐다(혼동 방지). `_1`·`_4`는 v5.1 C안·상세로 대체된 구안이고, `_1`·`_2`·`_4`·`_5`에는 `한 시간`·`/ 시간` 단가 표현 잔재가 있다. `_3`·`_6`·`_7`(검색 0건·맞춤 학습 요청서·소액 안내)도 화면별 매핑·보정 지시와 함께 `v5-1-orchestrator-prompt.md` Part 3 §3.2 표에 그대로 남아 있다. v3 모바일 캡처 4장도 구현 대상이 아니므로 뺐다.
- **경로 표기** — `v5-1-orchestrator-prompt.md` 본문의 `downloads/stitch_v5_1_redesign_extracted/**/code.html`은 작업 당시 원본 경로다. 저장소에서는 위 표처럼 `docs/design/stitch-v5-1/` 아래 세 폴더가 그 파일들이다.
- **Stitch HTML은 참고용** — `code.html`은 구조·문구·위계 참고용이다. Tailwind CDN·Google Fonts·생성 HTML을 프로덕션에 그대로 복사하지 않는다.
- **디자인 시스템** — `stitch-v5-1-DESIGN.md`는 V5-0이 기존 `docs/design/DESIGN.md`에 Calm v5 토큰·금지 목록을 합쳐 동결할 때의 원본이다.

## 오르카에 넘길 한 줄 지시 (복붙용)

```text
저장소 `kwakyun/campus-major-tutoring`의 `docs/design/v5-1-orchestrator-prompt.md`를 읽고, Part 1의 `text` 코드 블록 전체를 마스터 프롬프트로 그대로 실행해줘. 기준선 `main @ 7ae22f5` 확인 → V5-0 → V5-A~F(병렬 6트랙) → V5-INT 순서로 PR만 만들고 머지는 하지 마. Stitch v5.1 시안 3화면은 `docs/design/stitch-v5-1/`에 있고, PR #15가 아직 열려 있으면 V5-0을 그 위에 rebase해.
```

- `docs/design/v5-1-orchestrator-prompt.md`만 읽을 수 있으면 Part 2 YAML이 없어도 Part 1 안의 트랙별 지시만으로 실행 가능하다(같은 문서 §사용법 참고).
