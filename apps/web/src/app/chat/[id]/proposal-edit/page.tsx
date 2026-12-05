"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@campus-major-tutoring/ui";
import { useOptionalAuth } from "../../../../components/auth-provider";
import { FreelancerNotice } from "../../../../components/freelancer-notice";
import { createProposal, getConversation, type ProposalRecord } from "../../../../lib/api/chat";

function toLocalDateTimeInput(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getDefaultStartInput(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  tomorrow.setHours(19, 0, 0, 0);
  return toLocalDateTimeInput(tomorrow);
}

const VENUE_PRESETS = [
  "캠퍼스 정문 인근 스터디룸 (대면)",
  "캠퍼스 인근 조용한 스터디카페 (대면)",
  "온라인 비대면 (Google Meet / Zoom)",
];

export default function ProposalEditPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useOptionalAuth();
  const chatId = typeof params?.id === "string" ? params.id : "";

  const [previousProposal, setPreviousProposal] = useState<ProposalRecord | null>(null);
  const [courseTitle, setCourseTitle] = useState<string>("1:1 전공 맞춤 수업");
  const [duration, setDuration] = useState<number>(60);
  const [price, setPrice] = useState<number>(25000);
  const [learningGoal, setLearningGoal] = useState<string>("");
  const [location, setLocation] = useState<string>(VENUE_PRESETS[0]);
  const [scheduledStartInput, setScheduledStartInput] = useState<string>(getDefaultStartInput);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user || !chatId) {
      if (!authLoading && !user) setIsLoading(false);
      return;
    }

    let isMounted = true;
    async function load() {
      setIsLoading(true);
      try {
        const detail = await getConversation(chatId);
        if (!isMounted) return;
        setCourseTitle(detail.conversation.courseTitle ?? "1:1 전공 맞춤 수업");
        if (detail.currentProposal) {
          const p = detail.currentProposal;
          setPreviousProposal(p);
          setDuration(p.totalMinutes || 60);
          setPrice(p.agreedPriceAmount);
          setLearningGoal(p.learningGoal);
          setLocation(p.location);
          const localDt = toLocalDateTimeInput(p.scheduledStart);
          if (localDt) setScheduledStartInput(localDt);
        } else {
          setLearningGoal(detail.conversation.courseTitle ?? "핵심 개념 정리 및 1:1 실습 피드백");
        }
      } catch (err) {
        if (!isMounted) return;
        setErrorText(err instanceof Error ? err.message : "협의방 정보를 불러오지 못했습니다.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void load();
    return () => {
      isMounted = false;
    };
  }, [authLoading, chatId, user]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorText(null);

    const startMs = Date.parse(scheduledStartInput);
    if (!Number.isFinite(startMs)) {
      setErrorText("올바른 수업 시작 날짜와 시각을 선택해주세요.");
      return;
    }
    if (!location.trim()) {
      setErrorText("수업 진행 장소를 입력해주세요.");
      return;
    }
    if (!learningGoal.trim()) {
      setErrorText("세부 학습 목표를 입력해주세요.");
      return;
    }
    if (!Number.isSafeInteger(price) || price < 0) {
      setErrorText("수업료는 0원 이상의 정수로 입력해주세요.");
      return;
    }

    const scheduledStart = new Date(startMs).toISOString();
    const scheduledEnd = new Date(startMs + duration * 60 * 1000).toISOString();

    setIsSubmitting(true);
    try {
      await createProposal(chatId, {
        scheduledStart,
        scheduledEnd,
        totalMinutes: duration,
        location: location.trim(),
        agreedPriceAmount: price,
        learningGoal: learningGoal.trim(),
      });
      router.push(`/chat/${chatId}`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "제안서를 발행하지 못했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <div className="cmt-empty-state" style={{ marginTop: "40px" }}>
        <h2 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>
          로그인이 필요합니다
        </h2>
        <Link href={`/login?next=${encodeURIComponent(`/chat/${chatId}/proposal-edit`)}`}>
          <Button variant="primary">로그인하러 가기</Button>
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div style={{ padding: "60px 0", textAlign: "center", color: "var(--text-muted)" }}>
        제안서 양식을 준비하는 중입니다...
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", paddingBottom: "80px" }}>
      {/* Top Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Link
          href={`/chat/${chatId}`}
          style={{
            background: "var(--bg-ivory)",
            color: "var(--charcoal-deep)",
            width: "36px",
            height: "36px",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          aria-label="채팅방으로 돌아가기"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
            arrow_back
          </span>
        </Link>
        <span style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
          {previousProposal ? `조건 수정 제안 (v${previousProposal.version + 1})` : "새 수업 조건 제안서 작성"}
        </span>
        <div style={{ width: "36px" }} />
      </div>

      {errorText && (
        <div role="alert" className="cmt-notice cmt-notice--critical">
          {errorText}
        </div>
      )}

      {/* Previous Proposal Collapsible Drawer */}
      {previousProposal && (
        <details
          style={{
            background: "var(--bg-ivory)",
            borderRadius: "var(--radius-lg)",
            overflow: "hidden",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <summary
            style={{
              padding: "16px 20px",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: "var(--charcoal-deep)",
              userSelect: "none",
            }}
          >
            <span>이전 제안서 (v{previousProposal.version} · 참고용)</span>
            <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>열어보기 ▼</span>
          </summary>
          <div style={{ padding: "0 20px 16px 20px", fontSize: "0.875rem", color: "var(--text-muted)" }}>
            <div style={{ background: "var(--bg-surface)", padding: "12px 16px", borderRadius: "var(--radius-md)" }}>
              <div style={{ fontWeight: 700, color: "var(--charcoal-deep)", marginBottom: "4px" }}>
                {previousProposal.learningGoal}
              </div>
              <div>
                {previousProposal.totalMinutes}분 · ₩{previousProposal.agreedPriceAmount.toLocaleString()}원 ·{" "}
                {new Date(previousProposal.scheduledStart).toLocaleString("ko-KR")} · {previousProposal.location}
              </div>
            </div>
          </div>
        </details>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        {/* 1. Lesson Date & Time */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label htmlFor="proposal-start-time" style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            1. 수업 일시 선택
          </label>
          <input
            id="proposal-start-time"
            type="datetime-local"
            value={scheduledStartInput}
            onChange={(e) => setScheduledStartInput(e.target.value)}
            required
            style={{
              padding: "12px 16px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-surface)",
              color: "var(--charcoal-deep)",
              fontSize: "0.95rem",
            }}
          />
        </div>

        {/* 2. Lesson Duration */}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <label style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            2. 수업 시간 선택
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px" }}>
            {[60, 90, 120].map((mins) => {
              const isSelected = duration === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDuration(mins)}
                  style={{
                    padding: "14px 8px",
                    borderRadius: "var(--radius-full)",
                    border: "1px solid var(--border-subtle)",
                    background: isSelected ? "var(--charcoal-deep)" : "var(--bg-ivory)",
                    color: isSelected ? "var(--bg-surface)" : "var(--charcoal-deep)",
                    fontWeight: 700,
                    fontSize: "0.9rem",
                    cursor: "pointer",
                  }}
                >
                  {mins}분
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Learning Goal */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label htmlFor="proposal-goal" style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            3. 학습 목표 및 범위 ({courseTitle})
          </label>
          <textarea
            id="proposal-goal"
            rows={3}
            value={learningGoal}
            onChange={(e) => setLearningGoal(e.target.value)}
            placeholder="세부 학습 목표 및 커리큘럼을 입력하세요"
            required
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: "var(--radius-lg)",
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-surface)",
              fontSize: "0.94rem",
              color: "var(--charcoal-deep)",
              lineHeight: 1.6,
            }}
          />
        </div>

        {/* 4. Proposed Fee */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label htmlFor="proposal-price" style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            4. 제안 수업료 설정
          </label>
          <div
            style={{
              background: "var(--bg-surface)",
              borderRadius: "var(--radius-lg)",
              padding: "20px",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: "0.9rem", color: "var(--text-muted)" }}>총 수업료 (KRW)</span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <input
                  id="proposal-price"
                  type="number"
                  min={0}
                  step={1000}
                  value={price}
                  onChange={(e) => setPrice(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  style={{
                    fontSize: "1.4rem",
                    fontWeight: 800,
                    color: "var(--charcoal-deep)",
                    textAlign: "right",
                    width: "130px",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                    padding: "4px 8px",
                  }}
                />
                <span style={{ fontSize: "1.1rem", fontWeight: 700 }}>원</span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
                paddingTop: "10px",
                borderTop: "1px solid var(--border-subtle)",
                fontSize: "0.82rem",
                color: "var(--text-muted)",
              }}
            >
              <span>학습자 수수료: 0원</span>
              <span>독립 프리랜서 튜터 정산액: {Math.round(price * 0.85).toLocaleString()}원 (플랫폼 수수료 15% 공제)</span>
            </div>
          </div>
        </div>

        {/* 5. Preferred Venue */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label htmlFor="proposal-location" style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            5. 진행 장소
          </label>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
            {VENUE_PRESETS.map((preset) => {
              const isSelected = location === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLocation(preset)}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "var(--radius-full)",
                    border: "1px solid var(--border-subtle)",
                    background: isSelected ? "var(--charcoal-deep)" : "var(--bg-ivory)",
                    color: isSelected ? "var(--bg-surface)" : "var(--charcoal-deep)",
                    fontWeight: 600,
                    fontSize: "0.84rem",
                    cursor: "pointer",
                  }}
                >
                  {preset}
                </button>
              );
            })}
          </div>
          <input
            id="proposal-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="구체적인 장소 또는 화상 회의 방식을 입력하세요"
            required
            style={{
              padding: "12px 16px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-surface)",
              color: "var(--charcoal-deep)",
              fontSize: "0.94rem",
            }}
          />
        </div>

        <FreelancerNotice variant="banner" />

        {/* Submit CTA */}
        <Button type="submit" variant="primary" size="lg" disabled={isSubmitting}>
          {isSubmitting ? "제안서 발행 중..." : previousProposal ? "수정된 제안서 발행하기" : "공식 제안서 발행하기"}
        </Button>
      </form>
    </div>
  );
}
