"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  BASE_TUTOR_FEE_BPS,
  formatFeePercent,
  getMyTutorTier,
  getTutorPublicProfile,
  getTutorTierBadgeTone,
  upsertTutorProfile,
  type TutorCareerItem,
  type TutorTierSummary,
} from "../../../lib/api-client";
import { apiEndpoint } from "../../../lib/generated/api-operations";
import { request } from "../../../lib/api/http";
import { Button, Card, CardBody, FormField, StatusBadge } from "@campus-major-tutoring/ui";
import { useOptionalAuth } from "../../../components/auth-provider";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { RoleGuard } from "../../../components/role-guard";
import { TutorSubnav } from "../_components/tutor-subnav";

type VerificationType = "school_enrollment" | "major" | "career" | "certification";

interface VerificationRecord {
  id: string;
  userId: string;
  type: VerificationType;
  evidenceKey: string;
  status: "pending" | "verified" | "rejected";
  rejectionReason?: string | null;
  createdAt: string;
}

const VERIFICATION_TYPE_LABELS: Record<VerificationType, string> = {
  school_enrollment: "재학 / 졸업 증명",
  major: "전공 이수 확인",
  career: "경력 / 활동 증빙",
  certification: "자격증 / 어학 성적",
};

function TutorProfileContent() {
  const { user } = useOptionalAuth();
  const [school, setSchool] = useState("");
  const [major, setMajor] = useState("");
  const [careers, setCareers] = useState<TutorCareerItem[]>([{ label: "", verified: false }]);

  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);
  const [tierInfo, setTierInfo] = useState<TutorTierSummary | null>(null);
  const [verType, setVerType] = useState<VerificationType>("school_enrollment");
  const [evidenceKey, setEvidenceKey] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSubmittingVer, setIsSubmittingVer] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);
  const [verSuccessText, setVerSuccessText] = useState<string | null>(null);

  async function loadAll(userId: string) {
    setIsLoading(true);
    setErrorText(null);
    try {
      const [profile, myVers, myTier] = await Promise.all([
        getTutorPublicProfile(userId).catch(() => null),
        request<VerificationRecord[]>(apiEndpoint("GET /verifications")).catch(() => [] as VerificationRecord[]),
        getMyTutorTier().catch(() => null),
      ]);
      if (profile) {
        setSchool(profile.school ?? "");
        setMajor(profile.major ?? "");
      }
      setVerifications(Array.isArray(myVers) ? myVers : []);
      setTierInfo(myTier);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "프로필 조회에 실패했습니다.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (user?.userId) {
      void loadAll(user.userId);
    }
  }, [user?.userId]);

  function handleAddCareer() {
    setCareers([...careers, { label: "", verified: false }]);
  }

  function handleCareerChange(index: number, val: string) {
    const next = [...careers];
    next[index] = { ...next[index], label: val };
    setCareers(next);
  }

  function handleRemoveCareer(index: number) {
    setCareers(careers.filter((_, i) => i !== index));
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setIsSavingProfile(true);
    setErrorText(null);
    setSuccessText(null);

    try {
      const validCareers = careers.filter((c) => c.label.trim().length > 0);
      await upsertTutorProfile({
        selfReportedSchool: school.trim() || undefined,
        selfReportedMajor: major.trim() || undefined,
        selfReportedCareer: validCareers,
      });
      setSuccessText("튜터 자기기재 프로필이 저장되었습니다.");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "프로필 저장 중 오류가 발생했습니다.");
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleSubmitVerification(e: FormEvent) {
    e.preventDefault();
    setErrorText(null);
    setVerSuccessText(null);

    if (!evidenceKey.trim()) {
      setErrorText("증빙 서류 파일명 또는 키를 입력해주세요.");
      return;
    }

    setIsSubmittingVer(true);
    try {
      const created = await request<VerificationRecord>(apiEndpoint("POST /verifications"), {
        body: JSON.stringify({
          type: verType,
          evidenceKey: evidenceKey.trim(),
        }),
      });
      setVerifications((prev) => [created, ...prev]);
      setEvidenceKey("");
      setVerSuccessText("인증 서류가 제출되었습니다. 관리자 심사 후 배지가 부여됩니다.");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorText(`${err.code}: ${err.message}`);
      } else {
        setErrorText("인증 서류 제출 중 오류가 발생했습니다.");
      }
    } finally {
      setIsSubmittingVer(false);
    }
  }

  return (
    <div style={{ maxWidth: "760px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
      <TutorSubnav />

      <div className="cmt-section-header" style={{ marginBottom: 0 }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", letterSpacing: "0.02em" }}>
            TUTOR PROFILE &amp; VERIFICATION
          </span>
          <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)" }}>
            튜터 프로필 및 공식 인증
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
            독립 프리랜서 활동 고지 확인, 자기기재 학력·경력 관리 및 공식 인증 서류를 제출할 수 있습니다.
          </p>
        </div>
        {user && (
          <StatusBadge
            label={
              user.freelancerAcknowledgedAt
                ? `프리랜서 동의 완료 (${new Date(user.freelancerAcknowledgedAt).toLocaleDateString()})`
                : "프리랜서 고지 확인됨"
            }
            tone="positive"
          />
        )}
      </div>

      <FreelancerNotice variant="banner" />

      {/* V3 수수료 감면 등급 및 혜택 현황 (시즌 배지와 별도 체계) */}
      <Card>
        <CardBody>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <strong style={{ fontSize: "0.98rem", fontWeight: 600, color: "var(--ink)" }}>
                  수수료 감면 등급 및 혜택
                </strong>
                <StatusBadge
                  label={`수수료 감면 · ${tierInfo?.tierLabel ?? "일반"}`}
                  tone={getTutorTierBadgeTone(tierInfo?.tier ?? "standard")}
                  size="sm"
                />
                <StatusBadge
                  label={`적용 수수료 ${formatFeePercent(tierInfo?.effectiveFeeBps ?? BASE_TUTOR_FEE_BPS)}`}
                  tone={(tierInfo?.discountBps ?? 0) > 0 ? "positive" : "neutral"}
                  size="sm"
                />
              </div>
              <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--ink-2)" }}>
                {tierInfo?.nextTier
                  ? `완료 ${tierInfo.completedCount}건 · 평점 ${tierInfo.averageRating !== null ? tierInfo.averageRating.toFixed(1) : "-"} | 다음 ${tierInfo.nextTier.tierLabel}(수수료 ${formatFeePercent(tierInfo.nextTier.effectiveFeeBps)})까지 완료 ${Math.max(0, tierInfo.nextTier.requiredCompletedCount - tierInfo.completedCount)}건 (평점 ${tierInfo.nextTier.requiredAverageRating.toFixed(1)}+) · 골드 달성 시 5%`
                  : tierInfo
                    ? `완료 ${tierInfo.completedCount}건 · 평점 ${tierInfo.averageRating !== null ? tierInfo.averageRating.toFixed(1) : "-"} | 골드 달성으로 누적 10% 감면(수수료 5%) 적용 중`
                    : "기본 수수료 15% → 브론즈 13% → 실버 10% → 골드 5% 누적 감면이 적용됩니다."}
              </p>
            </div>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", fontFeatureSettings: '"tnum"' }}>
              골드(5%) 진행 {tierInfo?.completedCount ?? 0}/25건
            </span>
          </div>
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

      {/* 1. 자기기재 프로필 */}
      <Card padding="lg">
        <CardBody>
          <h2 style={{ margin: "0 0 14px 0", fontSize: "1.25rem", fontWeight: 600, color: "var(--ink)" }}>
            자기기재 프로필 (Self-Reported)
          </h2>
          {isLoading ? (
            <p style={{ color: "var(--text-muted)" }}>프로필 정보를 불러오는 중...</p>
          ) : (
            <form onSubmit={handleSaveProfile} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <FormField
                label="출신/소속 대학교"
                fieldId="tutor-school"
                value={school}
                onChange={(e) => setSchool(e.target.value)}
                placeholder="예: 부산대학교"
              />
              <FormField
                label="전공"
                fieldId="tutor-major"
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                placeholder="예: 컴퓨터공학과"
              />

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--ink)" }}>
                    자기기재 경력 / 활동
                  </label>
                  <Button type="button" size="sm" variant="secondary" onClick={handleAddCareer}>
                    + 경력 추가
                  </Button>
                </div>
                {careers.map((c, idx) => (
                  <div key={idx} style={{ display: "flex", gap: "8px", minWidth: 0 }}>
                    <input
                      type="text"
                      value={c.label}
                      onChange={(e) => handleCareerChange(idx, e.target.value)}
                      placeholder="예: 자료구조 전공튜터링 멘토 2학기"
                      className="cmt-form-field__input"
                      style={{ flex: 1, minWidth: 0 }}
                    />
                    {careers.length > 1 && (
                      <Button type="button" size="sm" variant="ghost" onClick={() => handleRemoveCareer(idx)}>
                        삭제
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              {successText && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--tone-positive-bg)",
                    color: "var(--tone-positive-text)",
                    fontSize: "0.85rem",
                  }}
                >
                  {successText}
                </div>
              )}

              <div>
                <Button type="submit" isLoading={isSavingProfile} disabled={isSavingProfile}>
                  자기기재 프로필 저장
                </Button>
              </div>
            </form>
          )}
        </CardBody>
      </Card>

      {/* 2. 공식 신원/재학 인증 서류 제출 */}
      <Card padding="lg">
        <CardBody>
          <h2 style={{ margin: "0 0 6px 0", fontSize: "1.25rem", fontWeight: 600, color: "var(--ink)" }}>
            공식 신원·학력 인증 서류 제출
          </h2>
          <p style={{ margin: "0 0 16px 0", fontSize: "0.84rem", color: "var(--text-muted)" }}>
            제출된 서류는 운영자 심사 후 공개 프로필에 인증 배지로 표시됩니다.
          </p>

          <form onSubmit={handleSubmitVerification} style={{ display: "flex", flexDirection: "column", gap: "14px", marginBottom: "20px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", alignItems: "end" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label htmlFor="ver-type" style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--ink)" }}>
                  인증 유형
                </label>
                <select
                  id="ver-type"
                  value={verType}
                  onChange={(e) => setVerType(e.target.value as VerificationType)}
                  className="cmt-form-field__input"
                >
                  <option value="school_enrollment">재학 / 졸업 증명</option>
                  <option value="major">전공 이수 확인</option>
                  <option value="career">경력 / 활동 증빙</option>
                  <option value="certification">자격증 / 어학 성적</option>
                </select>
              </div>
              <FormField
                label="증빙 서류 키 / 파일 경로"
                fieldId="ver-evidence-key"
                value={evidenceKey}
                onChange={(e) => setEvidenceKey(e.target.value)}
                placeholder="예: uploads/student-id-2026.pdf"
              />
            </div>

            {verSuccessText && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--tone-positive-bg)",
                  color: "var(--tone-positive-text)",
                  fontSize: "0.85rem",
                }}
              >
                {verSuccessText}
              </div>
            )}

            <div>
              <Button type="submit" isLoading={isSubmittingVer} disabled={isSubmittingVer}>
                인증 서류 제출하기
              </Button>
            </div>
          </form>

          <h3 style={{ margin: "0 0 10px 0", fontSize: "1rem", fontWeight: 600, color: "var(--ink)" }}>
            제출한 인증 신청 내역 ({verifications.length})
          </h3>
          {verifications.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)" }}>
              아직 제출한 인증 서류가 없습니다.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {verifications.map((v) => (
                <div
                  key={v.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    padding: "10px 14px",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-subtle)",
                    border: "1px solid var(--line)",
                    gap: "12px",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "0.88rem", color: "var(--ink)" }}>
                      {VERIFICATION_TYPE_LABELS[v.type] ?? v.type}
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "var(--ink-2)", overflowWrap: "anywhere" }}>
                      증빙: {v.evidenceKey}
                    </div>
                  </div>
                  <StatusBadge
                    label={v.status}
                    tone={v.status === "verified" ? "positive" : v.status === "rejected" ? "critical" : "warning"}
                    size="sm"
                  />
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function TutorProfilePage() {
  return (
    <RoleGuard allowedRoles={["tutor"]}>
      <TutorProfileContent />
    </RoleGuard>
  );
}
