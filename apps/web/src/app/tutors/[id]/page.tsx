"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  getTutorPublicProfile,
  listCourses,
  type CourseRecord,
  type TutorPublicProfile,
} from "../../../lib/api-client";
import { VerificationBadges } from "../../../components/verification-badges";

/**
 * 교육자 공개 프로필.
 * IMP-01: 인증·후기·경력 정보는 서버가 돌려준 값만 표시한다. 하드코딩된 수업·후기·통계를 쓰지 않는다.
 */
export default function EducatorProfilePage() {
  const params = useParams();
  const router = useRouter();
  const tutorId = typeof params?.id === "string" ? params.id : "";

  const [profile, setProfile] = useState<TutorPublicProfile | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!tutorId) return;
    let isMounted = true;
    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [p, list] = await Promise.all([getTutorPublicProfile(tutorId), listCourses({})]);
        if (!isMounted) return;
        setProfile(p);
        // IMP-01-R8: 공개(published) 수업 중 이 튜터의 수업만 보여준다.
        setCourses(list.items.filter((c) => c.tutorId === tutorId));
      } catch (err) {
        if (!isMounted) return;
        setErrorText(err instanceof Error ? err.message : "교육자 정보를 불러오지 못했습니다.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    void load();
    return () => {
      isMounted = false;
    };
  }, [tutorId]);

  const displayName = profile?.displayName ?? "교육자";
  const affiliation = [profile?.school, profile?.major].filter(Boolean).join(" · ");
  const evidence = profile?.teachingEvidence;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "28px", paddingBottom: "120px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            border: "none",
            background: "var(--bg-ivory)",
            color: "var(--charcoal-deep)",
            width: "40px",
            height: "40px",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
          aria-label="뒤로 가기"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
            arrow_back
          </span>
        </button>
        <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--charcoal-deep)" }}>교육자 프로필</span>
      </div>

      {errorText && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--tone-critical-bg)",
            color: "var(--tone-critical-text)",
            fontSize: "0.85rem",
          }}
        >
          {errorText}
        </div>
      )}

      <section
        style={{
          background: "var(--bg-surface)",
          borderRadius: "var(--radius-xl)",
          padding: "32px 24px",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "10px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: "88px",
            height: "88px",
            borderRadius: "50%",
            background: "var(--bg-ivory)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-muted)",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "44px" }}>
            person
          </span>
        </div>
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>
          {isLoading ? "불러오는 중…" : displayName}
        </h1>
        {affiliation && (
          <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", margin: 0 }}>
            {affiliation} <span style={{ fontSize: "0.78rem" }}>(본인 기재)</span>
          </p>
        )}
        <VerificationBadges badges={profile?.verificationBadges} size="md" />
      </section>

      {evidence && (evidence.sampleDescription || evidence.expectedOutcomes.length > 0) && (
        <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>수업 방식과 기대 결과</h2>
          <div className="cmt-card" style={{ padding: "18px 20px", background: "var(--bg-surface)", display: "flex", flexDirection: "column", gap: "10px" }}>
            {evidence.sampleDescription && (
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6, color: "var(--charcoal-deep)" }}>{evidence.sampleDescription}</p>
            )}
            {evidence.expectedOutcomes.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.86rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
                {evidence.expectedOutcomes.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>
          개설된 수업 ({courses.length})
        </h2>
        {courses.length === 0 && !isLoading && (
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>현재 공개된 수업이 없습니다.</p>
        )}
        {courses.map((course) => (
          <Link key={course.id} href={`/courses/${course.id}`} style={{ display: "block" }}>
            <div
              className="cmt-card cmt-card--interactive"
              style={{ padding: "18px 20px", background: "var(--bg-surface)", display: "flex", justifyContent: "space-between", gap: "12px" }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "0.98rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>{course.learningGoal}</div>
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "4px" }}>{course.totalMinutes}분 수업</div>
              </div>
              <div style={{ fontSize: "1rem", fontWeight: 800, color: "var(--charcoal-deep)", whiteSpace: "nowrap" }}>
                {course.askingPrice.toLocaleString()}원
              </div>
            </div>
          </Link>
        ))}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>수강생 후기</h2>
        {/* IMP-01-R5: 후기 데이터가 생기기 전까지 숫자나 예시 후기를 보여주지 않는다. */}
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
          {evidence?.reviewSummary ?? "아직 후기가 없습니다"}
        </p>
      </section>
    </div>
  );
}
