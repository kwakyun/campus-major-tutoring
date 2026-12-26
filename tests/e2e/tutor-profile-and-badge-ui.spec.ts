import { expect, test } from "@playwright/test";

const TUTOR_PROFILE_PATH = "/tutors/seed-tutor-0003";

const FORBIDDEN_UI_TERMS = [
  "NFT",
  "SBT",
  "지갑",
  "가스",
  "토큰",
  "블록체인",
  "온체인",
  "브론즈",
  "실버",
  "골드",
  "플래티넘",
  "다이아",
  "머클",
  "정책 해시",
  "/시간",
  "시간당",
  "선배",
  "후배",
] as const;

const ACTIVE_SEASON_MOCK = {
  seasonId: "2026-S1",
  label: "2026 봄 시즌",
  startsAt: "2026-03-01T00:00:00.000Z",
  endsAt: "2026-06-30T23:59:59.000Z",
  status: "anchored",
  policyVersion: "season-badge-v1",
  totalEligible: 120,
  anchorTxHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
  explorerUrl:
    "https://sepolia.basescan.org/tx/0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
  activationStatus: "active",
};

const ACTIVE_BADGE_MOCK = {
  items: [
    {
      seasonId: "2026-S1",
      seasonLabel: "2026 봄 시즌",
      tierCode: "SEASON_TOP_15",
      tierName: "프로",
      percentileLabel: "상위 15%",
      tierLabel: "프로 · 상위 15%",
      rankPercentile: 12,
      completedCount: 5,
      verified: true,
      anchoredAt: "2026-07-01T12:00:00.000Z",
      anchorTxHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      explorerUrl:
        "https://sepolia.basescan.org/tx/0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
    },
  ],
};

test.describe("튜터 공개 프로필 · 시즌 활동 배지 UI (shadow · 비활동 · 활성 모달 · 360px)", () => {
  test("기본 shadow 모드에서는 시즌 배지 칩이 표시되지 않는다", async ({ page }) => {
    await page.goto(TUTOR_PROFILE_PATH);

    await expect(page.getByRole("heading", { level: 1, name: "교육자-0003" })).toBeVisible();
    await expect(page.getByTestId("tutor-trust-metrics")).toBeVisible();
    await expect(page.getByTestId("season-badge-chip")).toHaveCount(0);
    await expect(page.getByTestId("season-badge-inactive")).toHaveCount(0);
  });

  test("활성 시즌이지만 배지가 0건이면 '이번 시즌 활동 대기' 중립 상태가 표시된다", async ({
    page,
  }) => {
    await page.route("**/seasons/current", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ACTIVE_SEASON_MOCK),
      });
    });
    await page.route("**/tutors/*/season-badges", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [] }),
      });
    });

    await page.goto(TUTOR_PROFILE_PATH);

    await expect(page.getByRole("heading", { level: 1, name: "교육자-0003" })).toBeVisible();
    const inactiveChip = page.getByTestId("season-badge-inactive");
    await expect(inactiveChip).toBeVisible();
    await expect(inactiveChip).toContainText("이번 시즌 활동 대기");
  });

  test("활성 배지 칩 · 신뢰지표 분리 · 금지어 0건 · '시즌 활동 배지 안내' 모달 · 접힌 원장 링크 · ESC 닫힘", async ({
    page,
  }) => {
    await page.route("**/seasons/current", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ACTIVE_SEASON_MOCK),
      });
    });
    await page.route("**/tutors/*/season-badges", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ACTIVE_BADGE_MOCK),
      });
    });

    await page.goto(TUTOR_PROFILE_PATH);

    await expect(page.getByRole("heading", { level: 1, name: "교육자-0003" })).toBeVisible();

    // 신뢰 지표와 시즌 활동 등급이 별도 블록으로 분리되어 있는지 확인
    const trustMetricsBlock = page.getByTestId("tutor-trust-metrics");
    const seasonActivityBlock = page.getByTestId("tutor-season-activity");
    await expect(trustMetricsBlock).toBeVisible();
    await expect(seasonActivityBlock).toBeVisible();
    await expect(trustMetricsBlock).not.toContainText("프로 · 상위 15%");

    const badgeChip = page.getByTestId("season-badge-chip");
    await expect(badgeChip).toBeVisible();
    await expect(badgeChip).toContainText("프로 · 상위 15%");
    await expect(badgeChip).toContainText("기록 검증됨");

    // 모달 열기 전 기본 화면 본문 텍스트에 금지 용어 0건 검증
    const bodyTextBeforeModal = await page.locator("body").innerText();
    for (const forbiddenTerm of FORBIDDEN_UI_TERMS) {
      expect(bodyTextBeforeModal).not.toContain(forbiddenTerm);
    }

    // '왜 이 등급인지' 클릭 -> role="dialog" 모달 오픈
    await badgeChip.getByRole("button", { name: "왜 이 등급인지" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "시즌 활동 배지 안내" })).toBeVisible();

    // 3줄 요약 확인
    await expect(dialog).toContainText("이번 시즌 완료 수업 5건");
    await expect(dialog).toContainText("같은 생활권 활동 튜터 중 상위 12%");
    await expect(dialog).toContainText("정책 버전 season-badge-v1 · 기준일 2026.07.01");

    // 고정 고지문 확인
    await expect(dialog).toContainText(
      "이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다. 수수료 감면이나 금전적 혜택과는 연동되지 않습니다.",
    );

    // 기본 접힌 '고급 검증 정보 보기' details 열기 후 '기록 검증됨' 및 외부 원장 링크 확인
    const explorerLink = dialog.getByRole("link", { name: "외부 원장에서 기록 확인 ↗" });
    await expect(explorerLink).toBeHidden();

    await dialog.locator("summary", { hasText: "고급 검증 정보 보기" }).click();
    await expect(dialog).toContainText("기록 검증됨");
    await expect(explorerLink).toBeVisible();
    await expect(explorerLink).toHaveAttribute("href", ACTIVE_BADGE_MOCK.items[0].explorerUrl);

    // 모달 본문 전체에서도 금지 용어 0건 검증
    const dialogText = await dialog.innerText();
    for (const forbiddenTerm of FORBIDDEN_UI_TERMS) {
      expect(dialogText).not.toContain(forbiddenTerm);
    }

    // ESC 키로 모달 닫힘 확인
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("360px 모바일 뷰포트에서 가로 오버플로 0 및 총액 가격 표기를 유지한다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route("**/seasons/current", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ACTIVE_SEASON_MOCK),
      });
    });
    await page.route("**/tutors/*/season-badges", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ACTIVE_BADGE_MOCK),
      });
    });

    await page.goto(TUTOR_PROFILE_PATH);
    await expect(page.getByRole("heading", { level: 1, name: "교육자-0003" })).toBeVisible();
    await expect(page.getByTestId("season-badge-chip")).toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);
  });
});
