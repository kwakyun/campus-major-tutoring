import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "../../apps/api/src/common/errors";
import { IdempotencyStore } from "../../apps/api/src/common/idempotency.store";
import { PgPoolService } from "../../apps/api/src/common/persistence/postgres";
import { PgUnitOfWork } from "../../apps/api/src/common/persistence/unit-of-work";
import { PgUserRepository } from "../../apps/api/src/modules/auth/pg-user.repository";
import { PgBillingRepository } from "../../apps/api/src/modules/billing/pg-billing.repository";
import type { PaymentObligationRecord, PaymentTransactionRecord } from "../../apps/api/src/modules/billing/billing.types";
import type { BookingRecord } from "../../apps/api/src/modules/booking/booking.types";
import { PgBookingRepository } from "../../apps/api/src/modules/booking/pg-booking.repository";
import { PgCoursesRepository } from "../../apps/api/src/modules/course/pg-courses.repository";
import { PgNegotiationRepository } from "../../apps/api/src/modules/negotiation/pg-negotiation.repository";
import { PgReviewRepository } from "../../apps/api/src/modules/reviews/pg-review.repository";

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const SEED_CAMPUS_ID = "00000000-0000-0000-0000-000000000001";
const SEED_LIFE_ZONE_ID = "00000000-0000-0000-0000-000000000101";
const SEED_SUBJECT_CS = "00000000-0000-0000-0000-000000000203";

if (!DATABASE_URL) {
  console.log("[pg-test] DATABASE_URL 미설정으로 건너뜀 (pg-tx-booking-billing.spec.ts)");
}

