"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getMyAvailability,
  setMyAvailability,
  listMyBookings,
  type BookingRecord,
  type TimeWindow,
  ApiError,
} from "../../../lib/api-client";
import { Button, Card, StatusBadge } from "@campus-major-tutoring/ui";
import { RoleGuard } from "../../../components/role-guard";
import {
  AvailabilityCalendar,
  WEEKDAYS,
  blocksToTimeWindows,
  formatDurationLabel,
  formatMinutesToHHmm,
  getWindowsSignature,
  parseTimeWindowsToBlocks,
} from "../../../components/availability-calendar";
import { TutorSubnav } from "../_components/tutor-subnav";

export default function TutorAvailabilityPage() {
  return (
    <RoleGuard allowedRoles={["tutor"]}>
      <TutorAvailabilityContent />
    </RoleGuard>
  );
}

function TutorAvailabilityContent() {
  const [windows, setWindows] = useState<TimeWindow[]>([]);
  const [savedWindows, setSavedWindows] = useState<TimeWindow[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [availRes, bookingsRes] = await Promise.allSettled([
          getMyAvailability(),
          listMyBookings(),
        ]);

        if (!active) return;

        if (availRes.status === "fulfilled") {
          const loadedWindows = availRes.value.windows ?? [];
          setWindows(loadedWindows);
          setSavedWindows(loadedWindows);
        } else {
          const err = availRes.reason;
          if (err instanceof ApiError && err.status === 403) {
            setErrorText(
              "튜터(tutor) 권한 세션이 필요합니다. 상단에서 세션을 tutor로 전환해주세요.",
            );
          } else {
            setErrorText(
              err instanceof Error ? err.message : "가능 시간 조회에 실패했습니다.",
            );
          }
        }

        if (bookingsRes.status === "fulfilled" && Array.isArray(bookingsRes.value)) {
          setBookings(bookingsRes.value);
        } else {
          setBookings([]);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  const blocks = useMemo(() => parseTimeWindowsToBlocks(windows), [windows]);
  const isDirty = useMemo(
    () => getWindowsSignature(windows) !== getWindowsSignature(savedWindows),
    [windows, savedWindows],
  );

  const totalWeeklyMinutes = useMemo(
    () => blocks.reduce((sum, b) => sum + (b.endMinute - b.startMinute), 0),
    [blocks],
  );

  const activeBookingsCount = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === "confirmed" || b.status === "pending_payment",
      ).length,
    [bookings],
  );

  const handleCalendarChange = useCallback((nextWindows: TimeWindow[]) => {
    setWindows(nextWindows);
    setSuccessText(null);
    setErrorText(null);
  }, []);

  function handleResetChanges() {
    setWindows(savedWindows);
    setSuccessText(null);
    setErrorText(null);
  }

  function handleRemoveChip(blockId: string) {
    const remaining = blocks.filter((b) => b.id !== blockId);
    handleCalendarChange(blocksToTimeWindows(remaining));
  }

  async function handleSave() {
    setIsSaving(true);
    setErrorText(null);
    setSuccessText(null);

    try {
      const normalizedPayload = blocksToTimeWindows(blocks);
      const res = await setMyAvailability(normalizedPayload);
      const saved = res.windows ?? normalizedPayload;
      setWindows(saved);
      setSavedWindows(saved);
      setSuccessText("수업 가능 시간이 저장되었습니다.");
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "가능 시간 저장 중 오류가 발생했습니다.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      style={{
        maxWidth: "var(--max-width)",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        minWidth: 0,
      }}
    >
      <TutorSubnav />

      <div
        className="cmt-section-header"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "16px",
          marginBottom: 0,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <span
            style={{
              fontSize: "0.8125rem",
              fontWeight: 600,
              color: "var(--accent)",
              letterSpacing: "0.02em",
            }}
          >
            WEEKLY AVAILABILITY
          </span>
          <h1 className="cmt-section-title" style={{ marginTop: "4px" }}>
            수업 가능 시간 관리
          </h1>
          <p className="cmt-section-subtitle" style={{ marginBottom: 0 }}>
            캘린더 위에서 드래그하거나 클릭해 주간 가능 시간대를 설정하세요. 확정된 예약 일정도 함께 표시됩니다.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {isDirty ? (
            <StatusBadge label="저장되지 않은 변경사항" tone="warning" dot />
          ) : (
            <StatusBadge label="저장됨" tone="positive" dot />
          )}
          {isDirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSaving}
              onClick={handleResetChanges}
            >
              변경 취소
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            isLoading={isSaving}
            disabled={isLoading}
            onClick={handleSave}
          >
            가능 시간 저장하기
          </Button>
        </div>
      </div>

      {/* Slot Summary Bar */}
      <Card padding="md">
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "16px" }}>
              <div>
                <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)", fontWeight: 500 }}>
                  주간 가능 총 시간
                </span>
                <div style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", fontFeatureSettings: '"tnum"' }}>
                  {isLoading ? "-" : totalWeeklyMinutes > 0 ? formatDurationLabel(totalWeeklyMinutes) : "0분"}
                </div>
              </div>
              <div
                style={{
                  width: "1px",
                  height: "28px",
                  background: "var(--line)",
                }}
              />
              <div>
                <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)", fontWeight: 500 }}>
                  등록 블록
                </span>
                <div style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", fontFeatureSettings: '"tnum"' }}>
                  {isLoading ? "-" : `${blocks.length}개`}
                </div>
              </div>
              <div
                style={{
                  width: "1px",
                  height: "28px",
                  background: "var(--line)",
                }}
              />
              <div>
                <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)", fontWeight: 500 }}>
                  확정 · 대기 예약
                </span>
                <div style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--accent)", fontFeatureSettings: '"tnum"' }}>
                  {isLoading ? "-" : `${activeBookingsCount}건`}
                </div>
              </div>
            </div>

            <span style={{ fontSize: "0.8125rem", color: "var(--ink-2)" }}>
              같은 요일의 겹치거나 맞닿은 시간대는 자동으로 하나로 병합됩니다.
            </span>
          </div>

          {!isLoading && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {blocks.length === 0 ? (
                <span style={{ fontSize: "0.82rem", color: "var(--ink-2)" }}>
                  등록된 가능 시간이 없습니다. 캘린더를 드래그하거나 상단 프리셋을 눌러 추가해보세요.
                </span>
              ) : (
                blocks.map((block) => {
                  const dayShort =
                    WEEKDAYS.find((d) => d.dayOfWeek === block.dayOfWeek)?.short ?? "";
                  return (
                    <span
                      key={block.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "5px 12px",
                        borderRadius: "var(--radius-full)",
                        background: "var(--surface-subtle)",
                        border: "1px solid var(--line)",
                        fontSize: "0.8125rem",
                        fontWeight: 600,
                        color: "var(--ink)",
                        fontFeatureSettings: '"tnum"',
                      }}
                    >
                      <span>
                        {dayShort} {formatMinutesToHHmm(block.startMinute)}~
                        {formatMinutesToHHmm(block.endMinute)}
                      </span>
                      <button
                        type="button"
                        aria-label={`${dayShort} ${formatMinutesToHHmm(block.startMinute)}~${formatMinutesToHHmm(block.endMinute)} 삭제`}
                        onClick={() => handleRemoveChip(block.id)}
                        style={{
                          border: "none",
                          background: "transparent",
                          color: "var(--ink-2)",
                          fontWeight: 600,
                          cursor: "pointer",
                          padding: 0,
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })
              )}
            </div>
          )}
        </div>
      </Card>

      {errorText && (
        <div className="cmt-notice cmt-notice--critical" role="alert">
          {errorText}
        </div>
      )}

      {successText && (
        <div className="cmt-notice cmt-notice--info" role="status">
          {successText}
        </div>
      )}

      {/* Calendar Grid */}
      <Card padding="md">
        {isLoading ? (
          <div style={{ padding: "48px 16px", textAlign: "center", color: "var(--text-muted)" }}>
            가능 시간 및 예약 일정을 불러오는 중입니다...
          </div>
        ) : (
          <AvailabilityCalendar
            windows={windows}
            bookings={bookings}
            onChange={handleCalendarChange}
            disabled={isSaving}
          />
        )}
      </Card>

      <div className="cmt-notice cmt-notice--info">
        <strong>예약 겹침 방지 안내:</strong> 예약이 확정(confirmed)된 시간대는 다른 학습자가 중복 신청할 수 없도록 자동 차단됩니다.
      </div>
    </div>
  );
}
