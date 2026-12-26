import { expect, test } from "@playwright/test";

const API_BASE_URL = `http://localhost:${process.env.E2E_API_PORT ?? "4000"}`;

test.describe("인증 흐름 (로그인 · 오류 처리 · 로그아웃 · 역할별 진입)", () => {
  test("잘못된 비밀번호 입력 시 오류 경고(role=alert)가 표시된다", async ({ page }) => {
    await page.goto("/login");

    await page.locator("#login-email").fill("learner-enrolled@campus.ac.kr");
    await page.locator("#login-password").fill("WrongPassword999!");
    await page.locator('form button[type="submit"]').click();

    const alert = page.locator('form [role="alert"]');
    await expect(alert).toBeVisible();
    await expect(alert).not.toBeEmpty();
    await expect(page).toHaveURL(/\/login/);
  });

  test("학습자 로그인 → 목적지 이동 → 로그인 상태 확인 → 로그아웃 세션 해제", async ({ page }) => {
    await page.goto("/login");

    await page.locator("#login-email").fill("learner-enrolled@campus.ac.kr");
    await page.locator("#login-password").fill("Password123!");
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(/\/courses/);
    await expect(page.getByRole("heading", { name: "전공 수업 검색" })).toBeVisible();

    // /login 재진입 시 현재 로그인된 계정 카드와 로그아웃 버튼이 표시된다.
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "현재 로그인된 계정" })).toBeVisible();
    await expect(page.getByText(/learner-enrolled@campus\.ac\.kr/)).toBeVisible();

    await page.getByRole("main").getByRole("button", { name: "로그아웃" }).click();
    await expect(page.getByRole("heading", { name: "현재 로그인된 계정" })).toBeHidden();

    // 백엔드 세션도 해제(401)되었는지 확인
    const meResponse = await page.request.get(`${API_BASE_URL}/auth/me`);
    expect(meResponse.status()).toBe(401);
  });

  test("인증 튜터 로그인 후 /tutor/dashboard 진입이 정상 동작한다", async ({ page }) => {
    await page.goto("/login");

    await page.locator("#login-email").fill("tutor-verified@campus.ac.kr");
    await page.locator("#login-password").fill("Password123!");
    await page.locator('form button[type="submit"]').click();

    // 튜터 기본 진입 경로(/tutor/courses) 도착 확인 후 대시보드로 이동
    await expect(page).toHaveURL(/\/tutor\/courses/);
    await page
      .getByRole("navigation", { name: "튜터 센터 메뉴" })
      .getByRole("link", { name: "대시보드" })
      .click();

    await expect(page).toHaveURL(/\/tutor\/dashboard/);
    await expect(page.getByRole("heading", { name: "프리랜서 튜터 대시보드" })).toBeVisible();
  });
});
