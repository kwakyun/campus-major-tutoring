import { expect, test } from "@playwright/test";

test.describe("홈 모바일 레이아웃 · 수업 탐색/동의어 검색 · /bookings 리다이렉트", () => {
  test("홈(/) 모바일 뷰포트(360×800)에서 가로 오버플로가 없다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // 공개 수업 목록 로드 완료 대기
    await expect(page.getByRole("heading", { name: "최근 등록된 전공 수업" })).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  });

  test("/courses 동의어 검색('자구'), 0건 빈 상태 CTA, 수업 상세(/courses/[id]) 이동", async ({
    page,
  }) => {
    await page.goto("/courses");
    await expect(page.getByRole("heading", { name: "전공 수업 검색" })).toBeVisible();
    await expect(page.locator("article").first()).toBeVisible();

    const searchInput = page.getByRole("searchbox", { name: "수업 키워드 검색" });
    const searchSubmit = page.locator('form[role="search"] button[type="submit"]');

    // 초기 진입 시 6과목 예시 키워드 칩 노출(파이썬 없음) 및 총액 표기 확인
    const suggestionRow = page.getByTestId("search-suggestion-row");
    await expect(suggestionRow).toBeVisible();
    await expect(suggestionRow.getByRole("button", { name: "공업수학" })).toBeVisible();
    await expect(suggestionRow.getByRole("button", { name: "파이썬" })).toHaveCount(0);
    await expect(page.locator("article").first()).toContainText("총");
    await expect(page.locator("article").first()).not.toContainText("/시간");

    // 1) 동의어 '자구' 검색 -> 자료구조 수업 노출 (비관련 과목 제외, 예시 칩 줄 숨김)
    await searchInput.fill("자구");
    await expect(suggestionRow).toHaveCount(0);
    await searchSubmit.click();
    await expect(page).toHaveURL(/q=%EC%9E%90%EA%B5%AC/);

    const dsHeadingLink = page.getByRole("link", { name: /자료구조와 알고리즘 전공 필수 대비/ });
    await expect(dsHeadingLink).toBeVisible();
    await expect(page.getByRole("link", { name: /미시경제학 중간고사 대비/ })).toHaveCount(0);

    // 2) 존재하지 않는 키워드 검색 -> 0건 안내 및 학습 요청 유도 CTA 노출
    await searchInput.fill("존재하지않는희귀과목xyz999");
    await searchSubmit.click();
    await expect(page).toHaveURL(/xyz999/);

    await expect(page.getByRole("heading", { name: "조건에 맞는 수업이 없어요" })).toBeVisible();
    const requestCta = page.getByRole("link", { name: "학습 요청서 남기기" });
    await expect(requestCta).toBeVisible();
    await expect(requestCta).toHaveAttribute("href", "/learning-requests/new");

    // 3) 필터 초기화 후 수업 상세(/courses/[id]) 진입 확인
    await page.getByRole("button", { name: "필터 초기화" }).first().click();
    await expect(page).toHaveURL(/\/courses$/);
    await expect(dsHeadingLink).toBeVisible();

    await dsHeadingLink.click();
    await expect(page).toHaveURL(/\/courses\/course-seed-cs-1/);
    await expect(
      page.getByRole("heading", { level: 1, name: /자료구조와 알고리즘 전공 필수 대비/ }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "이런 걸 배워요" })).toBeVisible();
  });

  test("/bookings 진입 시 404가 아닌 역할별 목록 또는 로그인으로 리다이렉트된다", async ({ page }) => {
    // 1) 비로그인 상태에서 /bookings -> /login 리다이렉트
    const unauthRes = await page.goto("/bookings");
    expect(unauthRes?.status()).not.toBe(404);
    await expect(page).toHaveURL(/\/login/);

    // 2) 학습자 로그인 후 /bookings -> /student/my-classes 리다이렉트
    await page.locator("#login-email").fill("learner-enrolled@campus.ac.kr");
    await page.locator("#login-password").fill("Password123!");
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/courses/);

    const authRes = await page.goto("/bookings");
    expect(authRes?.status()).not.toBe(404);
    await expect(page).toHaveURL(/\/student\/my-classes/);
  });
});
