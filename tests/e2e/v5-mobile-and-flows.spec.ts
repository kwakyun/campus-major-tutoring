import { expect, type Page, request as playwrightRequest, test } from "@playwright/test";

const API_BASE_URL = `http://localhost:${process.env.E2E_API_PORT ?? "4000"}`;
const MOBILE_VIEWPORT = { width: 360, height: 800 } as const;

const FORBIDDEN_PAGE_TERMS = [
  "선배",
  "후배",
  "/시간",
  "시간당",
  "NFT",
  "SBT",
  "지갑",
  "가스",
  "토큰",
  "블록체인",
  "온체인",
] as const;

const FORBIDDEN_BADGE_METALS = ["브론즈", "실버", "골드", "플래티넘", "다이아"] as const;

/**
 * 360px 모바일 뷰포트에서 가로 오버플로 0 및 하단 고정 바 1겹(bottom: 72px 이중 고정 바 0) 검증
 */
async function assertMobileViewportClean(page: Page, routeLabel: string) {
  const metrics = await page.evaluate(() => {
    const scrollWidth = document.documentElement.scrollWidth;
    const clientWidth = document.documentElement.clientWidth;

    const fixedBottomBars: Array<{ tag: string; className: string; bottom: string; height: number }> =
      [];
    for (const el of Array.from(document.querySelectorAll("*"))) {
      const style = window.getComputedStyle(el);
      if (style.position !== "fixed") continue;
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // 화면 하단 절반에 고정된 가로 바(모달/백드롭 제외: height < 180px && width > 120px)
      if (rect.bottom >= window.innerHeight - 180 && rect.height < 180 && rect.width > 120) {
        fixedBottomBars.push({
          tag: el.tagName,
          className: typeof el.className === "string" ? el.className : "",
          bottom: style.bottom,
          height: Math.round(rect.height),
        });
      }
    }

    const bottom72Fixed = fixedBottomBars.filter((b) => Math.round(parseFloat(b.bottom)) === 72);
    return {
      scrollWidth,
      clientWidth,
      fixedBottomBars,
      bottom72Fixed,
    };
  });

  expect(
    metrics.scrollWidth,
    `[${routeLabel}] 360px 가로 오버플로 발생 (scrollWidth=${metrics.scrollWidth}, clientWidth=${metrics.clientWidth})`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);

  expect(
    metrics.bottom72Fixed,
    `[${routeLabel}] 금지된 bottom: 72px 하단 고정 바 발견: ${JSON.stringify(metrics.bottom72Fixed)}`,
  ).toHaveLength(0);

  expect(
    metrics.fixedBottomBars.length,
    `[${routeLabel}] 하단 고정 바는 모바일 nav 최대 1겹만 허용됩니다: ${JSON.stringify(metrics.fixedBottomBars)}`,
  ).toBeLessThanOrEqual(1);
}

async function registerFreshLearnerInBrowser(page: Page, suffix: string): Promise<string> {
  const email = `v5-e2e-learner-${suffix}@example.com`;
  const registerRes = await page.request.post(`${API_BASE_URL}/auth/register`, {
    data: {
      email,
      password: "Password123!",
      displayName: `허구E2E학습자${suffix}`,
      role: "learner",
    },
  });
  expect(registerRes.ok()).toBeTruthy();

  // 브라우저 로그인으로 httpOnly 세션 쿠키 확보
  await page.goto("/login");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill("Password123!");
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/courses/);

  return email;
}

