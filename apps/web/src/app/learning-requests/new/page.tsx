"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  createLearningRequest,
  listLifeZones,
  fetchWhoAmI,
  type LifeZoneRecord,
  ApiError,
} from "../../../lib/api-client";
import { Button, Card, FormField } from "@campus-major-tutoring/ui";
import { RoleGuard } from "../../../components/role-guard";

const BUDGET_PRESETS: readonly { label: string; amount: number }[] = [
  { label: "3만 원", amount: 30000 },
  { label: "5만 원", amount: 50000 },
  { label: "10만 원", amount: 100000 },
];

function NewLearningRequestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPurpose =
    searchParams?.get("purpose") === "general_intro" ? "general_intro" : "enrolled_prep";

  const [purpose, setPurpose] = useState<"enrolled_prep" | "general_intro">(initialPurpose);
  const [goal, setGoal] = useState("");
  const [level, setLevel] = useState("수준 확인 필요");
  const [deadline, setDeadline] = useState("");
  const [totalBudgetAmountInput, setTotalBudgetAmountInput] = useState("50000");
  const [isCustomBudget, setIsCustomBudget] = useState(false);
  const [lifeZoneId, setLifeZoneId] = useState("");
  const [lifeZones, setLifeZones] = useState<LifeZoneRecord[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const trimmedBudget = totalBudgetAmountInput.trim();
  const parsedBudget = trimmedBudget === "" ? null : Number(trimmedBudget);
  const hasValidBudget =
    parsedBudget !== null && Number.isInteger(parsedBudget) && parsedBudget >= 1;
  const isLowBudgetWarning = hasValidBudget && parsedBudget < 10000;

  const selectedLifeZoneName =
    lifeZones.find((z) => z.id === lifeZoneId)?.name ?? "부산대학교 정문~부산대역 생활권";
  const purposeLabel =
    purpose === "enrolled_prep" ? "전공 과제 · 시험 대비" : "타전공 · 직무 기초 입문";

  useEffect(() => {
    async function init() {
      try {
        const user = await fetchWhoAmI();
        if (!user || !user.roles.includes("learner")) {
          // learner 역할 안내
        }
        const zones = await listLifeZones();
        setLifeZones(zones);
        if (zones.length > 0) setLifeZoneId(zones[0].id);
      } catch {
        // fallback
      }
    }
    void init();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!goal.trim()) {
      setErrorText("학습 목표를 입력해주세요.");
      return;
    }
    if (!lifeZoneId) {
      setErrorText("희망 생활권을 선택해주세요.");
      return;
    }

    let validatedTotalBudget: number | undefined;
    if (trimmedBudget !== "") {
      const numeric = Number(trimmedBudget);
      if (!Number.isInteger(numeric) || numeric < 1) {
        setErrorText("총 지불 희망 금액은 1원 이상의 정수로 입력해주세요.");
        return;
      }
      validatedTotalBudget = numeric;
    }

    setIsLoading(true);
    setErrorText(null);

    try {
      await createLearningRequest({
        goal: goal.trim(),
        level: level.trim() || undefined,
        deadline: deadline ? new Date(deadline).toISOString() : undefined,
        totalBudgetAmount: validatedTotalBudget,
        lifeZoneId,
        purposeType: purpose === "enrolled_prep" ? "enrolled_prep" : undefined,
      });

      alert("학습 요청서가 성공적으로 등록되었습니다. 내 요청 목록으로 이동합니다.");
      router.push("/learning-requests");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setErrorText("학습자(learner) 역할 세션이 필요합니다. 상단에서 세션을 'learner'로 변경해주세요.");
        } else {
          setErrorText(`${err.code}: ${err.message}`);
        }
      } else {
        setErrorText(err instanceof Error ? err.message : "학습 요청 등록에 실패했습니다.");
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div
      style={{
        maxWidth: "1040px",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        wordBreak: "keep-all",
      }}
    >
      <div className="cmt-section-header">
        <Link
          href="/learning-requests"
          style={{
            fontSize: "0.875rem",
            color: "var(--accent, #566500)",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          ← 내 학습 요청 목록
        </Link>
        <h1
          className="cmt-section-title"
          style={{
            marginTop: "8px",
            fontWeight: 700,
            color: "var(--ink, #121316)",
          }}
        >
          맞춤 학습 요청서 등록
        </h1>
        <p className="cmt-section-subtitle" style={{ color: "var(--ink-2, #2A2D32)" }}>
          원하는 과목과 목표를 적어주시면 적합한 전공 튜터를 찾거나 대기 신청을 진행할 수 있습니다.
        </p>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "24px",
          alignItems: "flex-start",
        }}
      >
        <div style={{ flex: "1 1 540px", minWidth: 0, maxWidth: "100%" }}>
          <Card padding="lg">
            <form onSubmit={handleSubmit}>
              {/* 1. 학습 목적 구분 (SRC-01) */}
              <div style={{ marginBottom: "20px" }}>
                <label
                  style={{
                    fontSize: "0.875rem",
                    fontWeight: 600,
                    color: "var(--ink, #121316)",
                    display: "block",
                    marginBottom: "8px",
                  }}
                >
                  학습 목적 구분 (대학 재학 증빙 불필요, SRC-01)
                </label>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "10px",
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={purpose === "enrolled_prep"}
                    onClick={() => setPurpose("enrolled_prep")}
                    style={{
                      padding: "14px 16px",
                      borderRadius: "16px",
                      border:
                        purpose === "enrolled_prep"
                          ? "2px solid var(--brand, #121316)"
                          : "1px solid var(--line, #E8E6DF)",
                      background:
                        purpose === "enrolled_prep"
                          ? "var(--surface-subtle, #F5F3EC)"
                          : "var(--surface, #FFFFFF)",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: "0.9375rem",
                        color: "var(--ink, #121316)",
                      }}
                    >
                      전공 과제 · 시험 대비
                    </div>
                    <div
                      style={{
                        fontSize: "0.8125rem",
                        color: "var(--ink-3, #525965)",
                        marginTop: "4px",
                      }}
                    >
                      학기 과제, 실습, 전공 심화 개념 정리
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={purpose === "general_intro"}
                    onClick={() => setPurpose("general_intro")}
                    style={{
                      padding: "14px 16px",
                      borderRadius: "16px",
                      border:
                        purpose === "general_intro"
                          ? "2px solid var(--brand, #121316)"
                          : "1px solid var(--line, #E8E6DF)",
                      background:
                        purpose === "general_intro"
                          ? "var(--surface-subtle, #F5F3EC)"
                          : "var(--surface, #FFFFFF)",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: "0.9375rem",
                        color: "var(--ink, #121316)",
                      }}
                    >
                      타전공 · 직무 기초 입문
                    </div>
                    <div
                      style={{
                        fontSize: "0.8125rem",
                        color: "var(--ink-3, #525965)",
                        marginTop: "4px",
                      }}
                    >
                      타전공 기초 개념, 프로젝트·직무 실무 입문
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. 학습 목표 & 단원 */}
              <FormField
                label="해결하고 싶은 전공 내용 및 구체적 목표"
                fieldId="lr-goal"
                as="textarea"
                required
                value={goal}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setGoal(e.target.value)}
                placeholder="예: 자료구조 트리/그래프 구현 과제 코드 리뷰와 시간복잡도 질문, 60분 집중 실습"
                helperText="단원명, 사용 언어, 막히는 지점을 구체적으로 적어주실수록 적합한 전공 튜터가 매칭됩니다."
              />

              {/* 3. 수준 (자기신고, 부적격 처리 없음) */}
              <FormField
                label="현재 본인의 이해 수준"
                fieldId="lr-level"
                value={level}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLevel(e.target.value)}
                placeholder="예: 비전공자 입문, 완전 기초, C언어 기본 문법만 앎, 수준 확인 필요"
                helperText="'수준 확인 필요'를 적으셔도 부적격 처리되지 않으며 전공 튜터가 사전 질의로 조율합니다."
              />

              {/* 4. 생활권 */}
              <FormField
                label="희망 생활권 / 지역"
                fieldId="lr-lifezone"
                as="select"
                required
                value={lifeZoneId}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setLifeZoneId(e.target.value)}
              >
                {lifeZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </FormField>

              {/* 5. 총 지불 희망 금액 (단일 필드, 프리셋 3만·5만·10만·직접 입력) */}
              <div style={{ marginBottom: "16px" }}>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
                  {BUDGET_PRESETS.map((preset) => {
                    const isSelected = !isCustomBudget && trimmedBudget === String(preset.amount);
                    return (
                      <button
                        key={preset.amount}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setIsCustomBudget(false);
                          setTotalBudgetAmountInput(String(preset.amount));
                        }}
                        style={{
                          minHeight: "40px",
                          padding: "8px 16px",
                          borderRadius: "9999px",
                          border: isSelected
                            ? "1px solid var(--lime-border, #BBD155)"
                            : "1px solid var(--line, #E8E6DF)",
                          background: isSelected
                            ? "var(--brand-soft, #D8EE6F)"
                            : "var(--surface, #FFFFFF)",
                          color: "var(--ink, #121316)",
                          fontSize: "0.875rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={isCustomBudget}
                    onClick={() => {
                      setIsCustomBudget(true);
                      setTotalBudgetAmountInput("");
                      if (typeof document !== "undefined") {
                        document.getElementById("lr-total-budget")?.focus();
                      }
                    }}
                    style={{
                      minHeight: "40px",
                      padding: "8px 16px",
                      borderRadius: "9999px",
                      border: isCustomBudget
                        ? "1px solid var(--lime-border, #BBD155)"
                        : "1px solid var(--line, #E8E6DF)",
                      background: isCustomBudget
                        ? "var(--brand-soft, #D8EE6F)"
                        : "var(--surface, #FFFFFF)",
                      color: "var(--ink, #121316)",
                      fontSize: "0.875rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    직접 입력
                  </button>
                </div>

                <FormField
                  label="총 지불 희망 금액 (KRW)"
                  fieldId="lr-total-budget"
                  type="number"
                  min={1}
                  step={1000}
                  value={totalBudgetAmountInput}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const next = e.target.value;
                    setTotalBudgetAmountInput(next);
                    const matchesPreset = BUDGET_PRESETS.some(
                      (p) => String(p.amount) === next.trim(),
                    );
                    setIsCustomBudget(!matchesPreset);
                  }}
                  placeholder="예: 50000 (미입력 가능)"
                  helperText="수업 전체에 지불할 수 있는 총 금액이에요. 1만 원 미만이면 안내 문구가 표시되며, 제출은 막지 않아요."
                />

                {isLowBudgetWarning && (
                  <div
                    className="cmt-notice cmt-notice--warning"
                    role="status"
                    style={{ marginTop: "8px" }}
                  >
                    1만 원 미만의 총액은 조건에 맞는 전공 튜터 매칭이 어려울 수 있어요. 지금도 제출할 수 있어요.
                  </div>
                )}
              </div>

              {/* 6. 희망 기한 */}
              <FormField
                label="학습 희망 기한 (선택)"
                fieldId="lr-deadline"
                type="date"
                value={deadline}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDeadline(e.target.value)}
                helperText="과제 제출일이나 시험일이 있다면 지정해주세요."
              />

              {errorText && (
                <div
                  className="cmt-notice cmt-notice--critical"
                  role="alert"
                  style={{ marginBottom: "16px" }}
                >
                  {errorText}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  gap: "10px",
                  justifyContent: "flex-end",
                  flexWrap: "wrap",
                  marginTop: "24px",
                }}
              >
                <Link href="/learning-requests">
                  <Button variant="secondary" type="button">
                    취소
                  </Button>
                </Link>
                <Button type="submit" variant="primary" isLoading={isLoading}>
                  학습 요청서 등록 완료
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* 요약 카드 (학습자 수수료 0원 · 총 지불 희망 금액) */}
        <aside
          aria-label="학습 요청 요약"
          style={{
            flex: "1 1 280px",
            minWidth: 0,
            maxWidth: "100%",
            padding: "24px",
            borderRadius: "24px",
            background: "var(--surface, #FFFFFF)",
            border: "1px solid var(--line, #E8E6DF)",
            boxShadow: "0 4px 12px rgba(18, 19, 22, 0.04)",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <h2
              style={{
                fontSize: "1.125rem",
                fontWeight: 700,
                color: "var(--ink, #121316)",
                margin: 0,
              }}
            >
              요청 요약
            </h2>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: "9999px",
                background: "var(--brand-soft, #D8EE6F)",
                color: "var(--ink, #121316)",
                border: "1px solid var(--lime-border, #BBD155)",
                fontSize: "0.75rem",
                fontWeight: 600,
              }}
            >
              학습자 수수료 0원
            </span>
          </div>

          <dl
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              margin: 0,
              fontSize: "0.875rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <dt style={{ color: "var(--ink-3, #525965)" }}>학습 목적</dt>
              <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink, #121316)", textAlign: "right" }}>
                {purposeLabel}
              </dd>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <dt style={{ color: "var(--ink-3, #525965)" }}>희망 생활권</dt>
              <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink, #121316)", textAlign: "right" }}>
                {selectedLifeZoneName}
              </dd>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <dt style={{ color: "var(--ink-3, #525965)" }}>현재 수준</dt>
              <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink, #121316)", textAlign: "right" }}>
                {level.trim() || "수준 확인 필요"}
              </dd>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <dt style={{ color: "var(--ink-3, #525965)" }}>희망 기한</dt>
              <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink, #121316)", textAlign: "right" }}>
                {deadline || "추후 협의"}
              </dd>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <dt style={{ color: "var(--ink-3, #525965)" }}>학습자 수수료</dt>
              <dd
                style={{
                  margin: 0,
                  fontWeight: 600,
                  color: "var(--accent, #566500)",
                  fontVariantNumeric: "tabular-nums",
                  fontFeatureSettings: '"tnum"',
                }}
              >
                0원
              </dd>
            </div>
          </dl>

          <div
            style={{
              paddingTop: "14px",
              borderTop: "1px solid var(--line, #E8E6DF)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: "12px",
            }}
          >
            <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink-2, #2A2D32)" }}>
              총 지불 희망 금액
            </span>
            <span
              style={{
                fontSize: "1.25rem",
                fontWeight: 700,
                color: "var(--ink, #121316)",
                fontVariantNumeric: "tabular-nums",
                fontFeatureSettings: '"tnum"',
              }}
            >
              {hasValidBudget ? `총 ${parsedBudget.toLocaleString("ko-KR")}원` : "미입력 (협의)"}
            </span>
          </div>

          <p
            style={{
              margin: 0,
              padding: "12px 14px",
              borderRadius: "16px",
              background: "var(--surface-subtle, #F5F3EC)",
              fontSize: "0.8125rem",
              lineHeight: 1.6,
              color: "var(--ink-3, #525965)",
            }}
          >
            요청서 등록만으로는 결제가 발생하지 않아요. 전공 튜터와 수업 조건을 합의한 뒤 에스크로로 안전하게 결제합니다.
          </p>
        </aside>
      </div>
    </div>
  );
}

export default function NewLearningRequestPage() {
  return (
    <RoleGuard allowedRoles={["learner"]}>
      <Suspense
        fallback={
          <div style={{ padding: "40px", textAlign: "center", color: "var(--ink-2, #2A2D32)" }}>
            요청 양식을 준비 중입니다...
          </div>
        }
      >
        <NewLearningRequestForm />
      </Suspense>
    </RoleGuard>
  );
}
