# 전공한시간 V4 AI 교재 PDF Typst 템플릿 (`templates/textbook/`)

- `textbook.typ`: Pro 튜터용 교재 PDF 기본 레이아웃 템플릿
  - **폰트**: `Pretendard` 우선 (`Noto Sans KR`, `Malgun Gothic` 폴백)
  - **개행**: `lang: "ko", region: "KR", cjk-latin-spacing: auto` 어절 단위 개행
  - **페이지 구성**: 표지 1페이지 + 단원별 1페이지(`#pagebreak()` 한 페이지 한 주제 원칙)
  - **색상 체계**: Charcoal(`#18181B`), Accent Teal(`#0F766E`), Warning Amber(`#B45309`), Muted Slate(`#52525B`)
  - **안전 라벨**: 모든 표지·머리글에 `"AI 초안"` 라벨과 튜터 검토 필수 고지를 고정 표시

## 로컬 컴파일 확인

```bash
typst --version
typst compile var/textbook-exports/<exportId>.typ var/textbook-exports/<exportId>.pdf
```

`typst` 바이너리가 설치되지 않은 환경에서는 `TypstPdfRenderer`가 `.typ` 소스만 로컬 `var/textbook-exports/`에 보관하고 `status: "qc_passed"` (`failureReason: "TYPST_NOT_INSTALLED"`)로 정직하게 보고한다.
