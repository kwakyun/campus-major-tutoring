"use client";

export const FREELANCER_POLICY_VERSION = "2026-12" as const;

export const FREELANCER_NOTICE_COPY = {
  badgeLabel: "독립 프리랜서 튜터",
  bannerTitle: "독립 프리랜서 튜터 및 플랫폼 중개 고지",
  bannerSummary:
    "전공한시간의 모든 튜터는 플랫폼 소속 근로자·직원이 아닌 독립 프리랜서 교육자입니다. 플랫폼은 수업 매칭과 에스크로 결제 보호를 제공하는 통신판매중개자이며, 수업 내용·일정·수강료는 튜터와 학습자 간 상호 합의로 확정됩니다.",
  feeSummary: "학습자 수수료 0원 · 프리랜서 튜터 수수료 15% · 에스크로 안전 결제",
  agreementLabel:
    "본인은 플랫폼 소속 직원이 아닌 독립 프리랜서 교육자로 활동하며, 수업료 정산 시 플랫폼 이용 수수료 15% 공제 및 관련 세무·법적 책임이 독립 사업자 본인에게 있음을 확인하고 동의합니다.",
} as const;

export type FreelancerNoticeVariant = "badge" | "banner" | "agreement";

export interface FreelancerNoticeProps {
  variant?: FreelancerNoticeVariant;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  checkboxId?: string;
  disabled?: boolean;
  errorText?: string;
  className?: string;
}

/**
 * 플랫폼 전역에서 튜터의 독립 프리랜서 지위와 중개 역할을 단일 소스로 고지하는 공용 컴포넌트.
 */
export function FreelancerNotice({
  variant = "banner",
  checked = false,
  onCheckedChange,
  checkboxId = "freelancer-policy-agreement",
  disabled = false,
  errorText,
  className = "",
}: FreelancerNoticeProps) {
  if (variant === "badge") {
    return (
      <span className={`cmt-freelancer-badge ${className}`.trim()}>
        <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
          work_outline
        </span>
        {FREELANCER_NOTICE_COPY.badgeLabel}
      </span>
    );
  }

  if (variant === "agreement") {
    return (
      <div className={`cmt-freelancer-agreement ${className}`.trim()}>
        <div className="cmt-freelancer-banner__header">
          <span className="cmt-freelancer-banner__title">
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
              verified_user
            </span>
            독립 프리랜서 활동 약관 동의 (필수)
          </span>
          <span className="cmt-freelancer-banner__version">
            약관 버전 {FREELANCER_POLICY_VERSION}
          </span>
        </div>
        <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", lineHeight: 1.6 }}>
          {FREELANCER_NOTICE_COPY.bannerSummary}
        </p>
        <label htmlFor={checkboxId} className="cmt-freelancer-agreement__check">
          <input
            id={checkboxId}
            type="checkbox"
            className="cmt-freelancer-agreement__checkbox"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onCheckedChange?.(e.target.checked)}
          />
          <span>{FREELANCER_NOTICE_COPY.agreementLabel}</span>
        </label>
        {errorText ? (
          <p role="alert" className="cmt-form-field__error">
            {errorText}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <aside
      aria-label="독립 프리랜서 튜터 고지"
      className={`cmt-freelancer-banner ${className}`.trim()}
    >
      <div className="cmt-freelancer-banner__header">
        <span className="cmt-freelancer-banner__title">
          <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
            info
          </span>
          {FREELANCER_NOTICE_COPY.bannerTitle}
        </span>
        <span className="cmt-freelancer-banner__version">
          정책 v{FREELANCER_POLICY_VERSION}
        </span>
      </div>
      <p style={{ color: "var(--text-muted)" }}>{FREELANCER_NOTICE_COPY.bannerSummary}</p>
      <p style={{ fontWeight: 700, color: "var(--text-main)", fontSize: "0.875rem" }}>
        {FREELANCER_NOTICE_COPY.feeSummary}
      </p>
    </aside>
  );
}