describe.skipIf(!DATABASE_URL)("PG 트랜잭션 통합: 1:N 정원·중복·충돌·결제 멱등·후기·재시작", () => {
  const prevPersistenceMode = process.env.PERSISTENCE_MODE;
  const createdUserIds: string[] = [];
  const createdCourseIds: string[] = [];
  const createdIdemKeys: string[] = [];
  let pool: PgPoolService;

  beforeAll(async () => {
    process.env.PERSISTENCE_MODE = "postgres";
    pool = new PgPoolService({ connectionString: DATABASE_URL });
    await pool.query(
      `INSERT INTO campuses (id, name, region) VALUES ($1, '부산대학교', '부산') ON CONFLICT (id) DO NOTHING`,
      [SEED_CAMPUS_ID],
    );
    await pool.query(
      `INSERT INTO life_zones (id, name, radius_meters) VALUES ($1, '부산대학교 정문~부산대역 생활권', 1500) ON CONFLICT (id) DO NOTHING`,
      [SEED_LIFE_ZONE_ID],
    );
    await pool.query(
      `INSERT INTO subjects (id, name) VALUES ($1, '자료구조와 알고리즘') ON CONFLICT (id) DO NOTHING`,
      [SEED_SUBJECT_CS],
    );
  });

  afterAll(async () => {
    if (pool) {
      if (createdIdemKeys.length > 0) {
        await pool.query(`DELETE FROM idempotency_keys WHERE idem_key = ANY($1::text[])`, [createdIdemKeys]);
      }
      if (createdCourseIds.length > 0) {
        await pool.query(
          `DELETE FROM reviews WHERE course_id = ANY($1::uuid[])`,
          [createdCourseIds],
        );
        await pool.query(
          `DELETE FROM settlements WHERE booking_id IN (SELECT id FROM bookings WHERE course_id = ANY($1::uuid[]))`,
          [createdCourseIds],
        );
        await pool.query(
          `DELETE FROM bookings WHERE course_id = ANY($1::uuid[])`,
          [createdCourseIds],
        );
        await pool.query(
          `DELETE FROM conversations WHERE course_id = ANY($1::uuid[])`,
          [createdCourseIds],
        );
        await pool.query(`DELETE FROM courses WHERE id = ANY($1::uuid[])`, [createdCourseIds]);
      }
      if (createdUserIds.length > 0) {
        await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
      }
      await pool.onModuleDestroy();
    }
    if (prevPersistenceMode === undefined) {
      delete process.env.PERSISTENCE_MODE;
    } else {
      process.env.PERSISTENCE_MODE = prevPersistenceMode;
    }
  });

  it("1:N 정원 초과·동일 학생 중복·타 수업 시간 충돌·결제 멱등·후기 1건 제약·UnitOfWork 롤백 및 재시작 유지를 검증한다", async () => {
    const suffix = randomUUID().slice(0, 8);
    const userRepo = new PgUserRepository(pool);
    const coursesRepo = new PgCoursesRepository(pool);
    const negRepo = new PgNegotiationRepository(pool);
    const bookingRepo = new PgBookingRepository(pool);
    const billingRepo = new PgBillingRepository(pool);
    const reviewRepo = new PgReviewRepository(pool);
    const uow = new PgUnitOfWork(pool);
    const idemStore = new IdempotencyStore(pool);

    // 1. 튜터 1명 + 학습자 4명 생성
    const tutor = await userRepo.createUser({
      email: `pg-bk-tutor-${suffix}@example.invalid`,
      displayName: "예약 튜터",
      passwordHash: "hash",
      roles: ["tutor"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: SEED_CAMPUS_ID, affiliationType: "enrolled" },
    });
    createdUserIds.push(tutor.userId);

    const learners = await Promise.all(
      [1, 2, 3, 4].map(async (n) => {
        const u = await userRepo.createUser({
          email: `pg-bk-learner-${n}-${suffix}@example.invalid`,
          displayName: `학습자${n}`,
          passwordHash: "hash",
          roles: ["learner"],
          identityVerificationStatus: "self_reported",
          schoolAffiliation: { campusId: null, affiliationType: "prep" },
        });
        createdUserIds.push(u.userId);
        return u;
      }),
    );

    // 2. 1:N 그룹 수업(capacity=2) + 별도 1:1 수업(시간 충돌 테스트용)
    const groupCourse = await coursesRepo.createAsync(tutor.userId, {
      subjectId: SEED_SUBJECT_CS,
      category: "it",
      classFormat: "group",
      capacity: 2,
      lifeZoneId: SEED_LIFE_ZONE_ID,
      learningGoal: `1:N 그룹 수업 ${suffix}`,
      askingPrice: 30000,
    });
    const otherCourse = await coursesRepo.createAsync(tutor.userId, {
      subjectId: SEED_SUBJECT_CS,
      category: "it",
      classFormat: "one_on_one",
      capacity: 1,
      lifeZoneId: SEED_LIFE_ZONE_ID,
      learningGoal: `다른 1:1 수업 ${suffix}`,
      askingPrice: 40000,
    });
    createdCourseIds.push(groupCourse.id, otherCourse.id);

    const slotStart = "2026-11-10T10:00:00.000Z";
    const slotEnd = "2026-11-10T11:00:00.000Z";

    // 학습자 4명 각각의 합의된 제안서 준비
    const preparedBookings: BookingRecord[] = [];
    for (const learner of learners) {
      const conv = await negRepo.createConversationAsync(
        groupCourse.id,
        tutor.userId,
        learner.userId,
      );
      const prop = await negRepo.createProposalAsync(conv.id, tutor.userId, true, {
        scheduledStart: slotStart,
        scheduledEnd: slotEnd,
        location: "부산대 스터디룸",
        agreedPriceAmount: 30000,
      });
      await negRepo.agreeProposalAsync(prop.id, learner.userId, false);
      const now = new Date().toISOString();
      preparedBookings.push({
        id: `bk-${randomUUID()}`,
        conversationId: conv.id,
        proposalId: prop.id,
        courseId: groupCourse.id,
        tutorId: tutor.userId,
        learnerId: learner.userId,
        scheduledStart: slotStart,
        scheduledEnd: slotEnd,
        totalMinutes: 60,
        location: "부산대 스터디룸",
        agreedPriceAmount: 30000,
        learningGoal: groupCourse.learningGoal,
        status: "pending_payment",
        createdAt: now,
        updatedAt: now,
      });
    }

    // 3. 동시성 시나리오 A: 정원 2명 그룹 수업에 4명 동시 예약 -> 정확히 2명 성공, 2명 409 CONDITION_NOT_MET
    const capacityResults = await Promise.allSettled(
      preparedBookings.map((bk) => bookingRepo.reserveSlotAndSaveBookingAsync(bk, 2)),
    );
    const capFulfilled = capacityResults.filter((r) => r.status === "fulfilled");
    const capRejected = capacityResults.filter((r) => r.status === "rejected");

    expect(capFulfilled).toHaveLength(2);
    expect(capRejected).toHaveLength(2);
    for (const rej of capRejected) {
      if (rej.status === "rejected") {
        expect(rej.reason).toBeInstanceOf(DomainError);
        expect((rej.reason as DomainError).code).toBe("CONDITION_NOT_MET");
      }
    }

    const firstWonBooking =
      capFulfilled[0].status === "fulfilled" ? capFulfilled[0].value.booking : preparedBookings[0];

    // 4. 동시성 시나리오 B: 동일 학습자 중복 예약 -> 409 CONDITION_NOT_MET
    const dupConv = await negRepo.createConversationAsync(
      otherCourse.id,
      tutor.userId,
      firstWonBooking.learnerId,
    );
    const dupProp = await negRepo.createProposalAsync(dupConv.id, tutor.userId, true, {
      scheduledStart: slotStart,
      scheduledEnd: slotEnd,
      location: "부산대",
      agreedPriceAmount: 30000,
    });
    await negRepo.agreeProposalAsync(dupProp.id, firstWonBooking.learnerId, false);

    // 같은 groupCourse + 같은 슬롯 + 같은 학습자 (정원을 5로 늘려도 동일 학습자 중복이므로 차단)
    await expect(
      bookingRepo.reserveSlotAndSaveBookingAsync(
        {
          ...firstWonBooking,
          id: `bk-dup-${randomUUID()}`,
          conversationId: dupConv.id,
          proposalId: dupProp.id,
        },
        5,
      ),
    ).rejects.toMatchObject({ code: "CONDITION_NOT_MET" });

    // 5. 동시성 시나리오 C: 타 수업 겹치는 시간대(10:30~11:30) 예약 -> 409 SCHEDULE_CONFLICT
    const overlapConv = await negRepo.createConversationAsync(
      otherCourse.id,
      tutor.userId,
      learners[3].userId,
    );
    const overlapProp = await negRepo.createProposalAsync(overlapConv.id, tutor.userId, true, {
      scheduledStart: "2026-11-10T10:30:00.000Z",
      scheduledEnd: "2026-11-10T11:30:00.000Z",
      location: "부산대",
      agreedPriceAmount: 40000,
    });
    await negRepo.agreeProposalAsync(overlapProp.id, learners[3].userId, false);
    const nowIso = new Date().toISOString();
    await expect(
      bookingRepo.reserveSlotAndSaveBookingAsync(
        {
          id: `bk-overlap-${randomUUID()}`,
          conversationId: overlapConv.id,
          proposalId: overlapProp.id,
          courseId: otherCourse.id,
          tutorId: tutor.userId,
          learnerId: learners[3].userId,
          scheduledStart: "2026-11-10T10:30:00.000Z",
          scheduledEnd: "2026-11-10T11:30:00.000Z",
          totalMinutes: 60,
          location: "부산대",
          agreedPriceAmount: 40000,
          learningGoal: otherCourse.learningGoal,
          status: "pending_payment",
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        1,
      ),
    ).rejects.toMatchObject({ code: "SCHEDULE_CONFLICT" });

    // 6. PgUnitOfWork 트랜잭션 롤백 검증 (AsyncLocalStorage 같은 커넥션 공유)
    const rollbackKey = `uow-rollback-${suffix}`;
    createdIdemKeys.push(rollbackKey);
    await expect(
      uow.runInTransaction(async () => {
        expect(pool.getCurrentClient()).toBeDefined();
        await idemStore.saveAsync(
          firstWonBooking.learnerId,
          "uow-test",
          rollbackKey,
          { ok: true },
          { saved: true },
        );
        throw new Error("intentional-uow-rollback");
      }),
    ).rejects.toThrowError("intentional-uow-rollback");

    expect(
      await idemStore.checkExistingAsync(firstWonBooking.learnerId, "uow-test", rollbackKey, {
        ok: true,
      }),
    ).toBeNull();

    // 7. 결제 의무(effectiveFeeBps=1000 스냅샷) + 동일 결제 멱등 동시성(5건 동시 -> 1건만 생성)
    const obligation: PaymentObligationRecord = {
      id: `obl-${randomUUID()}`,
      bookingId: firstWonBooking.id,
      learnerId: firstWonBooking.learnerId,
      tutorId: tutor.userId,
      totalAmount: 30000,
      learnerFeeAmount: 0,
      educatorFeeBps: 1000,
      educatorFeeAmount: 3000,
      tutorPayoutAmount: 27000,
      depositAmount: 0,
      tutorTier: "silver",
      baseFeeBps: 1500,
      discountBps: 500,
      effectiveFeeBps: 1000,
      status: "pending",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await billingRepo.saveObligationAsync(obligation);

    const payIdemKey = `pay-idem-${suffix}`;
    createdIdemKeys.push(payIdemKey);
    const payResults = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => {
        const tx: PaymentTransactionRecord = {
          id: `tx-${i}-${randomUUID().slice(0, 8)}`,
          bookingId: firstWonBooking.id,
          idempotencyKey: payIdemKey,
          gatewayMode: "test_escrow",
          paymentMethod: "card",
          amount: 30000,
          receiptNo: `RCP-PG-${suffix}-${i}`,
          status: "authorized",
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return billingRepo.saveTransactionIdempotentAsync(tx);
      }),
    );

    const insertedCount = payResults.filter((r) => r.inserted).length;
    expect(insertedCount).toBe(1);
    const canonicalReceipt = payResults[0].transaction.receiptNo;
    expect(payResults.every((r) => r.transaction.receiptNo === canonicalReceipt)).toBe(true);
    expect(await billingRepo.listTransactionsByBookingIdAsync(firstWonBooking.id)).toHaveLength(1);

    // IdempotencyStore PG 영속화 및 본문 충돌(IDEMPOTENCY_KEY_CONFLICT) 검증
    const idemSave = await idemStore.saveAsync(
      firstWonBooking.learnerId,
      `booking-pay:${firstWonBooking.id}`,
      payIdemKey,
      { paymentMethod: "card", freelancerNoticeAccepted: true },
      { receiptNo: canonicalReceipt },
    );
    expect(idemSave.inserted).toBe(true);
    await expect(
      idemStore.checkExistingAsync(
        firstWonBooking.learnerId,
        `booking-pay:${firstWonBooking.id}`,
        payIdemKey,
        { paymentMethod: "easy_pay", freelancerNoticeAccepted: true },
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_CONFLICT" });

    // 정산 확정(captured) -> settlements 테이블 동기화
    await billingRepo.saveObligationAsync({
      ...obligation,
      status: "captured",
      updatedAt: new Date().toISOString(),
    });
    await bookingRepo.saveAsync({
      ...firstWonBooking,
      status: "completed",
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // 8. 완료 예약당 1후기 유니크 제약 동시성 검증
    const reviewAttempts = await Promise.allSettled([
      reviewRepo.createAsync({
        bookingId: firstWonBooking.id,
        courseId: groupCourse.id,
        tutorId: tutor.userId,
        learnerId: firstWonBooking.learnerId,
        learnerDisplayName: "학습자",
        rating: 5,
        tags: ["친절한 설명"],
        comment: "첫 번째 후기",
        isHidden: false,
      }),
      reviewRepo.createAsync({
        bookingId: firstWonBooking.id,
        courseId: groupCourse.id,
        tutorId: tutor.userId,
        learnerId: firstWonBooking.learnerId,
        learnerDisplayName: "학습자",
        rating: 4,
        tags: ["실습 중심"],
        comment: "중복 후기",
        isHidden: false,
      }),
    ]);
    const revFulfilled = reviewAttempts.filter((r) => r.status === "fulfilled");
    expect(revFulfilled).toHaveLength(1);
    const wonReview = revFulfilled[0].status === "fulfilled" ? revFulfilled[0].value : null;
    expect(wonReview).not.toBeNull();
    const revRejected = reviewAttempts.filter((r) => r.status === "rejected");
    expect(revRejected).toHaveLength(1);
    if (revRejected[0].status === "rejected") {
      expect(revRejected[0].reason).toBeInstanceOf(DomainError);
      expect((revRejected[0].reason as DomainError).code).toBe("CONDITION_NOT_MET");
    }

    // 9. 재시작 시뮬레이션 — 새 풀/저장소 인스턴스로 예약·결제(effectiveFeeBps)·후기·멱등키 유지 검증
    const restartedPool = new PgPoolService({ connectionString: DATABASE_URL });
    try {
      const bookingRepo2 = new PgBookingRepository(restartedPool);
      const billingRepo2 = new PgBillingRepository(restartedPool);
      const reviewRepo2 = new PgReviewRepository(restartedPool);
      const idemStore2 = new IdempotencyStore(restartedPool);

      await Promise.all([
        bookingRepo2.hydrate(),
        billingRepo2.hydrate(),
        reviewRepo2.hydrate(),
        idemStore2.hydrate(),
      ]);

      const loadedBooking = await bookingRepo2.findById(firstWonBooking.id);
      expect(loadedBooking?.status).toBe("completed");

      const loadedObligation = await billingRepo2.findObligationByBookingId(firstWonBooking.id);
      expect(loadedObligation?.status).toBe("captured");
      expect(loadedObligation?.tutorTier).toBe("silver");
      expect(loadedObligation?.effectiveFeeBps).toBe(1000);
      expect(loadedObligation?.tutorPayoutAmount).toBe(27000);

      const loadedTx = await billingRepo2.findTransactionByIdempotencyKey(
        firstWonBooking.id,
        payIdemKey,
      );
      expect(loadedTx?.receiptNo).toBe(canonicalReceipt);

      const loadedReview = await reviewRepo2.findByBookingId(firstWonBooking.id);
      expect(loadedReview?.id).toBe(wonReview?.id);
      expect(loadedReview?.rating).toBe(wonReview?.rating);

      const cachedPay = idemStore2.checkExisting(
        firstWonBooking.learnerId,
        `booking-pay:${firstWonBooking.id}`,
        payIdemKey,
        { paymentMethod: "card", freelancerNoticeAccepted: true },
      ) as { receiptNo: string } | null;
      expect(cachedPay?.receiptNo).toBe(canonicalReceipt);
    } finally {
      await restartedPool.onModuleDestroy();
    }
  });
});
