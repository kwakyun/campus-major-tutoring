"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, FormField } from "@campus-major-tutoring/ui";
import { ApiError } from "../../lib/api-client";
import { getDashboardPathForRoles, register } from "../../lib/api/auth";
import { useOptionalAuth } from "../../components/auth-provider";

type SignupRole = "learner" | "tutor";
type AffiliationType = "enrolled" | "none";

export default function SignupPage() {
  const router = useRouter();
  const { setUser } = useOptionalAuth();

  const [role, setRole] = useState<SignupRole>("learner");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [affiliationType, setAffiliationType] = useState<AffiliationType>("enrolled");
  const [campusId, setCampusId] = useState("campus-dev-1");
  const [freelancerAccepted, setFreelancerAccepted] = useState(false);

  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorText(undefined);

    if (password.length < 8) {
      setErrorText("비밀번호는 8자 이상이어야 합니다.");
      return;
    }

    if (role === "tutor" && !freelancerAccepted) {
      setErrorText("튜터 회원가입을 진행하려면 독립 프리랜서 고지 사항에 동의해야 합니다.");
      return;
    }

    setIsSubmitting(true);
    try {
      const createdUser = await register({
        email: email.trim(),
        password,
        displayName: displayName.trim(),
        role,
        affiliationType,
        campusId: affiliationType === "enrolled" && campusId.trim() ? campusId.trim() : null,
        freelancerAgreementAccepted: role === "tutor" ? freelancerAccepted : undefined,
        freelancerNoticeAccepted: role === "tutor" ? freelancerAccepted : undefined,
      });

      setUser(createdUser);
      router.push(getDashboardPathForRoles(createdUser.roles));
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorText(`${error.code}: ${error.message}`);
      } else {
        setErrorText("회원가입 중 알 수 없는 오류가 발생했습니다.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: "580px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "24px" }}>
      <div>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "5px 14px",
            borderRadius: "var(--radius-full)",
            background: "var(--brand-soft)",
            color: "var(--ink)",
            fontSize: "0.8125rem",
            fontWeight: 600,
            marginBottom: "10px",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
            person_add
          </span>
          전공한시간 회원가입
        </div>
        <h1
          style={{
            fontSize: "clamp(1.75rem, 4vw, 2.25rem)",
            fontWeight: 700,
            color: "var(--ink)",
            letterSpacing: "-0.02em",
            margin: "0 0 8px 0",
          }}
        >
          계정 만들기
        </h1>
        <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", lineHeight: 1.6, margin: 0 }}>
          역할에 맞는 맞춤형 서비스 이용을 위해 학생(학습자) 또는 프리랜서 튜터를 선택해 가입하세요.
        </p>
      </div>

      {/* 역할 선택 탭 */}
      <div
        role="tablist"
        aria-label="회원가입 역할 선택"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "8px",
          padding: "6px",
          background: "var(--surface-subtle)",
          borderRadius: "var(--radius-full)",
          border: "1px solid var(--line)",
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={role === "learner"}
          onClick={() => {
            setRole("learner");
            setErrorText(undefined);
          }}
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-full)",
            border: "none",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: "0.9375rem",
            background: role === "learner" ? "var(--brand)" : "transparent",
            color: role === "learner" ? "#FFFFFF" : "var(--text-muted)",
            transition: "background-color 150ms ease-out, color 150ms ease-out",
          }}
        >
          학생 (학습자)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === "tutor"}
          onClick={() => {
            setRole("tutor");
            setErrorText(undefined);
          }}
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-full)",
            border: "none",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: "0.9375rem",
            background: role === "tutor" ? "var(--brand)" : "transparent",
            color: role === "tutor" ? "#FFFFFF" : "var(--text-muted)",
            transition: "background-color 150ms ease-out, color 150ms ease-out",
          }}
        >
          프리랜서 튜터
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="cmt-card"
        style={{
          padding: "28px",
          background: "var(--bg-surface)",
          display: "flex",
          flexDirection: "column",
          gap: "18px",
        }}
      >
        <FormField
          label="이메일"
          fieldId="signup-email"
          type="email"
          required
          value={email}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
          placeholder="student@campus.ac.kr"
        />

        <FormField
          label="비밀번호"
          fieldId="signup-password"
          type="password"
          required
          value={password}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
          placeholder="8자 이상 입력"
          helperText="최소 8자 이상의 비밀번호를 입력해주세요."
        />

        <FormField
          label="이름 (표시 이름)"
          fieldId="signup-display-name"
          type="text"
          required
          value={displayName}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDisplayName(e.target.value)}
          placeholder="예: 김전공"
        />

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label
            htmlFor="signup-affiliation"
            style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--charcoal-deep)" }}
          >
            소속 유형
          </label>
          <select
            id="signup-affiliation"
            value={affiliationType}
            onChange={(e) => setAffiliationType(e.target.value as AffiliationType)}
            className="cmt-form-field__select"
          >
            <option value="enrolled">대학 재학 / 휴학 중</option>
            <option value="none">졸업생 / 일반 학생</option>
          </select>
        </div>

        {affiliationType === "enrolled" && (
          <FormField
            label="캠퍼스 ID (선택)"
            fieldId="signup-campus-id"
            type="text"
            value={campusId}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCampusId(e.target.value)}
            placeholder="예: campus-dev-1"
          />
        )}

        {role === "tutor" && (
          <div
            style={{
              padding: "16px",
              borderRadius: "var(--radius-md)",
              background: "var(--bg-ivory)",
              border: "1px solid var(--border-strong)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}>
              독립 프리랜서 튜터 고지 및 필수 동의
            </div>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
              전공한시간의 튜터는 플랫폼의 근로자가 아닌 <strong>독립 프리랜서 교육자</strong>로 활동합니다.
              수업료 정산 시 플랫폼 중개 수수료(15%)가 공제되며, 세무 신고 및 사업자/프리랜서 소득 관리 책임은
              튜터 본인에게 있습니다.
            </p>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                cursor: "pointer",
                fontSize: "0.86rem",
                fontWeight: 700,
                color: "var(--charcoal-deep)",
              }}
            >
              <input
                type="checkbox"
                checked={freelancerAccepted}
                onChange={(e) => setFreelancerAccepted(e.target.checked)}
              />
              <span>위 독립 프리랜서 고지 사항을 확인했으며 이에 동의합니다. (필수)</span>
            </label>
          </div>
        )}

        {errorText && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: "var(--radius-md)",
              background: "var(--tone-critical-bg)",
              color: "var(--tone-critical-text)",
              fontSize: "0.85rem",
            }}
            role="alert"
          >
            {errorText}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", paddingTop: "4px" }}>
          <Button
            type="submit"
            disabled={isSubmitting || (role === "tutor" && !freelancerAccepted)}
            isLoading={isSubmitting}
          >
            <span>{role === "tutor" ? "튜터로 가입하기" : "학생으로 가입하기"}</span>
            <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>
              arrow_forward
            </span>
          </Button>
          <Link
            href="/login"
            style={{
              fontSize: "0.875rem",
              fontWeight: 600,
              color: "var(--accent)",
              textDecoration: "underline",
            }}
          >
            이미 계정이 있으신가요? 로그인
          </Link>
        </div>
      </form>
    </div>
  );
}
