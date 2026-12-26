import { describe, expect, it } from "vitest";
import { CourseService } from "../course/course.service";
import { TutorProfileController } from "../identity/tutor-profile.controller";
import { TutorProfileRepository } from "../identity/tutor-profile.repository";
import { TutorProfileService } from "../identity/tutor-profile.service";
import { evaluateTutorTier } from "../identity/tutor-tier.policy";
import { InMemoryReviewRepository } from "../reviews/review.repository";
import { VerificationsService } from "../verifications/verifications.service";
import { InMemoryBillingRepository } from "./billing.repository";
import { BillingService } from "./billing.service";
import { applyTierFeeDiscount, calculateTieredTuitionFees, calculateTuitionFees } from "./fee-calculator";
import { SettlementController } from "./settlement.controller";
import { TestEscrowPaymentGateway } from "./test-escrow-payment.gateway";

describe("Tutor Tier Policy & Billing Fee Discount", () => {
  it("evaluates standard/bronze/silver/gold cumulative fee discounts accurately", () => {
    const standard = evaluateTutorTier({ tutorId: "t-1", completedCount: 2, averageRating: 4.9 });
    expect(standard.tier).toBe("standard");
    expect(standard.baseFeeBps).toBe(1500);
    expect(standard.discountBps).toBe(0);
    expect(standard.effectiveFeeBps).toBe(1500);
    expect(standard.nextTier?.tier).toBe("bronze");

    const lowRatingBronze = evaluateTutorTier({ tutorId: "t-1", completedCount: 5, averageRating: 3.9 });
    expect(lowRatingBronze.tier).toBe("standard");

    const nullRatingBronze = evaluateTutorTier({ tutorId: "t-1", completedCount: 5, averageRating: null });
    expect(nullRatingBronze.tier).toBe("standard");

    const bronze = evaluateTutorTier({ tutorId: "t-1", completedCount: 3, averageRating: 4.0 });
    expect(bronze.tier).toBe("bronze");
    expect(bronze.discountBps).toBe(200);
    expect(bronze.effectiveFeeBps).toBe(1300);
    expect(bronze.nextTier?.tier).toBe("silver");

    const silver = evaluateTutorTier({ tutorId: "t-1", completedCount: 10, averageRating: 4.3 });
    expect(silver.tier).toBe("silver");
    expect(silver.discountBps).toBe(500);
    expect(silver.effectiveFeeBps).toBe(1000);
    expect(silver.nextTier?.tier).toBe("gold");

    const gold = evaluateTutorTier({ tutorId: "t-1", completedCount: 25, averageRating: 4.6 });
    expect(gold.tier).toBe("gold");
    expect(gold.discountBps).toBe(1000);
    expect(gold.effectiveFeeBps).toBe(500);
    expect(gold.nextTier).toBeNull();
  });

  it("calculates exact KRW fees for standard (15%), bronze (13%), silver (10%), and gold (5%)", () => {
    expect(applyTierFeeDiscount(1500, 0)).toBe(1500);
    expect(applyTierFeeDiscount(1500, 200)).toBe(1300);
    expect(applyTierFeeDiscount(1500, 500)).toBe(1000);
    expect(applyTierFeeDiscount(1500, 1000)).toBe(500);

    const standardFees = calculateTuitionFees(30000);
    expect(standardFees.educatorFeeAmount).toBe(4500);
    expect(standardFees.tutorPayoutAmount).toBe(25500);

    const bronzeFees = calculateTieredTuitionFees(30000, 0, 1500, 200);
    expect(bronzeFees.effectiveFeeBps).toBe(1300);
    expect(bronzeFees.educatorFeeAmount).toBe(3900);
    expect(bronzeFees.tutorPayoutAmount).toBe(26100);

    const silverFees = calculateTieredTuitionFees(30000, 0, 1500, 500);
    expect(silverFees.effectiveFeeBps).toBe(1000);
    expect(silverFees.educatorFeeAmount).toBe(3000);
    expect(silverFees.tutorPayoutAmount).toBe(27000);

    const goldFees = calculateTieredTuitionFees(30000, 0, 1500, 1000);
    expect(goldFees.effectiveFeeBps).toBe(500);
    expect(goldFees.educatorFeeAmount).toBe(1500);
    expect(goldFees.tutorPayoutAmount).toBe(28500);
  });

  it("automatically applies tutor tier discount in BillingService based on captured count and reviews", async () => {
    const billingRepo = new InMemoryBillingRepository();
    const reviewRepo = new InMemoryReviewRepository();
    const billing = new BillingService(billingRepo, new TestEscrowPaymentGateway(), reviewRepo);

    // Seed 3 captured obligations & 1 review >= 4.0 -> bronze (1300 bps)
    for (let i = 1; i <= 3; i += 1) {
      await billing.createPaymentObligation({
        bookingId: `bk-${i}`,
        learnerId: `learner-${i}`,
        tutorId: "tutor-tier-1",
        agreedPriceAmount: 30000,
      });
      await billing.markCaptured(`bk-${i}`);
    }
    await reviewRepo.create({
      bookingId: "bk-1",
      courseId: "course-1",
      tutorId: "tutor-tier-1",
      learnerId: "learner-1",
      learnerDisplayName: "학습자-1",
      rating: 5,
      tags: [],
      comment: "좋아요",
      isHidden: false,
    });

    const bronzeObligation = await billing.createPaymentObligation({
      bookingId: "bk-4",
      learnerId: "learner-4",
      tutorId: "tutor-tier-1",
      agreedPriceAmount: 30000,
    });
    expect(bronzeObligation.tutorTier).toBe("bronze");
    expect(bronzeObligation.baseFeeBps).toBe(1500);
    expect(bronzeObligation.discountBps).toBe(200);
    expect(bronzeObligation.effectiveFeeBps).toBe(1300);
    expect(bronzeObligation.educatorFeeAmount).toBe(3900);
    expect(bronzeObligation.tutorPayoutAmount).toBe(26100);

    const summary = await billing.getTutorSettlements("tutor-tier-1");
    expect(summary.tier).toBe("bronze");
    expect(summary.tierLabel).toBe("브론즈");
    expect(summary.baseFeeBps).toBe(1500);
    expect(summary.discountBps).toBe(200);
    expect(summary.effectiveFeeBps).toBe(1300);
    expect(summary.feeRateBps).toBe(1300);
    expect(summary.completedCount).toBe(3);
    expect(summary.averageRating).toBe(5);
    expect(summary.nextTier?.tier).toBe("silver");
  });

  it("delegates GET /tutor/tier and GET /tutor/settlements consistently across all 4 tiers", async () => {
    const billingRepo = new InMemoryBillingRepository();
    const reviewRepo = new InMemoryReviewRepository();
    const billing = new BillingService(billingRepo, new TestEscrowPaymentGateway(), reviewRepo);
    const profileService = new TutorProfileService(
      new TutorProfileRepository(),
      {} as VerificationsService,
      {} as CourseService,
      undefined,
      billing,
    );
    const profileController = new TutorProfileController(profileService);
    const settlementController = new SettlementController(billing);

    const tutorUser = { userId: "tutor-gold-path", roles: ["tutor"] } as never;

    // 1. Standard (0 completed)
    expect((await profileController.getMyTier(tutorUser)).effectiveFeeBps).toBe(1500);
    expect((await settlementController.getMySettlements(tutorUser)).effectiveFeeBps).toBe(1500);

    // 2. Seed 25 captured lessons + 4.8 rating -> Gold (500 bps)
    for (let i = 1; i <= 25; i += 1) {
      await billing.createPaymentObligation({
        bookingId: `gold-bk-${i}`,
        learnerId: `learner-${i}`,
        tutorId: "tutor-gold-path",
        agreedPriceAmount: 30000,
      });
      await billing.markCaptured(`gold-bk-${i}`);
    }
    await reviewRepo.create({
      bookingId: "gold-bk-1",
      courseId: "course-1",
      tutorId: "tutor-gold-path",
      learnerId: "learner-1",
      learnerDisplayName: "학습자-1",
      rating: 5,
      tags: [],
      comment: "최고의 수업",
      isHidden: false,
    });

    const goldTier = await profileController.getMyTier(tutorUser);
    expect(goldTier.tier).toBe("gold");
    expect(goldTier.baseFeeBps).toBe(1500);
    expect(goldTier.discountBps).toBe(1000);
    expect(goldTier.effectiveFeeBps).toBe(500);
    expect(goldTier.nextTier).toBeNull();

    const goldSettlements = await settlementController.getMySettlements(tutorUser);
    expect(goldSettlements.tier).toBe("gold");
    expect(goldSettlements.discountBps).toBe(1000);
    expect(goldSettlements.effectiveFeeBps).toBe(500);
  });
});