async function createBookingForLearner(
  page: Page,
  options: {
    courseId: string;
    startNow?: boolean;
    slotOffsetHours?: number;
  },
): Promise<{ bookingId: string; conversationId: string }> {
  const convRes = await page.request.post(`${API_BASE_URL}/conversations`, {
    data: { courseId: options.courseId },
  });
  expect(convRes.ok()).toBeTruthy();
  const conv = (await convRes.json()) as { id: string };

  const startMs = options.startNow
    ? Date.now()
    : Date.now() + (options.slotOffsetHours ?? 96) * 60 * 60 * 1000;
  const endMs = startMs + 60 * 60 * 1000;

  const propRes = await page.request.post(
    `${API_BASE_URL}/conversations/${encodeURIComponent(conv.id)}/proposals`,
    {
      data: {
        scheduledStart: new Date(startMs).toISOString(),
        scheduledEnd: new Date(endMs).toISOString(),
        totalMinutes: 60,
        location: "부산대 정문 스터디카페",
        agreedPriceAmount: 42000,
        learningGoal: "자료구조 핵심 정리 (Playwright V5)",
      },
    },
  );
  expect(propRes.ok()).toBeTruthy();
  const proposal = (await propRes.json()) as { id: string };

  // 상대 튜터 로그인 및 합의
  const tutorApi = await playwrightRequest.newContext({ baseURL: API_BASE_URL });
  try {
    const loginRes = await tutorApi.post("/auth/login", {
      data: {
        email: "tutor-verified@campus.ac.kr",
        password: "Password123!",
      },
    });
    expect(loginRes.ok()).toBeTruthy();

    const agreeRes = await tutorApi.post(
      `/conversations/${encodeURIComponent(conv.id)}/proposals/${encodeURIComponent(proposal.id)}/agree`,
      { data: {} },
    );
    expect(agreeRes.ok()).toBeTruthy();
  } finally {
    await tutorApi.dispose();
  }

  const bookingRes = await page.request.post(`${API_BASE_URL}/bookings`, {
    data: { conversationId: conv.id, proposalId: proposal.id },
  });
  expect(bookingRes.ok()).toBeTruthy();
  const bookingBody = (await bookingRes.json()) as { booking: { id: string } };
  return { bookingId: bookingBody.booking.id, conversationId: conv.id };
}

