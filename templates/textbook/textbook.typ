// ===========================================================================
// 전공한시간 V4 AI 교재 PDF 기본 Typst 템플릿 (templates/textbook/textbook.typ)
//
// 설계 원칙:
// 1. Pretendard 우선(미설치 환경은 Noto Sans KR / Malgun Gothic 폴백), 한국어 어절 개행
// 2. 한 페이지 한 주제(#pagebreak()로 단원 분리)
// 3. 의미별 일관된 색 토큰 (Primary Charcoal / Accent Teal / Warning Amber / Muted Slate)
// 4. 튜터 승인 전 비공개 'AI 초안' 라벨 고정 표기
// ===========================================================================

#let color-primary = rgb("#18181B")
#let color-accent = rgb("#0F766E")
#let color-accent-soft = rgb("#F0FDFA")
#let color-warning = rgb("#B45309")
#let color-warning-soft = rgb("#FFFBEB")
#let color-muted = rgb("#52525B")
#let color-border = rgb("#E4E4E7")
#let color-surface = rgb("#FAFAF9")

#let textbook-doc(
  title: "",
  subtitle: "",
  label: "AI 초안",
  generator-version: "",
  created-at: "",
  body,
) = {
  set document(title: title, author: "전공한시간 AI 스튜디오")
  set page(
    paper: "a4",
    margin: (top: 22mm, bottom: 22mm, left: 20mm, right: 20mm),
    header: context {
      if counter(page).get().first() > 1 [
        #set text(size: 8.5pt, fill: color-muted)
        #grid(
          columns: (1fr, auto),
          align: (left, right),
          [#title],
          [#label · #generator-version],
        )
        #line(length: 100%, stroke: 0.5pt + color-border)
      ]
    },
    footer: context {
      set text(size: 8.5pt, fill: color-muted)
      line(length: 100%, stroke: 0.5pt + color-border)
      v(2pt)
      grid(
        columns: (1fr, auto),
        align: (left, right),
        [전공한시간 Pro AI 교재 초안 (튜터 검토 필수)],
        [#counter(page).display("1 / 1", both: true)],
      )
    },
  )

  // Pretendard 기반 한국어 어절 개행 타이포그래피
  set text(
    font: ("Pretendard", "Noto Sans KR", "Malgun Gothic"),
    size: 10.5pt,
    fill: color-primary,
    lang: "ko",
    region: "KR",
    cjk-latin-spacing: auto,
  )
  set par(leading: 0.8em, justify: false)

  // 표지 페이지
  box(
    width: 100%,
    inset: 20pt,
    radius: 8pt,
    fill: color-surface,
    stroke: 1pt + color-border,
  )[
    #box(
      inset: (x: 8pt, y: 4pt),
      radius: 4pt,
      fill: color-warning-soft,
      stroke: 0.6pt + color-warning,
    )[
      #text(size: 9pt, weight: "bold", fill: color-warning)[#label · 튜터 검토 전 비공개]
    ]
    #v(14pt)
    #text(size: 22pt, weight: "bold", fill: color-primary)[#title]
    #if subtitle != "" [
      #v(6pt)
      #text(size: 12pt, fill: color-muted)[#subtitle]
    ]
    #v(16pt)
    #line(length: 100%, stroke: 0.8pt + color-border)
    #v(10pt)
    #set text(size: 9pt, fill: color-muted)
    생성 엔진: #generator-version \
    생성 일시: #created-at \
    안내: 제공된 참고 자료에 없는 근거는 '확인 필요'로 표시되며, 수업 배포 전 담당 튜터가 최종 검토해야 합니다.
  ]

  body
}

#let textbook-unit(
  order: 1,
  unit-title: "",
  notes: (),
  practices: (),
  qas: (),
  summary: "",
) = {
  // 한 페이지 한 주제 원칙
  pagebreak()

  // 단원 헤더
  box(
    width: 100%,
    inset: (bottom: 8pt),
    stroke: (bottom: 1.5pt + color-accent),
  )[
    #text(size: 9.5pt, weight: "bold", fill: color-accent)[UNIT #order]
    #v(2pt)
    #text(size: 16pt, weight: "bold", fill: color-primary)[#unit-title]
  ]

  v(10pt)

  // 1. 핵심 강의 노트
  text(size: 11.5pt, weight: "bold", fill: color-accent)[1. 핵심 강의 노트]
  v(4pt)
  box(
    width: 100%,
    inset: 10pt,
    radius: 6pt,
    fill: color-accent-soft,
    stroke: 0.6pt + color-accent,
  )[
    #for note in notes [
      - #note
    ]
  ]

  v(10pt)

  // 2. 실전 연습문제 & 풀이
  text(size: 11.5pt, weight: "bold", fill: color-primary)[2. 실전 연습문제 및 풀이]
  v(4pt)
  for item in practices [
    #box(
      width: 100%,
      inset: 9pt,
      radius: 5pt,
      fill: color-surface,
      stroke: 0.6pt + color-border,
    )[
      *문제:* #item.prompt \
      #v(3pt)
      *풀이 가이드:* #item.solution
    ]
    #v(5pt)
  ]

  v(6pt)

  // 3. 예상 질문 & 답변 (Q&A)
  text(size: 11.5pt, weight: "bold", fill: color-primary)[3. 자주 묻는 질문 (Q&A)]
  v(4pt)
  for item in qas [
    #box(
      width: 100%,
      inset: 8pt,
      radius: 5pt,
      stroke: 0.5pt + color-border,
    )[
      *Q.* #item.question \
      *A.* #item.answer
    ]
    #v(4pt)
  ]

  v(6pt)

  // 4. 단원 요약
  box(
    width: 100%,
    inset: 10pt,
    radius: 6pt,
    fill: color-warning-soft,
    stroke: 0.6pt + color-warning,
  )[
    #text(weight: "bold", fill: color-warning)[핵심 요약] \
    #summary
  ]
}
