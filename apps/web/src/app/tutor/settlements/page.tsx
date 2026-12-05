"use client";

import { useEffect, useState } from "react";
import { Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import {
  ApiError,
  BASE_TUTOR_FEE_BPS,
  TUTOR_TIER_POLICY,
  formatFeePercent,
  getMyTutorTier,
  getTutorSettlements,
  getTutorTierBadgeTone,
  type TutorSettlementItem,
  type TutorSettlementSummary,
  type TutorTierCode,
  type TutorTierSummary,
} from "../../../lib/api-client";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { RoleGuard } from "../../../components/role-guard";
import { TutorSubnav } from "../_components/tutor-subnav";

const GOLD_TARGET_COMPLETED = 25;
const GOLD_TARGET_RATING = 4.6;

function TutorSettlementsContent() {
  const [summary, setSummary] = useState<TutorSettlementSummary | null>(null);
  const [tierInfo, setTierInfo] = useState<TutorTierSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [settlementRes, tierRes] = await Promise.all([
          getTutorSettlements().catch((err) => {
            if (err instanceof ApiError && err.status === 404) return null;
            throw err;
          }),
          getMyTutorTier().catch(() => null),
        ]);
        setSummary(settlementRes);
        setTierInfo(tierRes);
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "정산 내역을 불러오지 못했습니다.");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  const items: TutorSettlementItem[] = summary?.items ?? [];
  const currentTier: TutorTierCode = tierInfo?.tier ?? summary?.tier ?? "standard";
  const tierLabel =
    tierInfo?.tierLabel ??
    summary?.tierLabel ??
    TUTOR_TIER_POLICY.find((t) => t.tier === currentTier)?.label ??
    "일반";
  const baseFeeBps = tierInfo?.baseFeeBps ?? summary?.baseFeeBps ?? BASE_TUTOR_FEE_BPS;
  const discountBps = tierInfo?.discountBps ?? summary?.discountBps ?? 0;
  const effectiveFeeBps =
    tierInfo?.effectiveFeeBps ?? summary?.effectiveFeeBps ?? summary?.feeRateBps ?? BASE_TUTOR_FEE_BPS;
  const completedCount = tierInfo?.completedCount ?? summary?.completedCount ?? 0;
  const averageRating = tierInfo?.averageRating ?? summary?.averageRating ?? null;
  const nextTier = tierInfo?.nextTier ?? summary?.nextTier ?? null;

  const totalGross = items.reduce((sum, s) => sum + s.totalAmount, 0);
  const totalFee = items.reduce((sum, s) => sum + s.educatorFeeAmount, 0);
  const totalNet = items.reduce((sum, s) => sum + s.tutorPayoutAmount, 0);
  const goldProgressPct = Math.min(100, Math.round((completedCount / GOLD_TARGET_COMPLETED) * 100));
  const currentTierIndex = TUTOR_TIER_POLICY.findIndex((p) => p.tier === currentTier);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <TutorSubnav />

      <div>
        <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--primary-olive)", letterSpacing: "0.04em" }}>
          FREELANCER SETTLEMENTS &amp; TIER BENEFITS
        </span>
        <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.9rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
          프리랜서 정산 및 등급별 수수료 감면
        </h1>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
          기본 수수료 {formatFeePercent(baseFeeBps)}에서 등급 승급에 따라 누적 최대 10% 감면(최종 5%) 혜택이 자동 적용됩니다.
        </p>
      </div>

      <FreelancerNotice variant="banner" />

      {/* 현재 튜터 등급 · 수수료 감면 혜택 카드 */}
      <Card padding="lg">
        <CardBody>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                  현재 튜터 등급 · 수수료 감면 혜택
                </h2>
                <StatusBadge label={`${tierLabel} 튜터`} tone={getTutorTierBadgeTone(currentTier)} />
              </div>
              <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
                기본 {formatFeePercent(baseFeeBps)} → 누적 감면 {formatFeePercent(discountBps)} →{" "}
                <strong style={{ color: "var(--primary-olive)" }}>
                  현재 적용 수수료 {formatFeePercent(effectiveFeeBps)}
                </strong>{" "}
                (골드 달성 시 누적 10% 감면으로 최종 5% 적용)
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)" }}>
                완료 정산 · 평균 평점
              </div>
              <div style={{ fontSize: "1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                {completedCount}건 · {averageRating !== null ? `★ ${averageRating.toFixed(1)}` : "후기 대기"}
              </div>
            </div>
          </div>

          {/* 누적 수수료 감면 로드맵 바 (15% -> 13% -> 10% -> 5%) */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "10px", marginBottom: "16px" }}>
            {TUTOR_TIER_POLICY.map((step, idx) => {
              const achieved = idx <= currentTierIndex;
              const isCurrent = step.tier === currentTier;
              return (
                <div
                  key={step.tier}
                  style={{
                    padding: "12px",
                    borderRadius: "var(--radius-sm)",
                    border: isCurrent
                      ? "2px solid var(--charcoal-deep)"
                      : achieved
                        ? "1px solid var(--tone-positive-border)"
                        : "1px solid var(--border-subtle)",
                    background: isCurrent
                      ? "var(--bg-ivory)"
                      : achieved
                        ? "var(--tone-positive-bg)"
                        : "var(--bg-surface)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <strong style={{ fontSize: "0.88rem", color: "var(--charcoal-deep)" }}>{step.label}</strong>
                    <span style={{ fontSize: "0.78rem", fontWeight: 800, color: isCurrent ? "var(--primary-olive)" : "var(--text-muted)" }}>
                      수수료 {formatFeePercent(step.effectiveFeeBps)}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                    {step.cumulativeDiscountBps === 0
                      ? "기본 수수료 15%"
                      : `누적 -${formatFeePercent(step.cumulativeDiscountBps)} (+${formatFeePercent(step.stepDiscountBps)} 감면)`}
                  </div>
                  <div style={{ fontSize: "0.74rem", color: "var(--text-dim)", marginTop: "4px" }}>
                    {step.minCompletedCount === 0
                      ? "신규 기본 등급"
                      : `완료 ${step.minCompletedCount}건+ · 평점 ${step.minAverageRating.toFixed(1)}+`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 골드(5%) 목표 진행률 */}
          <div style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--bg-ivory)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", fontWeight: 700, marginBottom: "6px" }}>
              <span style={{ color: "var(--charcoal-deep)" }}>
                {nextTier
                  ? `다음 등급(${nextTier.tierLabel} · 수수료 ${formatFeePercent(nextTier.effectiveFeeBps)})까지: 완료 ${Math.max(0, nextTier.requiredCompletedCount - completedCount)}건 남음 (평점 ${nextTier.requiredAverageRating.toFixed(1)}+)`
                  : "최고 등급(골드) 달성! 누적 10% 감면으로 최소 수수료 5%가 적용 중입니다."}
              </span>
              <span style={{ color: "var(--primary-olive)" }}>
                골드 목표 {completedCount}/{GOLD_TARGET_COMPLETED}건 ({goldProgressPct}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={goldProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                width: "100%",
                height: "8px",
                borderRadius: "var(--radius-full)",
                background: "var(--border-subtle)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${goldProgressPct}%`,
                  height: "100%",
                  background: "var(--primary-olive)",
                  transition: "width 0.25s ease",
                }}
              />
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: "6px" }}>
              골드(5% 수수료) 달성 기준: 완료 수업 {GOLD_TARGET_COMPLETED}건 이상 및 평균 평점 {GOLD_TARGET_RATING.toFixed(1)} 이상
            </div>
          </div>
        </CardBody>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-muted)" }}>총 수업료</div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--charcoal-deep)", marginTop: "6px" }}>
              {totalGross.toLocaleString()}원
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-muted)" }}>
              플랫폼 수수료 (현재 {formatFeePercent(effectiveFeeBps)})
            </div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--tone-critical-text)", marginTop: "6px" }}>
              -{totalFee.toLocaleString()}원
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: "4px" }}>
              확정 수수료 {(summary?.totalPlatformFeeAmount ?? 0).toLocaleString()}원
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-muted)" }}>
              프리랜서 정산액 ({formatFeePercent(10000 - effectiveFeeBps)})
            </div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--primary-olive)", marginTop: "6px" }}>
              {totalNet.toLocaleString()}원
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: "4px" }}>
              지급 확정 {(summary?.capturedPayoutAmount ?? 0).toLocaleString()}원 · 에스크로 {(summary?.authorizedEscrowAmount ?? 0).toLocaleString()}원
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody>
          <h2 style={{ margin: "0 0 8px 0", fontSize: "0.98rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            세무 및 정산 안내 (독립 프리랜서)
          </h2>
          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
            전공한시간 튜터는 플랫폼 소속 근로자가 아닌 독립 프리랜서 교육자로 활동합니다.
            정산 금액은 종합소득세 신고 대상 사업소득 또는 기타소득에 해당하며, 관련 세무 신고 의무는 튜터 본인에게 있습니다.
          </p>
        </CardBody>
      </Card>

      {errorText && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--tone-critical-bg)",
            color: "var(--tone-critical-text)",
            fontSize: "0.86rem",
          }}
        >
          {errorText}
        </div>
      )}

      {isLoading ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, color: "var(--text-muted)" }}>정산 내역을 조회하는 중...</p>
          </CardBody>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
              아직 정산 예정이거나 지급 완료된 내역이 없습니다.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {items.map((item) => {
            const itemEffectiveBps = item.effectiveFeeBps ?? item.educatorFeeBps;
            const itemDiscountBps = item.discountBps ?? Math.max(0, BASE_TUTOR_FEE_BPS - itemEffectiveBps);
            const itemTierLabel =
              TUTOR_TIER_POLICY.find((t) => t.tier === item.tutorTier)?.label ?? tierLabel;

            return (
              <Card key={item.obligationId}>
                <CardBody>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ color: "var(--charcoal-deep)" }}>예약 {item.bookingId}</strong>
                        <StatusBadge label={item.status} size="sm" />
                        <StatusBadge
                          label={`${itemTierLabel} · 수수료 ${formatFeePercent(itemEffectiveBps)}`}
                          tone={itemDiscountBps > 0 ? "positive" : "neutral"}
                          size="sm"
                        />
                      </div>
                      <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                        수업료 {item.totalAmount.toLocaleString()}원 · 수수료 -{item.educatorFeeAmount.toLocaleString()}원
                        {itemDiscountBps > 0 ? ` (감면 -${formatFeePercent(itemDiscountBps)} 적용)` : ""}
                        {item.receiptNo ? ` · 영수증 ${item.receiptNo}` : ""}
                      </span>
                    </div>
                    <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                      실지급 {item.tutorPayoutAmount.toLocaleString()}원
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function TutorSettlementsPage() {
  return (
    <RoleGuard allowedRoles={["tutor"]}>
      <TutorSettlementsContent />
    </RoleGuard>
  );
}
