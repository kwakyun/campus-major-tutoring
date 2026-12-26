"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  createCourse,
  generateCurriculumDraft,
  listSubjects,
  listLifeZones,
  SUBJECT_CATEGORIES,
  type SubjectRecord,
  type LifeZoneRecord,
  type UnitBreakdownItem,
  type CurriculumSource,
  type ClassFormat,
  ApiError,
} from "../../../../lib/api-client";
import {
  cancelTutorSubscription,
  getMySubscription,
  subscribeTutorPro,
  type SubscriptionPaymentMethod,
  type TutorSubscriptionRecord,
} from "../../../../lib/api/subscription";
import {
  createCourseTextbookPdf,
  getCourseTextbookPdfDownloadUrl,
  getMyAiUsage,
  type AiUsageSummary,
  type TextbookExport,
} from "../../../../lib/api/ai-studio";
import { Button, Card, FormField, StatusBadge } from "@campus-major-tutoring/ui";
import { RoleGuard } from "../../../../components/role-guard";
import { TutorSubnav } from "../../_components/tutor-subnav";

const BOLD_CATEGORIES = SUBJECT_CATEGORIES.filter((c) => c.id !== "all");

function NewCourseContent() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [lifeZones, setLifeZones] = useState<LifeZoneRecord[]>([]);

  // 7대 대분류(볼드 분야) + 세부 강의 분야 직접 입력
  const [selectedCategory, setSelectedCategory] = useState<string>(BOLD_CATEGORIES[0]?.id ?? "it");
  const [customTopic, setCustomTopic] = useState("");
  const [lifeZoneId, setLifeZoneId] = useState("");

  // 수업 형태 및 정원 (1:1 개인 vs 1:N 그룹)
  const [classFormat, setClassFormat] = useState<ClassFormat>("one_on_one");
  const [groupCapacity, setGroupCapacity] = useState("4");

  const [learningGoal, setLearningGoal] = useState("");
  const [askingPrice, setAskingPrice] = useState("25000");
  const [totalMinutes, setTotalMinutes] = useState("60");
  const [prerequisiteLevel, setPrerequisiteLevel] = useState("introductory");
  const [targetAudience, setTargetAudience] = useState("");
  const [sampleDescription, setSampleDescription] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");

  const [units, setUnits] = useState<UnitBreakdownItem[]>([
    { title: "1단원: 핵심 개념 이해 및 질의응답", description: "주요 이론 및 배경 지식 점검" },
    { title: "2단원: 실습 과제 및 피드백 리뷰", description: "작성한 과제·프로젝트 점검 및 개선 피드백" },
  ]);

  // Pro 월구독 & 단원 내 AI 커리큘럼 구성
  const [subscription, setSubscription] = useState<TutorSubscriptionRecord | null>(null);
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<SubscriptionPaymentMethod>("card");
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [subscriptionMessage, setSubscriptionMessage] = useState<string | null>(null);

  const [sourceMaterial, setSourceMaterial] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [aiSessionCount, setAiSessionCount] = useState("4");
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [curriculumSource, setCurriculumSource] = useState<CurriculumSource>("manual");
  const [generatorVersion, setGeneratorVersion] = useState<string | null>(null);
  const [aiUsage, setAiUsage] = useState<AiUsageSummary | null>(null);
  const [createdCourseId, setCreatedCourseId] = useState<string | null>(null);
  const [textbookExport, setTextbookExport] = useState<TextbookExport | null>(null);
  const [isGeneratingTextbook, setIsGeneratingTextbook] = useState(false);
  const [textbookError, setTextbookError] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const [subs, zones, subStatus, usageStatus] = await Promise.all([
          listSubjects().catch(() => [] as SubjectRecord[]),
          listLifeZones().catch(() => [] as LifeZoneRecord[]),
          getMySubscription().catch(() => null),
          getMyAiUsage().catch(() => null),
        ]);
        setSubjects(subs);
        setLifeZones(zones);
        if (zones.length > 0) setLifeZoneId(zones[0].id);
        setSubscription(subStatus);
        setAiUsage(usageStatus);
      } finally {
        setIsLoadingSubscription(false);
      }
    }
    void init();
  }, []);

  const isProActive =
    subscription?.planCode === "pro_monthly" && subscription?.status === "active";

  const selectedCategoryMeta = BOLD_CATEGORIES.find((c) => c.id === selectedCategory);
  const mappedSubjectId =
    subjects.find((s) => s.category === selectedCategory)?.id ?? subjects[0]?.id ?? "";

  function handleAddUnit() {
    setUnits([...units, { title: `${units.length + 1}단원: `, description: "" }]);
  }

  function handleUnitChange(index: number, field: "title" | "description", val: string) {
    const next = [...units];
    next[index] = { ...next[index], [field]: val };
    setUnits(next);
  }

  function handleRemoveUnit(index: number) {
    setUnits(units.filter((_, i) => i !== index));
  }

  function handleSourceFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".txt") && !lower.endsWith(".md")) {
      setDraftError("참고 자료 파일은 .txt 또는 .md 형식만 지원합니다.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setSourceMaterial(content);
      setUploadedFileName(file.name);
      setDraftError(null);
    };
    reader.onerror = () => {
      setDraftError("선택한 파일을 읽는 중 오류가 발생했습니다.");
    };
    reader.readAsText(file, "UTF-8");
  }

  async function handleSubscribePro() {
    setIsSubscribing(true);
    setDraftError(null);
    setSubscriptionMessage(null);
    try {
      const updated = await subscribeTutorPro(paymentMethod);
      setSubscription(updated);
      const usage = await getMyAiUsage().catch(() => null);
      if (usage) setAiUsage(usage);
      setSubscriptionMessage(
        `모의 결제(테스트 환경)로 Pro 월구독(월 9,900원)이 활성화되었습니다. (영수증: ${updated.receiptNo ?? "발급 완료"})`,
      );
    } catch (err) {
      setDraftError(
        err instanceof Error ? err.message : "모의 결제(테스트 환경) Pro 월구독 활성화에 실패했습니다.",
      );
    } finally {
      setIsSubscribing(false);
    }
  }

  async function handleCancelSubscription() {
    setIsSubscribing(true);
    setDraftError(null);
    setSubscriptionMessage(null);
    try {
      const updated = await cancelTutorSubscription();
      setSubscription(updated);
      setSubscriptionMessage(
        "모의 결제(테스트 환경) Pro 월구독이 해지되었습니다. 기본 Free 플랜으로 전환되었습니다.",
      );
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "구독 해지에 실패했습니다.");
    } finally {
      setIsSubscribing(false);
    }
  }

  async function handleGenerateDraft() {
    const topicValue = customTopic.trim() || selectedCategoryMeta?.label || "";
    if (!customTopic.trim() && !sourceMaterial.trim()) {
      setDraftError(
        "세부 강의 분야를 직접 입력하거나 참고 자료·목차를 입력한 뒤 AI 구성을 실행해주세요.",
      );
      return;
    }

    setIsGeneratingDraft(true);
    setDraftError(null);

    try {
      const draft = await generateCurriculumDraft({
        topic: topicValue,
        category: selectedCategory,
        subjectId: mappedSubjectId || undefined,
        sourceMaterial: sourceMaterial.trim() || undefined,
        level: prerequisiteLevel,
        sessionCount: Number(aiSessionCount) || 4,
      });

      setLearningGoal(draft.learningGoal);
      setUnits(draft.unitBreakdown);
      setExpectedOutcome(draft.expectedOutcome);
      setTotalMinutes(String(draft.totalMinutes));
      setCurriculumSource(draft.curriculumSource);
      setGeneratorVersion(draft.generatorVersion);
      if (draft.quota) {
        setAiUsage((prev) =>
          prev
            ? {
                ...prev,
                periodEnd: draft.quota!.periodEnd,
                curriculumDraft: {
                  ...prev.curriculumDraft,
                  used: draft.quota!.curriculumDraftUsed,
                  monthlyLimit: draft.quota!.curriculumDraftLimit,
                },
              }
            : prev,
        );
      }
      const latestUsage = await getMyAiUsage().catch(() => null);
      if (latestUsage) setAiUsage(latestUsage);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setDraftError(err.message || "AI 커리큘럼 구성은 Pro 월구독(월 9,900원) 튜터 전용 기능입니다.");
        const refreshed = await getMySubscription().catch(() => null);
        if (refreshed) setSubscription(refreshed);
      } else if (err instanceof ApiError && err.status === 429) {
        setDraftError(err.message || "이번 달 또는 매 시간 AI 초안 생성 한도에 도달했습니다.");
        const latestUsage = await getMyAiUsage().catch(() => null);
        if (latestUsage) setAiUsage(latestUsage);
      } else {
        setDraftError(err instanceof Error ? err.message : "커리큘럼 초안 생성에 실패했습니다.");
      }
    } finally {
      setIsGeneratingDraft(false);
    }
  }

  async function handleGenerateTextbook() {
    if (!createdCourseId) {
      setTextbookError("먼저 아래 '수업 개설 완료'로 수업을 등록한 뒤 교재 PDF를 생성할 수 있습니다.");
      return;
    }
    setIsGeneratingTextbook(true);
    setTextbookError(null);
    try {
      const validUnits = units.filter((u) => u.title.trim().length > 0).length;
      const unitCount = Math.min(Math.max(validUnits, 2), 8);
      const exported = await createCourseTextbookPdf(createdCourseId, {
        unitCount,
        level: prerequisiteLevel,
      });
      setTextbookExport(exported);
      const latestUsage = await getMyAiUsage().catch(() => null);
      if (latestUsage) setAiUsage(latestUsage);
    } catch (err) {
      setTextbookError(err instanceof Error ? err.message : "교재 PDF 생성 요청에 실패했습니다.");
    } finally {
      setIsGeneratingTextbook(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCategory) {
      setErrorText("대분류 분야를 선택해주세요.");
      return;
    }
    if (!customTopic.trim()) {
      setErrorText("세부 강의 분야를 직접 입력해주세요.");
      return;
    }
    if (!lifeZoneId) {
      setErrorText("수업 생활권을 선택해주세요.");
      return;
    }
    if (!learningGoal.trim()) {
      setErrorText("수업 핵심 목표를 입력해주세요.");
      return;
    }

    const parsedCapacity = classFormat === "one_on_one" ? 1 : Number(groupCapacity);
    if (
      classFormat === "group" &&
      (!Number.isInteger(parsedCapacity) || parsedCapacity < 2 || parsedCapacity > 20)
    ) {
      setErrorText("1:N 그룹 수업 정원은 2명 이상 20명 이하의 정수여야 합니다.");
      return;
    }

    const priceNum = Number(askingPrice);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      setErrorText("총 수업료는 0 이상의 금액이어야 합니다.");
      return;
    }

    setIsLoading(true);
    setErrorText(null);

    try {
      const idempotencyKey = `course-create-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const created = await createCourse(
        {
          category: selectedCategory,
          customTopic: customTopic.trim(),
          subjectId: mappedSubjectId || undefined,
          classFormat,
          capacity: parsedCapacity,
          lifeZoneId,
          learningGoal: learningGoal.trim(),
          askingPrice: priceNum,
          totalMinutes: Number(totalMinutes) || 60,
          prerequisiteLevel,
          targetAudience: targetAudience.trim() || null,
          sampleDescription: sampleDescription.trim() || null,
          expectedOutcome: expectedOutcome.trim() || null,
          unitBreakdown: units.filter((u) => u.title.trim().length > 0),
          curriculumSource,
        },
        idempotencyKey,
      );

      setCreatedCourseId(created.id);
      alert("수업이 등록되었습니다 (기본 상태: draft). 내 수업 관리 페이지로 이동합니다.");
      router.push("/tutor/courses");
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setErrorText("튜터(tutor) 권한 세션이 필요합니다. 상단에서 세션을 tutor로 설정해주세요.");
      } else {
        setErrorText(err instanceof Error ? err.message : "수업 생성에 실패했습니다.");
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div style={{ maxWidth: "760px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "24px" }}>
      <TutorSubnav />
      <div className="cmt-section-header" style={{ display: "block", marginBottom: 0 }}>
        <Link href="/tutor/courses" style={{ fontSize: "0.875rem", color: "var(--accent)", fontWeight: 600 }}>
          ← 내 개설 수업 목록
        </Link>
        <h1 className="cmt-section-title" style={{ marginTop: "8px" }}>
          신규 전공 튜터링 수업 개설
        </h1>
        <p className="cmt-section-subtitle">
          7대 대분류를 고르고 세부 강의 분야를 직접 입력해 1:1 개인 또는 1:N 그룹 수업을 개설하세요.
        </p>
      </div>

      <Card padding="lg">
        <form onSubmit={handleSubmit}>
          {/* 1. 7대 대분류(볼드 분야) 선택 */}
          <div style={{ marginBottom: "18px" }}>
            <label
              style={{
                display: "block",
                fontSize: "0.88rem",
                fontWeight: 600,
                marginBottom: "8px",
                color: "var(--ink)",
              }}
            >
              1. 단과 · 직군 대분류 선택 <span style={{ color: "var(--danger)" }}>*</span>
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                gap: "8px",
              }}
            >
              {BOLD_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedCategory(cat.id)}
                    style={{
                      textAlign: "left",
                      minHeight: "44px",
                      padding: "10px 16px",
                      borderRadius: "var(--radius-full)",
                      border: isSelected
                        ? "1.5px solid var(--brand)"
                        : "1px solid var(--line-strong)",
                      background: isSelected ? "var(--brand)" : "var(--surface)",
                      color: isSelected ? "#FFFFFF" : "var(--ink)",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      cursor: "pointer",
                      transition: "background-color 160ms ease-out, border-color 160ms ease-out, color 160ms ease-out",
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 세부 강의 분야 직접 입력 & 생활권 */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
            <FormField
              label="세부 강의 분야 직접 입력"
              fieldId="course-custom-topic"
              required
              value={customTopic}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustomTopic(e.target.value)}
              placeholder="예: Next.js App Router 실전, 기계학습 수학 기초"
              helperText="선택한 대분류 안에서 튜터가 가르칠 구체적인 주제를 자유롭게 적어주세요."
            />

            <FormField
              label="수업 생활권"
              fieldId="course-lifezone"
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
          </div>

          {/* 3. 수업 형태 및 정원 (1:1 개인 vs 1:N 그룹) */}
          <div
            style={{
              marginTop: "12px",
              marginBottom: "18px",
              padding: "16px",
              borderRadius: "var(--radius-md)",
              background: "var(--surface-subtle)",
              border: "1px solid var(--line)",
            }}
          >
            <label
              style={{
                display: "block",
                fontSize: "0.88rem",
                fontWeight: 600,
                color: "var(--ink)",
                marginBottom: "10px",
              }}
            >
              수업 형태 및 정원
            </label>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                aria-pressed={classFormat === "one_on_one"}
                onClick={() => setClassFormat("one_on_one")}
                style={{
                  minHeight: "44px",
                  padding: "8px 18px",
                  borderRadius: "var(--radius-full)",
                  border:
                    classFormat === "one_on_one"
                      ? "1.5px solid var(--brand)"
                      : "1px solid var(--line-strong)",
                  background: classFormat === "one_on_one" ? "var(--brand)" : "var(--surface)",
                  color: classFormat === "one_on_one" ? "#FFFFFF" : "var(--ink)",
                  fontWeight: 600,
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                1:1 개인 과외 (정원 1명)
              </button>

              <button
                type="button"
                aria-pressed={classFormat === "group"}
                onClick={() => setClassFormat("group")}
                style={{
                  minHeight: "44px",
                  padding: "8px 18px",
                  borderRadius: "var(--radius-full)",
                  border:
                    classFormat === "group"
                      ? "1.5px solid var(--brand)"
                      : "1px solid var(--line-strong)",
                  background: classFormat === "group" ? "var(--brand)" : "var(--surface)",
                  color: classFormat === "group" ? "#FFFFFF" : "var(--ink)",
                  fontWeight: 600,
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                1:N 그룹 수업 (2~20명)
              </button>

              {classFormat === "group" && (
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <label htmlFor="course-group-capacity" style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--ink)" }}>
                    모집 정원
                  </label>
                  <input
                    id="course-group-capacity"
                    type="number"
                    min={2}
                    max={20}
                    value={groupCapacity}
                    onChange={(e) => setGroupCapacity(e.target.value)}
                    className="cmt-form-field__input"
                    style={{ width: "84px" }}
                  />
                  <span style={{ fontSize: "0.82rem", color: "var(--ink-2)" }}>명 (2~20명)</span>
                </div>
              )}
            </div>
          </div>

          {/* 학습 목표 */}
          <FormField
            label="수업 핵심 목표 (Learning Goal)"
            fieldId="course-goal"
            required
            value={learningGoal}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLearningGoal(e.target.value)}
            placeholder="예: 60분 완성 Next.js App Router 실전 / 피그마 UI 디자인 시스템 마스터"
            helperText="직접 입력하거나, 아래 단원별 커리큘럼 섹션의 'AI로 구성해보기'로 자동 생성할 수 있습니다."
          />

          {/* 가격 & 시간 */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginTop: "12px" }}>
            <FormField
              label="총 수업료(총액)"
              fieldId="course-price"
              type="number"
              required
              value={askingPrice}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAskingPrice(e.target.value)}
              helperText="수업 1회 전체 금액입니다. 튜터 기본 수수료 15%가 적용됩니다."
            />

            <FormField
              label="1회 진행 시간 (분)"
              fieldId="course-duration"
              type="number"
              value={totalMinutes}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTotalMinutes(e.target.value)}
            />
          </div>

          {/* 대상 & 수준 */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginTop: "12px" }}>
            <FormField
              label="권장 선수 수준"
              fieldId="course-level"
              as="select"
              value={prerequisiteLevel}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPrerequisiteLevel(e.target.value)}
            >
              <option value="introductory">비전공자 입문</option>
              <option value="intermediate">전공 기초/중급</option>
              <option value="advanced">전공 심화</option>
              <option value="exam_prep">전공 시험·과제 대비</option>
              <option value="career_prep">직무·포트폴리오 준비</option>
            </FormField>

            <FormField
              label="추천 수강 대상"
              fieldId="course-audience"
              value={targetAudience}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTargetAudience(e.target.value)}
              placeholder="예: 전공 과제가 막힌 재학생, 직무 포트폴리오를 준비하는 취준생"
            />
          </div>

          {/* 교육 품질 근거 */}
          <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "12px" }}>
            <FormField
              label="샘플 수업 설명 (Sample Description)"
              fieldId="course-sample"
              as="textarea"
              value={sampleDescription}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setSampleDescription(e.target.value)}
              placeholder="실제 60분 동안 어떤 흐름으로 수업이 진행되는지 구체적인 진행 예시를 적어주세요."
              helperText="수업의 질과 준비도를 판단할 수 있는 중요한 교육 품질 근거가 됩니다."
            />

            <FormField
              label="달성 예상 결과물 (Expected Outcome)"
              fieldId="course-outcome"
              value={expectedOutcome}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setExpectedOutcome(e.target.value)}
              placeholder="예: App Router 기반 풀스택 미니 프로젝트 또는 피그마 반응형 컴포넌트 1세트"
              helperText="과대광고 및 합격보장 문구는 금지되며, 구체적인 산출물 위주로 작성하세요."
            />
          </div>

          {/* 단원별 커리큘럼 구성 + 내부 통합 AI 구성 (Pro 월구독) */}
          <div
            style={{
              marginTop: "20px",
              marginBottom: "20px",
              padding: "18px",
              borderRadius: "var(--radius-lg)",
              border: "1px solid var(--line)",
              background: "var(--surface)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                marginBottom: "14px",
              }}
            >
              <div>
                <label style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--ink)" }}>
                  단원별 커리큘럼 구성 (Unit Breakdown)
                </label>
                <p style={{ fontSize: "0.8rem", color: "var(--ink-2)", margin: "2px 0 0 0" }}>
                  직접 단원을 추가·편집하거나, 아래 Pro 전용 AI 도우미로 자료·목차 기반 초안을 만들 수 있습니다.
                </p>
              </div>
              <Button size="sm" variant="outline" type="button" onClick={handleAddUnit}>
                + 단원 추가
              </Button>
            </div>

            {/* 단원별 커리큘럼 내부: AI로 구성해보기 (Pro 월구독) 패널 */}
            <div
              style={{
                padding: "16px",
                borderRadius: "var(--radius-md)",
                background: "var(--surface-subtle)",
                border: isProActive ? "1.5px solid var(--brand)" : "1px dashed var(--line-strong)",
                marginBottom: "16px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  marginBottom: "10px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--ink)" }}>
                    AI로 구성해보기 (Pro 월구독)
                  </span>
                  {isLoadingSubscription ? (
                    <StatusBadge label="구독 확인 중" tone="neutral" size="sm" />
                  ) : isProActive ? (
                    <StatusBadge label="Pro 월구독 활성" tone="chartreuse" size="sm" />
                  ) : (
                    <StatusBadge label="Pro 전용 · 월 9,900원" tone="warning" size="sm" />
                  )}
                </div>

                {isProActive && (
                  <Button
                    size="sm"
                    variant="ghost"
                    type="button"
                    isLoading={isSubscribing}
                    onClick={handleCancelSubscription}
                  >
                    모의 결제(테스트 환경) 구독 해지
                  </Button>
                )}
              </div>

              {aiUsage && (
                <div
                  style={{
                    display: "flex",
                    gap: "12px",
                    flexWrap: "wrap",
                    fontSize: "0.78rem",
                    color: "var(--text-muted)",
                    marginBottom: "10px",
                  }}
                >
                  <span>
                    이번 달 초안 잔여 쿼터:{" "}
                    <strong>
                      {Math.max(0, aiUsage.curriculumDraft.monthlyLimit - aiUsage.curriculumDraft.used)} /{" "}
                      {aiUsage.curriculumDraft.monthlyLimit}회
                    </strong>
                  </span>
                  <span>
                    교재 PDF 잔여:{" "}
                    <strong>
                      {Math.max(0, aiUsage.textbook.monthlyLimit - aiUsage.textbook.used)} /{" "}
                      {aiUsage.textbook.monthlyLimit}권
                    </strong>
                  </span>
                </div>
              )}

              {subscriptionMessage && (
                <div className="cmt-notice" style={{ marginBottom: "10px", fontSize: "0.82rem" }}>
                  {subscriptionMessage}
                </div>
              )}

              {!isProActive ? (
                <div>
                  <p style={{ fontSize: "0.83rem", color: "var(--text-muted)", margin: "0 0 12px 0", lineHeight: 1.5 }}>
                    강의 메모, 목차, `.txt` / `.md` 참고 자료를 넘기면 AI가 단원별 커리큘럼과 학습 목표를 자동으로
                    구조화해 드립니다. Pro 월구독(월 9,900원) 튜터 전용 기능입니다.
                  </p>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <select
                      aria-label="모의 결제(테스트 환경) 수단"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as SubscriptionPaymentMethod)}
                      className="cmt-form-field__input"
                      style={{ width: "auto", minWidth: "130px" }}
                    >
                      <option value="card">신용·체크카드</option>
                      <option value="easy_pay">간편결제</option>
                      <option value="bank_transfer">계좌이체</option>
                    </select>
                    <Button
                      type="button"
                      variant="primary"
                      isLoading={isSubscribing}
                      onClick={handleSubscribePro}
                    >
                      모의 결제(테스트 환경) 월구독 시작하기 (월 9,900원)
                    </Button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: 0 }}>
                    입력한 세부 분야(<strong>{customTopic.trim() || selectedCategoryMeta?.label}</strong>)와
                    아래 참고 자료·목차를 분석해 단원별 커리큘럼을 작성합니다.
                    {subscription?.receiptNo ? ` (결제 영수증: ${subscription.receiptNo})` : ""}
                  </p>

                  <textarea
                    aria-label="참고 자료 및 강의 목차"
                    value={sourceMaterial}
                    onChange={(e) => setSourceMaterial(e.target.value)}
                    rows={4}
                    className="cmt-form-field__textarea"
                    placeholder={
                      "강의 목차, 핵심 키워드, 수업 메모를 붙여넣거나 .txt / .md 파일을 불러오세요.\n예:\n1. App Router 구조와 Server Component\n2. Route Handlers와 데이터 패칭\n3. 인증·에러 처리 및 배포 최적화"
                    }
                  />

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".txt,.md,text/plain,text/markdown"
                        onChange={handleSourceFileSelect}
                        style={{ display: "none" }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        📄 .txt / .md 자료 불러오기
                      </Button>
                      {uploadedFileName && (
                        <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                          불러온 파일: <strong>{uploadedFileName}</strong>
                        </span>
                      )}
                      {sourceMaterial && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSourceMaterial("");
                            setUploadedFileName(null);
                            if (fileInputRef.current) fileInputRef.current.value = "";
                          }}
                        >
                          자료 비우기
                        </Button>
                      )}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <select
                        aria-label="단원 수"
                        value={aiSessionCount}
                        onChange={(e) => setAiSessionCount(e.target.value)}
                        className="cmt-form-field__input"
                        style={{ width: "105px" }}
                      >
                        {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                          <option key={n} value={n}>
                            {n}단원
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="primary"
                        isLoading={isGeneratingDraft}
                        onClick={handleGenerateDraft}
                      >
                        AI로 단원 구성하기
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {draftError && (
                <div className="cmt-notice cmt-notice--critical" role="alert" style={{ marginTop: "10px" }}>
                  {draftError}
                </div>
              )}

              {curriculumSource === "ai_generated" && (
                <div
                  className="cmt-notice"
                  style={{
                    marginTop: "10px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: "0.82rem" }}>
                    {generatorVersion === "llm-agent-v3"
                      ? "AI 초안(llm-agent-v3)이 아래 학습 목표·단원 목록에 반영되었습니다."
                      : "기본 초안(rule-based-template-v2·무료)이 아래 학습 목표·단원 목록에 반영되었습니다(쿼터 미차감)."}{" "}
                    내용을 검토하고 자유롭게 수정한 뒤 등록해주세요.
                  </span>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setCurriculumSource("manual")}>
                    직접 작성으로 표시 전환
                  </Button>
                </div>
              )}
            </div>

            {/* 단원 입력 리스트 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {units.map((unit, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    gap: "8px",
                    alignItems: "flex-start",
                    background: "var(--surface-subtle)",
                    border: "1px solid var(--line)",
                    padding: "12px",
                    borderRadius: "var(--radius-md)",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "6px" }}>
                    <input
                      type="text"
                      value={unit.title}
                      onChange={(e) => handleUnitChange(idx, "title", e.target.value)}
                      placeholder="단원 제목"
                      className="cmt-form-field__input"
                    />
                    <input
                      type="text"
                      value={unit.description ?? ""}
                      onChange={(e) => handleUnitChange(idx, "description", e.target.value)}
                      placeholder="단원 세부 실습 및 진행 내용"
                      className="cmt-form-field__input"
                      style={{ fontSize: "0.875rem" }}
                    />
                  </div>
                  {units.length > 1 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      type="button"
                      onClick={() => handleRemoveUnit(idx)}
                    >
                      삭제
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {/* 단원 목록 하단: AI PDF 교재 생성 (Pro · Typst + QC 파이프라인) */}
            <div
              style={{
                marginTop: "16px",
                padding: "14px 16px",
                borderRadius: "var(--radius-md)",
                border: "1px dashed var(--line-strong)",
                background: "var(--surface-subtle)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink)" }}>
                    AI PDF 교재 생성 (Pro 월구독 · 월 {aiUsage?.textbook.monthlyLimit ?? 2}권)
                  </span>
                  {textbookExport ? (
                    <StatusBadge
                      label={`교재 상태: ${textbookExport.status}`}
                      tone={textbookExport.status === "ready" ? "chartreuse" : "warning"}
                      size="sm"
                    />
                  ) : (
                    <StatusBadge
                      label={
                        aiUsage
                          ? `잔여 ${Math.max(0, aiUsage.textbook.monthlyLimit - aiUsage.textbook.used)}/${aiUsage.textbook.monthlyLimit}권`
                          : "수업 등록 후 생성"
                      }
                      tone="purple"
                      size="sm"
                    />
                  )}
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--ink-2)", margin: 0 }}>
                  작성된 {units.filter((u) => u.title.trim()).length}개 단원 커리큘럼(2~8단원)을 QC 검증과 Typst
                  템플릿으로 렌더링합니다. 수업 개설을 완료한 뒤 생성할 수 있습니다.
                </p>
                {textbookError && (
                  <p style={{ fontSize: "0.78rem", color: "var(--danger)", margin: "6px 0 0 0" }}>
                    {textbookError}
                  </p>
                )}
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!isProActive || !createdCourseId}
                  isLoading={isGeneratingTextbook}
                  onClick={handleGenerateTextbook}
                >
                  {createdCourseId ? "PDF 교재 생성" : "수업 저장 후 생성 가능"}
                </Button>
                {textbookExport?.status === "ready" && createdCourseId && (
                  <a
                    href={getCourseTextbookPdfDownloadUrl(createdCourseId, textbookExport.exportId)}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--accent)" }}
                  >
                    PDF 다운로드
                  </a>
                )}
              </div>
            </div>
          </div>

          {errorText && (
            <div className="cmt-notice cmt-notice--critical" role="alert" style={{ marginBottom: "16px" }}>
              {errorText}
            </div>
          )}

          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap", marginTop: "24px" }}>
            <Link href="/tutor/courses">
              <Button variant="secondary" type="button">
                취소
              </Button>
            </Link>
            <Button type="submit" variant="primary" isLoading={isLoading}>
              수업 개설 완료 (임시저장)
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export default function NewCoursePage() {
  return (
    <RoleGuard allowedRoles={["tutor"]}>
      <NewCourseContent />
    </RoleGuard>
  );
}
