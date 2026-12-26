import { expect, test } from "@playwright/test";

const TUTOR_PROFILE_PATH = "/tutors/seed-tutor-0003";

const FORBIDDEN_CRYPTO_TERMS = [
  "지갑 주소",
  "가스비",
  "NFT",
  "SBT",
  "머클",
  "정책 해시",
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
      tierLabel: "시즌 상위 15%",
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

test.describe("튜터 공개 프로필 · 시즌 활동 배지 UI (shadow · 비활동 · 활성 모달)", () => {
  test("기본 shadow 모드에서는 시즌 배지 칩이 표시되지 않는다", async ({ page }) => {
    await page.goto(TUTOR_PROFILE_PATH);

    await expect(page.getByRole("heading", { level: 1, name: "교육자-0003" })).toBeVisible();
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

  test("활성 배지 칩 · 금지 용어 0건 · '왜 이 등급인지' 모달 3줄 요약 · 접힌 원장 링크 · ESC 닫힘", async ({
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
    const badgeChip = page.getByTestId("season-badge-chip");
    await expect(badgeChip).toBeVisible();
    await expect(badgeChip).toContainText("시즌 상위 15%");
    await expect(badgeChip).toContainText("온체인 검증됨");

    // 모달 열기 전 기본 화면 본문 텍스트에 금지 용어가 0건인지 검증
    const bodyTextBeforeModal = await page.locator("body").innerText();
    for (const forbiddenTerm of FORBIDDEN_CRYPTO_TERMS) {
      expect(bodyTextBeforeModal).not.toContain(forbiddenTerm);
    }

    // '왜 이 등급인지' 클릭 -> role="dialog" 모달 오픈
    await badgeChip.getByRole("button", { name: "왜 이 등급인지" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // 3줄 요약 확인
    await expect(dialog).toContainText("이번 시즌 완료 수업 5건");
    await expect(dialog).toContainText("같은 생활권 활동 튜터 중 상위 12%");
    await expect(dialog).toContainText("정책 버전 season-badge-v1 · 기준일 2026.07.01");

    // 고정 고지문 확인
    await expect(dialog).toContainText(
      "이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다.",
    );

    // 기본 접힌 '활동 기록 확인' details 열기 후 외부 원장 링크 확인
    const explorerLink = dialog.getByRole("link", { name: "외부 원장에서 기록 확인 ↗" });
    await expect(explorerLink).toBeHidden();

    await dialog.locator("summary", { hasText: "활동 기록 확인" }).click();
    await expect(explorerLink).toBeVisible();
    await expect(explorerLink).toHaveAttribute("href", ACTIVE_BADGE_MOCK.items[0].explorerUrl);

    // ESC 키로 모달 닫힘 확인
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});