test.describe("V5-INT 모바일 360px · 학습방 3탭/체크인/원탭/아카이브 · 배지 새 명칭 (AC-I10)", () => {
  test("1. 360px 모바일 공개 화면(홈·/courses·상세·요청서·튜터 프로필) 오버플로 0·고정 바 1겹·배지 새 명칭·금지 용어 0", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);

    // 1) 홈 (/)
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toBeVisible();
    const h1Text = (await h1.innerText()).replace(/\s+/g, " ").trim();
    expect(h1Text).toContain("전공자에게 배우는 딱 필요한 시간");
    await expect(page.getByRole("heading", { name: "최근 등록된 전공 수업" })).toBeVisible();
    await assertMobileViewportClean(page, "/");

    const homeText = await page.locator("body").innerText();
    for (const term of FORBIDDEN_PAGE_TERMS) {
      expect(homeText, `[홈] 금지 용어 '${term}' 노출`).not.toContain(term);
    }

    // 2) 수업 목록 (/courses)
    await page.goto("/courses");
    await expect(page.getByRole("heading", { name: "전공 수업 검색" })).toBeVisible();
    await expect(page.locator("article").first()).toBeVisible();
    await assertMobileViewportClean(page, "/courses");

    // 3) 수업 상세 (/courses/course-seed-cs-1)
    await page.goto("/courses/course-seed-cs-1");
    await expect(
      page.getByRole("heading", { level: 1, name: /자료구조와 알고리즘 전공 필수 대비/ }),
    ).toBeVisible();
    await expect(page.getByText(/총\s*[0-9,]+원/).first()).toBeVisible();
    await assertMobileViewportClean(page, "/courses/course-seed-cs-1");

    // 4) 튜터 프로필 (/tutors/seed-tutor-0003) — 시즌 배지 새 명칭('마스터 · 상위 1%') + 금지 용어 0
    await page.route("**/seasons/current", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          seasonId: "2026-S2",
          label: "2026 가을 시즌",
          startsAt: "2026-09-01T00:00:00.000Z",
          endsAt: "2026-12-31T23:59:59.000Z",
          status: "anchored",
          policyVersion: "season-badge-v1",
          totalEligible: 80,
          anchorTxHash: `0x${"b".repeat(64)}`,
          explorerUrl: `https://sepolia.basescan.org/tx/0x${"b".repeat(64)}`,
          activationStatus: "active",
        }),
      });
    });
    await page.route("**/tutors/*/season-badges", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              seasonId: "2026-S2",
              seasonLabel: "2026 가을 시즌",
              tierCode: "SEASON_TOP_1",
              tierName: "마스터",
              percentileLabel: "상위 1%",
              tierLabel: "마스터 · 상위 1%",
              rankPercentile: 1,
              completedCount: 12,
              verified: true,
              anchoredAt: "2026-12-20T12:00:00.000Z",
              anchorTxHash: `0x${"b".repeat(64)}`,
              explorerUrl: `https://sepolia.basescan.org/tx/0x${"b".repeat(64)}`,
            },
          ],
        }),
      });
    });

    await page.goto("/tutors/seed-tutor-0003");
    const chip = page.getByTestId("season-badge-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("마스터 · 상위 1%");
    await expect(chip).toContainText("기록 검증됨");
    await assertMobileViewportClean(page, "/tutors/seed-tutor-0003");

    const tutorPageText = await page.locator("body").innerText();
    for (const term of [...FORBIDDEN_PAGE_TERMS, ...FORBIDDEN_BADGE_METALS]) {
      expect(tutorPageText, `[튜터 프로필] 금지 용어 '${term}' 노출`).not.toContain(term);
    }
  });

  test("2. 학습방(/rooms/[bookingId]) 3탭·체크인·원탭 확인·아카이브 읽기 전용 및 /my-classes·checkout 360px 검증", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await registerFreshLearnerInBrowser(page, suffix);

    // 0) 학습 요청서 (/learning-requests/new) — 학습자 로그인 상태에서 360px · 총 지불 희망 금액 검증
    await page.goto("/learning-requests/new");
    await expect(page.getByText("총 지불 희망 금액").first()).toBeVisible();
    await assertMobileViewportClean(page, "/learning-requests/new");

    // 예약 생성 (결제 전 pending_payment, 시작=현재 시각 -> 결제 직후 시작 체크인 창 열림)
    const { bookingId } = await createBookingForLearner(page, {
      courseId: "course-seed-cs-1",
      startNow: true,
    });

    // 1) 결제 전 체크아웃 화면 360px 검증
    await page.goto(`/bookings/${encodeURIComponent(bookingId)}/checkout`);
    await expect(page.getByRole("heading", { name: "수업 에스크로 결제" })).toBeVisible();
    await assertMobileViewportClean(page, "/bookings/[id]/checkout");

    // 2) 결제 전 학습방 진입 -> '결제 전 잠금' 화면 확인
    await page.goto(`/rooms/${encodeURIComponent(bookingId)}`);
    await expect(page.getByText("결제 전 잠금").first()).toBeVisible();
    await assertMobileViewportClean(page, "/rooms/[bookingId] (locked)");

    // 3) 모의결제 완료 -> confirmed (학습방 active)
    const payRes = await page.request.post(
      `${API_BASE_URL}/bookings/${encodeURIComponent(bookingId)}/pay`,
      {
        headers: { "Idempotency-Key": `v5-e2e-pay-${suffix}` },
        data: { paymentMethod: "card", freelancerNoticeAccepted: true },
      },
    );
    expect(payRes.ok()).toBeTruthy();

    // 4) /my-classes -> /student/my-classes 360px + '예정된 수업' 탭에서 '학습방 가기' 링크 확인
    await page.goto("/my-classes");
    await expect(page).toHaveURL(/\/student\/my-classes/);
    await page.getByRole("tab", { name: /예정된 수업/ }).click();
    await expect(page.getByRole("link", { name: "학습방 가기" }).first()).toBeVisible();
    await assertMobileViewportClean(page, "/student/my-classes");

    // 5) 학습방 active 진입 (360px 모바일 3탭)
    await page.goto(`/rooms/${encodeURIComponent(bookingId)}`);
    await expect(page.getByText("결제 완료 · 에스크로 보관 중").first()).toBeVisible();
    await assertMobileViewportClean(page, "/rooms/[bookingId] (active #수업-채팅)");

    // 탭 1: #수업-채팅 메시지 작성
    const msgInput = page.getByLabel("학습방 메시지 입력");
    await expect(msgInput).toBeVisible();
    await msgInput.fill("오늘 트리 순회 핵심 문제 같이 풀어봐요!");
    await page.getByRole("button", { name: "보내기" }).click();
    await expect(page.getByText("오늘 트리 순회 핵심 문제 같이 풀어봐요!").first()).toBeVisible();

    // 탭 2: #자료함 전환
    const mobileTabNav = page.getByRole("tablist", { name: "학습방 모바일 탭" });
    await mobileTabNav.getByRole("tab", { name: /#자료함/ }).click();
    await expect(page.getByRole("heading", { name: "#자료함" })).toBeVisible();
    await assertMobileViewportClean(page, "/rooms/[bookingId] (active #자료함)");

    // 탭 3: #수업-기록 전환 -> 시작 체크인 코드 확인 및 입력 + 원탭 '정상 진행했어요'
    await mobileTabNav.getByRole("tab", { name: "#수업-기록" }).click();
    await expect(page.getByRole("heading", { name: "#수업-기록" })).toBeVisible();
    await assertMobileViewportClean(page, "/rooms/[bookingId] (active #수업-기록)");

    // API에서 현재 발급된 시작 코드 확인 후 UI 입력·제출
    const ciRes = await page.request.get(
      `${API_BASE_URL}/bookings/${encodeURIComponent(bookingId)}/check-ins/status`,
    );
    expect(ciRes.ok()).toBeTruthy();
    const ciStatus = (await ciRes.json()) as { start: { code: string | null } };
    expect(ciStatus.start.code).toMatch(/^\d{6}$/);

    const startInput = page.getByLabel("시작 체크인 코드").first();
    await startInput.fill(ciStatus.start.code!);
    await startInput.locator("..").getByRole("button", { name: "확인" }).click();
    await expect(page.getByText("시작 체크인이 완료되었습니다.").first()).toBeVisible();

    // 사후 원탭 확인('정상 진행했어요') 클릭
    await page.getByRole("button", { name: "정상 진행했어요" }).first().click();
    await expect(page.getByText("수업 정상 진행 확인을 기록했습니다.").first()).toBeVisible();

    // 6) 수업 완료 처리 -> 읽기 전용 아카이브 화면 검증
    const completeRes = await page.request.post(
      `${API_BASE_URL}/bookings/${encodeURIComponent(bookingId)}/complete`,
      { data: {} },
    );
    expect(completeRes.ok()).toBeTruthy();

    await page.reload();
    await expect(page.getByText("읽기 전용 아카이브").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "같은 튜터로 재수강" })).toBeVisible();
    await expect(page.getByLabel("학습방 메시지 입력")).toHaveCount(0);
    await expect(
      page.getByText(/읽기 전용 아카이브 상태입니다/).first(),
    ).toBeVisible();
    await assertMobileViewportClean(page, "/rooms/[bookingId] (archived)");
  });

  test("3. 운영 안전 대기열(/admin/safety) 360px 모바일 뷰포트 오버플로 0 및 고정 바 1겹 검증", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);

    await page.goto("/login");
    await page.locator("#login-email").fill("operator@campus.ac.kr");
    await page.locator("#login-password").fill("Password123!");
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin/);

    await page.goto("/admin/safety");
    await expect(page.getByRole("heading", { name: "안전 · 분쟁 운영 대기열" })).toBeVisible();
    await assertMobileViewportClean(page, "/admin/safety");
  });
});
