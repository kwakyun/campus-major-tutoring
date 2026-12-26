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
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
      <TutorSubnav />

      <div>
        <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", letterSpacing: "0.02em" }}>
          FREELANCER SETTLEMENTS &amp; FEE REDUCTION TIER
        </span>
        <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)" }}>
          프리랜서 정산 및 수수료 감면 등급
        </h1>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
          기본 수수료 {formatFeePercent(baseFeeBps)}에서 수수료 감면 등급 승급에 따라 누적 최대 10% 감면(최종 5%) 혜택이 자동 적용됩니다.
        </p>
      </div>

      <FreelancerNotice variant="banner" />

      {/* V3 수수료 감면 등급 · 혜택 카드 (시즌 활동 배지와 별도 체계) */}
      <Card padding="lg">
        <CardBody>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
                <h2 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)" }}>
                  수수료 감면 등급 · 혜택 현황
                </h2>
                <StatusBadge label={`수수료 감면 · ${tierLabel}`} tone={getTutorTierBadgeTone(currentTier)} />
              </div>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-2)" }}>
                기본 {formatFeePercent(baseFeeBps)} → 누적 감면 {formatFeePercent(discountBps)} →{" "}
                <strong style={{ color: "var(--accent)" }}>
                  현재 적용 수수료 {formatFeePercent(effectiveFeeBps)}
                </strong>{" "}
                (골드 달성 시 누적 10% 감면으로 최종 5% 적용)
              </p>
            </div>
            <div>
              <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
                완료 정산 · 평균 평점
              </div>
              <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--ink)", fontFeatureSettings: '"tnum"' }}>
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
                    padding: "14px",
                    borderRadius: "var(--radius-md)",
                    border: isCurrent
                      ? "2px solid var(--brand)"
                      : achieved
                        ? "1px solid var(--tone-positive-border)"
                        : "1px solid var(--line)",
                    background: isCurrent
                      ? "var(--surface-subtle)"
                      : achieved
                        ? "var(--positive-soft)"
                        : "var(--surface)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px", marginBottom: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <strong style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}>{step.label}</strong>
                      {isCurrent ? (
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: "var(--radius-full)",
                            background: "var(--brand-soft)",
                            color: "var(--ink)",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                          }}
                        >
                          현재
                        </span>
                      ) : null}
                    </div>
                    <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: isCurrent ? "var(--accent)" : "var(--ink-2)", fontFeatureSettings: '"tnum"' }}>
                      수수료 {formatFeePercent(step.effectiveFeeBps)}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.8125rem", color: "var(--ink-2)" }}>
                    {step.cumulativeDiscountBps === 0
                      ? "기본 수수료 15%"
                      : `누적 -${formatFeePercent(step.cumulativeDiscountBps)} (+${formatFeePercent(step.stepDiscountBps)} 감면)`}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--ink-3)", marginTop: "4px" }}>
                    {step.minCompletedCount === 0
                      ? "신규 기본 등급"
                      : `완료 ${step.minCompletedCount}건+ · 평점 ${step.minAverageRating.toFixed(1)}+`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 골드(5%) 목표 진행률 */}
          <div style={{ padding: "14px 16px", borderRadius: "var(--radius-md)", background: "var(--surface-subtle)", border: "1px solid var(--line)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "6px", fontSize: "0.82rem", fontWeight: 600, marginBottom: "8px" }}>
              <span style={{ color: "var(--ink)" }}>
                {nextTier
                  ? `다음 등급(${nextTier.tierLabel} · 수수료 ${formatFeePercent(nextTier.effectiveFeeBps)})까지: 완료 ${Math.max(0, nextTier.requiredCompletedCount - completedCount)}건 남음 (평점 ${nextTier.requiredAverageRating.toFixed(1)}+)`
                  : "골드 등급 달성 완료! 누적 10% 감면으로 최소 수수료 5%가 적용 중입니다."}
              </span>
              <span style={{ color: "var(--accent)", fontFeatureSettings: '"tnum"' }}>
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
                background: "var(--line)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${goldProgressPct}%`,
                  height: "100%",
                  background: "var(--brand)",
                  transition: "width 200ms ease-out",
                }}
              />
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--ink-2)", marginTop: "6px" }}>
              골드(5% 수수료) 달성 기준: 완료 수업 {GOLD_TARGET_COMPLETED}건 이상 및 평균 평점 {GOLD_TARGET_RATING.toFixed(1)} 이상
            </div>
          </div>
        </CardBody>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>총 수업료</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--ink)", marginTop: "6px", fontFeatureSettings: '"tnum"' }}>
              총 {totalGross.toLocaleString("ko-KR")}원
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
              플랫폼 수수료 (현재 {formatFeePercent(effectiveFeeBps)})
            </div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--danger)", marginTop: "6px", fontFeatureSettings: '"tnum"' }}>
              -{totalFee.toLocaleString("ko-KR")}원
            </div>
            <div style={{ fontSize: "0.8125rem", color: "var(--ink-3)", marginTop: "4px", fontFeatureSettings: '"tnum"' }}>
              확정 수수료 {(summary?.totalPlatformFeeAmount ?? 0).toLocaleString("ko-KR")}원
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
              프리랜서 정산액 ({formatFeePercent(10000 - effectiveFeeBps)})
            </div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--accent)", marginTop: "6px", fontFeatureSettings: '"tnum"' }}>
              {totalNet.toLocaleString("ko-KR")}원
            </div>
            <div style={{ fontSize: "0.8125rem", color: "var(--ink-3)", marginTop: "4px", fontFeatureSettings: '"tnum"' }}>
              지급 확정 {(summary?.capturedPayoutAmount ?? 0).toLocaleString("ko-KR")}원 · 에스크로 {(summary?.authorizedEscrowAmount ?? 0).toLocaleString("ko-KR")}원
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody>
          <h2 style={{ margin: "0 0 8px 0", fontSize: "1.0625rem", fontWeight: 600, color: "var(--ink)" }}>
            세무 및 정산 안내 (독립 프리랜서)
          </h2>
          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--ink-2)", lineHeight: 1.6 }}>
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
            <p style={{ margin: 0, color: "var(--ink-2)" }}>정산 내역을 조회하는 중...</p>
          </CardBody>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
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
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ color: "var(--ink)", fontWeight: 600, overflowWrap: "anywhere" }}>예약 {item.bookingId}</strong>
                        <StatusBadge label={item.status} size="sm" />
                        <StatusBadge
                          label={`${itemTierLabel} · 수수료 ${formatFeePercent(itemEffectiveBps)}`}
                          tone={itemDiscountBps > 0 ? "positive" : "neutral"}
                          size="sm"
                        />
                      </div>
                      <span style={{ fontSize: "0.82rem", color: "var(--ink-2)", fontFeatureSettings: '"tnum"' }}>
                        총 수업료 {item.totalAmount.toLocaleString("ko-KR")}원 · 수수료 -{item.educatorFeeAmount.toLocaleString("ko-KR")}원
                        {itemDiscountBps > 0 ? ` (감면 -${formatFeePercent(itemDiscountBps)} 적용)` : ""}
                        {item.receiptNo ? ` · 영수증 ${item.receiptNo}` : ""}
                      </span>
                    </div>
                    <div style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--ink)", fontFeatureSettings: '"tnum"' }}>
                      실지급 {item.tutorPayoutAmount.toLocaleString("ko-KR")}원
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
