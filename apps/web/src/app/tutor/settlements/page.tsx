"use client";

import { useEffect, useState } from "react";
import { Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { ApiError } from "../../../lib/api-client";
import { apiEndpoint } from "../../../lib/generated/api-operations";
import { request } from "../../../lib/api/http";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { RoleGuard } from "../../../components/role-guard";
import { TutorSubnav } from "../_components/tutor-subnav";

interface SettlementRecord {
  id: string;
  bookingId: string;
  tutorId: string;
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  status: string;
  releasedAt?: string | null;
  createdAt?: string;
}

function TutorSettlementsContent() {
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const list = await request<SettlementRecord[]>(
          apiEndpoint("GET /tutor/settlements"),
        );
        setSettlements(Array.isArray(list) ? list : []);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setSettlements([]);
        } else {
          setErrorText(err instanceof Error ? err.message : "정산 내역을 불러오지 못했습니다.");
        }
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  const totalGross = settlements.reduce((sum, s) => sum + (s.grossAmount ?? 0), 0);
  const totalFee = settlements.reduce((sum, s) => sum + (s.feeAmount ?? 0), 0);
  const totalNet = settlements.reduce((sum, s) => sum + (s.netAmount ?? 0), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <TutorSubnav />

      <div>
        <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--primary-olive)", letterSpacing: "0.04em" }}>
          FREELANCER SETTLEMENTS
        </span>
        <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.9rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
          프리랜서 정산 내역
        </h1>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
          완료된 수업의 총 수업료, 플랫폼 중개 수수료(15%), 실지급 정산액을 확인할 수 있습니다.
        </p>
      </div>

      <FreelancerNotice variant="banner" />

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
            <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-muted)" }}>플랫폼 수수료 (15%)</div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--tone-critical-text)", marginTop: "6px" }}>
              -{totalFee.toLocaleString()}원
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-muted)" }}>프리랜서 정산액 (85%)</div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--primary-olive)", marginTop: "6px" }}>
              {totalNet.toLocaleString()}원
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
      ) : settlements.length === 0 ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
              아직 정산 예정이거나 지급 완료된 내역이 없습니다.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {settlements.map((item) => (
            <Card key={item.id}>
              <CardBody>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <strong style={{ color: "var(--charcoal-deep)" }}>예약 {item.bookingId}</strong>
                      <StatusBadge label={item.status} size="sm" />
                    </div>
                    <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                      수업료 {item.grossAmount.toLocaleString()}원 · 수수료 {item.feeAmount.toLocaleString()}원
                    </span>
                  </div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                    실지급 {item.netAmount.toLocaleString()}원
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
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
