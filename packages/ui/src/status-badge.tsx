export type BadgeTone =
  | "neutral"
  | "positive"
  | "warning"
  | "danger"
  | "critical"
  | "info"
  | "brand"
  | "purple"
  | "chartreuse"
  | "lime";

export interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  size?: "sm" | "md";
  dot?: boolean;
  className?: string;
}

const STATUS_TONE_MAP: Record<string, { label: string; tone: BadgeTone }> = {
  // Verification statuses
  verified: { label: "공식 인증됨", tone: "positive" },
  pending: { label: "심사 진행중", tone: "warning" },
  self_reported: { label: "자기기재", tone: "neutral" },
  rejected: { label: "반려됨", tone: "danger" },

  // Course statuses
  draft: { label: "임시저장", tone: "neutral" },
  pending_review: { label: "심사 대기중", tone: "warning" },
  published: { label: "공개 모집중", tone: "positive" },
  unpublished: { label: "비공개", tone: "neutral" },

  // Learning request & Waitlist statuses
  open: { label: "매칭 대기중", tone: "info" },
  matched: { label: "매칭 완료", tone: "positive" },
  waitlisted: { label: "대기 등록됨", tone: "info" },
  expired: { label: "만료됨", tone: "neutral" },
  withdrawn: { label: "철회됨", tone: "neutral" },
  notified: { label: "후보 알림발송", tone: "warning" },

  // Booking, Payment & Escrow statuses
  pending_payment: { label: "결제 대기중", tone: "warning" },
  confirmed: { label: "수업 확정", tone: "positive" },
  completed: { label: "수업 완료", tone: "info" },
  disputed: { label: "분쟁 검토 중", tone: "warning" },
  canceled: { label: "취소됨", tone: "danger" },

  // Role & Moderation statuses
  freelancer: { label: "독립 프리랜서", tone: "brand" },
  hidden: { label: "숨김 처리", tone: "neutral" },
  visible: { label: "노출중", tone: "positive" },
};

const TONE_SYMBOL_MAP: Record<BadgeTone, string> = {
  positive: "✓",
  lime: "✓",
  brand: "●",
  chartreuse: "●",
  warning: "!",
  danger: "×",
  critical: "×",
  info: "i",
  purple: "·",
  neutral: "·",
};

export function StatusBadge({ label, tone, size = "md", dot = false, className = "" }: StatusBadgeProps) {
  const mapped = STATUS_TONE_MAP[label];
  const displayLabel = mapped ? mapped.label : label;
  const displayTone = tone ?? (mapped ? mapped.tone : "neutral");
  const resolvedClassTone =
    displayTone === "chartreuse"
      ? "brand"
      : displayTone === "lime"
        ? "positive"
        : displayTone;
  const symbol = TONE_SYMBOL_MAP[displayTone];

  return (
    <span
      className={`cmt-status-badge cmt-status-badge--${resolvedClassTone} cmt-status-badge--${size} ${className}`.trim()}
    >
      {dot ? (
        <span className="cmt-status-badge__dot" aria-hidden="true" />
      ) : (
        <span className="cmt-status-badge__icon" aria-hidden="true">
          {symbol}
        </span>
      )}
      {displayLabel}
    </span>
  );
}
