import { expect, request as playwrightRequest, test } from "@playwright/test";

const API_BASE_URL = `http://localhost:${process.env.E2E_API_PORT ?? "4000"}`;
const TARGET_COURSE_IDS = [
  "course-seed-0-python",
  "course-seed-cs-1",
  "course-seed-eng-1",
  "course-seed-career-1",
  "course-seed-group-1",
] as const; // tutor: seed-tutor-0003 (tutor-verified@campus.ac.kr)

function createUniqueFutureSlot(durationMinutes = 60): {
  scheduledStart: string;
  scheduledEnd: string;
} {
  // 반복 실행이나 기존 서버 재사용 시에도 시간 충돌이 나지 않도록 30~200일 뒤 고유 2시간 단위를 배정한다.
  const uniqueBlock = (Math.floor(Date.now() / 1000) % 2000) * 2 + Math.floor(Math.random() * 50) * 2;
  const startDate = new Date(Date.now() + (30 * 24 + uniqueBlock) * 60 * 60 * 1000);
  startDate.setUTCMinutes(0, 0, 0);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
  return {
    scheduledStart: startDate.toISOString(),
    scheduledEnd: endDate.toISOString(),
  };
}

test.describe("협의 · 제안 합의 · 예약 생성 · 모의결제 체크아웃 · 확정 영수증", () => {
  test("학습자 예약 생성 후 모의결제 체크아웃을 완료하고 영수증 번호(RCP-)를 확인한다", async ({
    page,
  }) => {
    // 1) 브라우저에서 학습자 계정으로 로그인 (세션 쿠키 확보)
    await page.goto("/login");
    await page.locator("#login-email").fill("learner-enrolled@campus.ac.kr");
    await page.locator("#login-password").fill("Password123!");
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/courses/);

    // 2) 학습자 세션으로 공개 수업 협의방 생성(기존 서버 재사용 시에도 active 협의방 확보) 및 제안서 발행
    let conv: { id: string; status: string } | null = null;
    for (const courseId of TARGET_COURSE_IDS) {
      const convRes = await page.request.post(`${API_BASE_URL}/conversations`, {
        data: { courseId },
      });
      expect(convRes.ok()).toBeTruthy();
      const candidate = (await convRes.json()) as { id: string; status: string };
      if (candidate.status === "active") {
        conv = candidate;
        break;
      }
    }
    expect(conv).not.toBeNull();
    if (!conv) throw new Error("활성 협의방을 생성하지 못했습니다.");

    const slot = createUniqueFutureSlot(60);
    const proposalRes = await page.request.post(
      `${API_BASE_URL}/conversations/${encodeURIComponent(conv.id)}/proposals`,
      {
        data: {
          scheduledStart: slot.scheduledStart,
          scheduledEnd: slot.scheduledEnd,
          totalMinutes: 60,
          location: "부산대학교 정문 인근 스터디룸",
          agreedPriceAmount: 35000,
          learningGoal: "파이썬 판다스 1:1 집중 실습 (E2E)",
        },
      },
    );
    expect(proposalRes.ok()).toBeTruthy();
    const proposal = (await proposalRes.json()) as { id: string; agreedByLearner: boolean };
    expect(proposal.agreedByLearner).toBe(true);

    // 3) 별도 API 컨텍스트로 상대 튜터 로그인 및 제안서 동의
    const tutorApi = await playwrightRequest.newContext({ baseURL: API_BASE_URL });
    try {
      const tutorLoginRes = await tutorApi.post("/auth/login", {
        data: {
          email: "tutor-verified@campus.ac.kr",
          password: "Password123!",
        },
      });
      expect(tutorLoginRes.ok()).toBeTruthy();

      const agreeRes = await tutorApi.post(
        `/conversations/${encodeURIComponent(conv.id)}/proposals/${encodeURIComponent(proposal.id)}/agree`,
        { data: {} },
      );
      expect(agreeRes.ok()).toBeTruthy();
      const agreedProposal = (await agreeRes.json()) as { status: string };
      expect(agreedProposal.status).toBe("agreed");
    } finally {
      await tutorApi.dispose();
    }

    // 4) 브라우저에서 협의방 진입 -> 합의서로 예약 생성 및 체크아웃 페이지 이동
    await page.goto(`/chat/${encodeURIComponent(conv.id)}`);
    await expect(page.getByText("양측 합의 완료").first()).toBeVisible();

    await page.getByRole("button", { name: "합의서로 예약 생성 및 결제하기" }).click();
    await expect(page).toHaveURL(/\/bookings\/[^/]+\/checkout/);

    // 5) 체크아웃 화면에서 모의 결제(테스트 환경) 안내 문구 확인
    await expect(page.getByRole("heading", { name: "수업 에스크로 결제" })).toBeVisible();
    await expect(page.getByText("모의 결제(테스트 환경)").first()).toBeVisible();
    await expect(
      page.getByText("실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다.").first(),
    ).toBeVisible();

    // 필수 동의 2종(에스크로 환불 규정 + 독립 프리랜서 고지) 체크 후 결제 실행
    await page.locator("#escrow-refund-agreement").check();
    await page.locator("#freelancer-policy-agreement").check();
    await page.getByRole("button", { name: /모의 결제 진행하기/ }).click();

    // 6) 확정 티켓/영수증 페이지 이동 및 영수증 번호(RCP-) 확인
    await expect(page).toHaveURL(/\/bookings\/[^/]+\/confirmation/);
    await expect(page.getByRole("heading", { name: "수업 확정 티켓 · 영수증" })).toBeVisible();
    await expect(page.getByText("모의 결제(테스트 환경)").first()).toBeVisible();
    await expect(page.getByText(/영수증\s+RCP-[A-Z0-9-]+/)).toBeVisible();
  });
});
