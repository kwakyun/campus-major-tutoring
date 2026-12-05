"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@campus-major-tutoring/ui";
import type { BookingRecord, TimeWindow } from "../lib/api-client";

export const GRID_START_MINUTE = 7 * 60; // 07:00
export const GRID_END_MINUTE = 24 * 60; // 24:00
export const SLOT_STEP_MINUTES = 30;
export const TOTAL_SLOTS = (GRID_END_MINUTE - GRID_START_MINUTE) / SLOT_STEP_MINUTES; // 34 slots
const SLOT_HEIGHT_PX = 24; // 48px per hour -> 816px total grid height

export const WEEKDAYS = [
  { dayOfWeek: 1, short: "월", label: "월요일" },
  { dayOfWeek: 2, short: "화", label: "화요일" },
  { dayOfWeek: 3, short: "수", label: "수요일" },
  { dayOfWeek: 4, short: "목", label: "목요일" },
  { dayOfWeek: 5, short: "금", label: "금요일" },
  { dayOfWeek: 6, short: "토", label: "토요일" },
  { dayOfWeek: 0, short: "일", label: "일요일" },
] as const;

const DAY_ORDER_INDEX = new Map<number, number>(WEEKDAYS.map((d, idx) => [d.dayOfWeek, idx]));

/**
 * Reference September 2026 week matching backend SEED_WINDOWS:
 * 2026-09-21 (Mon) .. 2026-09-27 (Sun)
 */
const CANONICAL_DAY_OF_MONTH: Record<number, number> = {
  1: 21,
  2: 22,
  3: 23,
  4: 24,
  5: 25,
  6: 26,
  0: 27,
};

export interface AvailabilityBlock {
  id: string;
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  startMinute: number; // 420..1410
  endMinute: number; // 450..1440
}

interface BookingOverlayBlock {
  id: string;
  booking: BookingRecord;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  rawTimeLabel: string;
}

interface DragSelectionState {
  dayOfWeek: number;
  anchorSlot: number;
  currentSlot: number;
}

export interface AvailabilityCalendarProps {
  windows: TimeWindow[];
  bookings?: BookingRecord[];
  onChange: (nextWindows: TimeWindow[]) => void;
  disabled?: boolean;
}

function pad2(num: number): string {
  return String(num).padStart(2, "0");
}

export function formatMinutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}

export function formatDurationLabel(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}시간 ${mins}분`;
  if (hrs > 0) return `${hrs}시간`;
  return `${mins}분`;
}

function formatLocalIsoWithOffset(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const mins = pad2(date.getMinutes());
  const secs = pad2(date.getSeconds());
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMin);
  const offH = pad2(Math.floor(absOffset / 60));
  const offM = pad2(absOffset % 60);
  return `${year}-${month}-${day}T${hours}:${mins}:${secs}${sign}${offH}:${offM}`;
}

export function toCanonicalIso(dayOfWeek: number, totalMinutes: number): string {
  const baseDom = CANONICAL_DAY_OF_MONTH[dayOfWeek] ?? 21;
  const dayCarry = Math.floor(totalMinutes / 1440);
  const rem = totalMinutes % 1440;
  const hours = Math.floor(rem / 60);
  const mins = rem % 60;
  const date = new Date(2026, 8, baseDom + dayCarry, hours, mins, 0, 0);
  return formatLocalIsoWithOffset(date);
}

function parseHHmmToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(mins)) return null;
  if (hours === 24 && mins === 0) return 24 * 60;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return hours * 60 + mins;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function parseTimeWindowsToBlocks(windows: TimeWindow[]): AvailabilityBlock[] {
  const parsed: AvailabilityBlock[] = [];

  for (const w of windows) {
    if (!w || typeof w.start !== "string" || typeof w.end !== "string") continue;

    const startHHmm = parseHHmmToMinutes(w.start);
    const endHHmm = parseHHmmToMinutes(w.end);

    let dayOfWeek: number | null =
      typeof w.dayOfWeek === "number" &&
      Number.isInteger(w.dayOfWeek) &&
      w.dayOfWeek >= 0 &&
      w.dayOfWeek <= 6
        ? w.dayOfWeek
        : null;

    let startMinute: number | null = null;
    let endMinute: number | null = null;

    if (startHHmm !== null && endHHmm !== null) {
      dayOfWeek = dayOfWeek ?? 1;
      startMinute = startHHmm;
      endMinute = endHHmm;
    } else {
      const startDate = new Date(w.start);
      const endDate = new Date(w.end);
      if (
        !Number.isFinite(startDate.getTime()) ||
        !Number.isFinite(endDate.getTime()) ||
        endDate.getTime() <= startDate.getTime()
      ) {
        continue;
      }
      dayOfWeek = dayOfWeek ?? startDate.getDay();
      startMinute = startDate.getHours() * 60 + startDate.getMinutes();
      if (!isSameCalendarDay(startDate, endDate)) {
        if (endDate.getHours() === 0 && endDate.getMinutes() === 0) {
          endMinute = GRID_END_MINUTE;
        } else {
          endMinute = GRID_END_MINUTE;
        }
      } else {
        endMinute = endDate.getHours() * 60 + endDate.getMinutes();
      }
    }

    if (dayOfWeek === null || startMinute === null || endMinute === null) continue;

    const clampedStart = Math.max(GRID_START_MINUTE, Math.min(GRID_END_MINUTE, startMinute));
    const clampedEnd = Math.max(GRID_START_MINUTE, Math.min(GRID_END_MINUTE, endMinute));
    if (clampedEnd <= clampedStart) continue;

    parsed.push({
      id: `${dayOfWeek}-${clampedStart}-${clampedEnd}`,
      dayOfWeek,
      startMinute: clampedStart,
      endMinute: clampedEnd,
    });
  }

  return normalizeAvailabilityBlocks(parsed);
}

/**
 * 동일 요일의 겹치거나 맞닿은(인접한) 시간 블록을 자동 병합하고 요일·시간 순으로 정렬한다.
 */
export function normalizeAvailabilityBlocks(blocks: AvailabilityBlock[]): AvailabilityBlock[] {
  const byDay = new Map<number, AvailabilityBlock[]>();

  for (const b of blocks) {
    if (b.endMinute <= b.startMinute) continue;
    const list = byDay.get(b.dayOfWeek) ?? [];
    list.push({ ...b });
    byDay.set(b.dayOfWeek, list);
  }

  const normalized: AvailabilityBlock[] = [];

  for (const weekday of WEEKDAYS) {
    const dayBlocks = byDay.get(weekday.dayOfWeek);
    if (!dayBlocks || dayBlocks.length === 0) continue;

    dayBlocks.sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);

    const merged: AvailabilityBlock[] = [{ ...dayBlocks[0] }];
    for (let i = 1; i < dayBlocks.length; i += 1) {
      const prev = merged[merged.length - 1];
      const curr = dayBlocks[i];
      if (curr.startMinute <= prev.endMinute) {
        prev.endMinute = Math.max(prev.endMinute, curr.endMinute);
      } else {
        merged.push({ ...curr });
      }
    }

    for (const m of merged) {
      normalized.push({
        id: `${m.dayOfWeek}-${m.startMinute}-${m.endMinute}`,
        dayOfWeek: m.dayOfWeek,
        startMinute: m.startMinute,
        endMinute: m.endMinute,
      });
    }
  }

  return normalized;
}

export function blocksToTimeWindows(blocks: AvailabilityBlock[]): TimeWindow[] {
  const normalized = normalizeAvailabilityBlocks(blocks);
  return normalized.map((b) => ({
    dayOfWeek: b.dayOfWeek,
    start: toCanonicalIso(b.dayOfWeek, b.startMinute),
    end: toCanonicalIso(b.dayOfWeek, b.endMinute),
  }));
}

export function getWindowsSignature(windows: TimeWindow[]): string {
  const blocks = parseTimeWindowsToBlocks(windows);
  return blocks.map((b) => `${b.dayOfWeek}:${b.startMinute}-${b.endMinute}`).join("|");
}

function buildBookingOverlays(bookings: BookingRecord[]): BookingOverlayBlock[] {
  const overlays: BookingOverlayBlock[] = [];
  for (const b of bookings) {
    if (b.status !== "confirmed" && b.status !== "pending_payment") continue;
    const startDate = new Date(b.scheduledStart);
    const endDate = new Date(b.scheduledEnd);
    if (
      !Number.isFinite(startDate.getTime()) ||
      !Number.isFinite(endDate.getTime()) ||
      endDate.getTime() <= startDate.getTime()
    ) {
      continue;
    }

    const dayOfWeek = startDate.getDay();
    const rawStartMin = startDate.getHours() * 60 + startDate.getMinutes();
    const rawEndMin = !isSameCalendarDay(startDate, endDate)
      ? GRID_END_MINUTE
      : endDate.getHours() * 60 + endDate.getMinutes();

    const clampedStart = Math.max(GRID_START_MINUTE, rawStartMin);
    const clampedEnd = Math.min(GRID_END_MINUTE, rawEndMin);
    if (clampedEnd <= clampedStart) continue;

    overlays.push({
      id: b.id,
      booking: b,
      dayOfWeek,
      startMinute: clampedStart,
      endMinute: clampedEnd,
      rawTimeLabel: `${formatMinutesToHHmm(rawStartMin)}~${formatMinutesToHHmm(rawEndMin)}`,
    });
  }
  return overlays;
}

const TIME_OPTIONS_START: number[] = [];
const TIME_OPTIONS_END: number[] = [];
for (let m = GRID_START_MINUTE; m < GRID_END_MINUTE; m += SLOT_STEP_MINUTES) {
  TIME_OPTIONS_START.push(m);
}
for (let m = GRID_START_MINUTE + SLOT_STEP_MINUTES; m <= GRID_END_MINUTE; m += SLOT_STEP_MINUTES) {
  TIME_OPTIONS_END.push(m);
}

const HOUR_LABELS: number[] = [];
for (let h = 7; h <= 24; h += 1) {
  HOUR_LABELS.push(h);
}

export function AvailabilityCalendar({
  windows,
  bookings = [],
  onChange,
  disabled = false,
}: AvailabilityCalendarProps) {
  const blocks = useMemo(() => parseTimeWindowsToBlocks(windows), [windows]);
  const bookingOverlays = useMemo(() => buildBookingOverlays(bookings), [bookings]);

  const [mobileDay, setMobileDay] = useState<number>(1); // default Monday
  const [dragState, setDragState] = useState<DragSelectionState | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<BookingOverlayBlock | null>(null);

  // Inline block editor draft state
  const [editDay, setEditDay] = useState<number>(1);
  const [editStartMin, setEditStartMin] = useState<number>(18 * 60);
  const [editEndMin, setEditEndMin] = useState<number>(20 * 60);

  // Quick-add accessible bar state
  const [quickDay, setQuickDay] = useState<number>(1);
  const [quickStartMin, setQuickStartMin] = useState<number>(19 * 60);
  const [quickEndMin, setQuickEndMin] = useState<number>(21 * 60);

  const columnRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const dragStateRef = useRef<DragSelectionState | null>(null);
  const blocksRef = useRef<AvailabilityBlock[]>(blocks);
  blocksRef.current = blocks;

  const selectedBlock = useMemo(
    () => blocks.find((b) => b.id === selectedBlockId) ?? null,
    [blocks, selectedBlockId],
  );

  useEffect(() => {
    if (selectedBlock) {
      setEditDay(selectedBlock.dayOfWeek);
      setEditStartMin(selectedBlock.startMinute);
      setEditEndMin(selectedBlock.endMinute);
    }
  }, [selectedBlock]);

  const emitBlocks = useCallback(
    (nextBlocks: AvailabilityBlock[]) => {
      onChange(blocksToTimeWindows(nextBlocks));
    },
    [onChange],
  );

  const slotIndexFromClientY = useCallback((dayOfWeek: number, clientY: number): number => {
    const colEl = columnRefs.current.get(dayOfWeek);
    if (!colEl) return 0;
    const rect = colEl.getBoundingClientRect();
    const relY = clientY - rect.top;
    const rawSlot = Math.floor(relY / SLOT_HEIGHT_PX);
    return Math.max(0, Math.min(TOTAL_SLOTS - 1, rawSlot));
  }, []);

  const isDragging = dragState !== null;

  useEffect(() => {
    if (!isDragging) return;

    function handlePointerMove(e: PointerEvent) {
      const prev = dragStateRef.current;
      if (!prev) return;
      const nextSlot = slotIndexFromClientY(prev.dayOfWeek, e.clientY);
      if (nextSlot === prev.currentSlot) return;
      const next = { ...prev, currentSlot: nextSlot };
      dragStateRef.current = next;
      setDragState(next);
    }

    function handlePointerUp() {
      const current = dragStateRef.current;
      dragStateRef.current = null;
      setDragState(null);
      if (!current) return;

      const startSlot = Math.min(current.anchorSlot, current.currentSlot);
      const endSlot = Math.max(current.anchorSlot, current.currentSlot) + 1;
      const startMinute = GRID_START_MINUTE + startSlot * SLOT_STEP_MINUTES;
      const endMinute = GRID_START_MINUTE + endSlot * SLOT_STEP_MINUTES;

      const newBlock: AvailabilityBlock = {
        id: `${current.dayOfWeek}-${startMinute}-${endMinute}`,
        dayOfWeek: current.dayOfWeek,
        startMinute,
        endMinute,
      };
      const merged = normalizeAvailabilityBlocks([...blocksRef.current, newBlock]);
      emitBlocks(merged);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isDragging, emitBlocks, slotIndexFromClientY]);

  function handleColumnPointerDown(e: React.PointerEvent<HTMLDivElement>, dayOfWeek: number) {
    if (disabled) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setSelectedBlockId(null);
    setSelectedBooking(null);
    const slot = slotIndexFromClientY(dayOfWeek, e.clientY);
    const nextDrag: DragSelectionState = {
      dayOfWeek,
      anchorSlot: slot,
      currentSlot: slot,
    };
    dragStateRef.current = nextDrag;
    setDragState(nextDrag);
  }

  function handleRemoveBlock(blockId: string) {
    if (disabled) return;
    const next = blocks.filter((b) => b.id !== blockId);
    if (selectedBlockId === blockId) {
      setSelectedBlockId(null);
    }
    emitBlocks(next);
  }

  function handleApplyEdit() {
    if (disabled || !selectedBlock) return;
    if (editEndMin <= editStartMin) return;
    const remaining = blocks.filter((b) => b.id !== selectedBlock.id);
    const updated: AvailabilityBlock = {
      id: `${editDay}-${editStartMin}-${editEndMin}`,
      dayOfWeek: editDay,
      startMinute: editStartMin,
      endMinute: editEndMin,
    };
    const merged = normalizeAvailabilityBlocks([...remaining, updated]);
    emitBlocks(merged);
    setSelectedBlockId(null);
  }

  function handleQuickAdd() {
    if (disabled) return;
    if (quickEndMin <= quickStartMin) return;
    const added: AvailabilityBlock = {
      id: `${quickDay}-${quickStartMin}-${quickEndMin}`,
      dayOfWeek: quickDay,
      startMinute: quickStartMin,
      endMinute: quickEndMin,
    };
    emitBlocks([...blocks, added]);
  }

  function applyPreset(days: number[], startMin: number, endMin: number) {
    if (disabled) return;
    setSelectedBlockId(null);
    setSelectedBooking(null);
    const additions: AvailabilityBlock[] = days.map((d) => ({
      id: `${d}-${startMin}-${endMin}`,
      dayOfWeek: d,
      startMinute: startMin,
      endMinute: endMin,
    }));
    emitBlocks([...blocks, ...additions]);
  }

  function handleClearAll() {
    if (disabled) return;
    setSelectedBlockId(null);
    setSelectedBooking(null);
    emitBlocks([]);
  }

  const overlappingBookingsForEditor = useMemo(() => {
    if (!selectedBlock) return [];
    return bookingOverlays.filter(
      (o) =>
        o.dayOfWeek === editDay &&
        o.startMinute < editEndMin &&
        editStartMin < o.endMinute,
    );
  }, [bookingOverlays, editDay, editEndMin, editStartMin, selectedBlock]);

  const gridHeightPx = TOTAL_SLOTS * SLOT_HEIGHT_PX;

  return (
    <div className="cmt-avail-cal" aria-label="주간 수업 가능 시간 캘린더">
      <style>{`
        .cmt-avail-cal {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .cmt-avail-cal__toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 12px 14px;
          background: var(--bg-ivory);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-md);
        }
        .cmt-avail-cal__presets {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .cmt-avail-cal__preset-btn {
          appearance: none;
          border: 1px solid var(--border-strong);
          background: var(--bg-surface);
          color: var(--charcoal-deep);
          font-size: 0.78rem;
          font-weight: 700;
          padding: 6px 11px;
          border-radius: var(--radius-full);
          cursor: pointer;
          transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
        }
        .cmt-avail-cal__preset-btn:hover:not(:disabled) {
          background: var(--soft-lime);
          border-color: var(--primary-olive);
        }
        .cmt-avail-cal__preset-btn--danger {
          color: var(--tone-critical-text);
          border-color: var(--tone-critical-border);
        }
        .cmt-avail-cal__preset-btn--danger:hover:not(:disabled) {
          background: var(--tone-critical-bg);
          border-color: var(--tone-critical-border);
        }
        .cmt-avail-cal__preset-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .cmt-avail-cal__legend {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px;
          font-size: 0.76rem;
          font-weight: 700;
          color: var(--text-muted);
        }
        .cmt-avail-cal__legend-item {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .cmt-avail-cal__legend-swatch {
          width: 12px;
          height: 12px;
          border-radius: 4px;
          display: inline-block;
        }
        .cmt-avail-cal__quickadd {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          background: var(--bg-surface);
          border: 1px solid var(--border-subtle);
          border-radius: var(--radius-md);
          font-size: 0.82rem;
        }
        .cmt-avail-cal__select {
          padding: 6px 10px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-input);
          background: var(--bg-surface);
          color: var(--text-main);
          font-size: 0.82rem;
          font-weight: 600;
        }
        .cmt-avail-cal__mobile-tabs {
          display: none;
          gap: 6px;
          background: var(--bg-ivory);
          padding: 6px;
          border-radius: var(--radius-full);
          overflow-x: auto;
        }
        .cmt-avail-cal__mobile-tab {
          flex: 1;
          min-width: 40px;
          border: none;
          background: transparent;
          color: var(--charcoal-deep);
          padding: 8px 4px;
          border-radius: var(--radius-full);
          font-size: 0.84rem;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 3px;
        }
        .cmt-avail-cal__mobile-tab[aria-selected="true"] {
          background: var(--charcoal-deep);
          color: var(--electric-chartreuse);
        }
        .cmt-avail-cal__shell {
          position: relative;
          border: 1px solid var(--border-strong);
          border-radius: var(--radius-lg);
          background: var(--bg-surface);
          box-shadow: var(--shadow-xs);
          overflow: hidden;
        }
        .cmt-avail-cal__header-row {
          display: grid;
          grid-template-columns: 58px repeat(7, minmax(0, 1fr));
          border-bottom: 1px solid var(--border-strong);
          background: var(--bg-ivory);
          position: sticky;
          top: 0;
          z-index: 5;
        }
        .cmt-avail-cal__corner {
          padding: 10px 6px;
          font-size: 0.72rem;
          font-weight: 700;
          color: var(--text-muted);
          text-align: center;
          border-right: 1px solid var(--border-subtle);
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .cmt-avail-cal__day-header {
          padding: 10px 6px;
          text-align: center;
          border-right: 1px solid var(--border-subtle);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
        }
        .cmt-avail-cal__day-header:last-child {
          border-right: none;
        }
        .cmt-avail-cal__scroll-body {
          max-height: 620px;
          overflow-y: auto;
          overflow-x: hidden;
          position: relative;
        }
        .cmt-avail-cal__grid {
          display: grid;
          grid-template-columns: 58px repeat(7, minmax(0, 1fr));
          position: relative;
        }
        .cmt-avail-cal__time-axis {
          position: relative;
          border-right: 1px solid var(--border-subtle);
          background: var(--bg-cream);
          user-select: none;
        }
        .cmt-avail-cal__time-label {
          position: absolute;
          left: 0;
          right: 6px;
          text-align: right;
          font-size: 0.7rem;
          font-weight: 600;
          color: var(--text-muted);
          transform: translateY(-50%);
          font-variant-numeric: tabular-nums;
          pointer-events: none;
        }
        .cmt-avail-cal__day-col {
          position: relative;
          border-right: 1px solid var(--border-subtle);
          cursor: crosshair;
          user-select: none;
          touch-action: none;
          background: var(--bg-surface);
        }
        .cmt-avail-cal__day-col:last-child {
          border-right: none;
        }
        .cmt-avail-cal__day-col[data-weekend="true"] {
          background: #fcfbf8;
        }
        .cmt-avail-cal__hour-line {
          position: absolute;
          left: 0;
          right: 0;
          border-top: 1px solid var(--border-subtle);
          pointer-events: none;
        }
        .cmt-avail-cal__half-line {
          position: absolute;
          left: 0;
          right: 0;
          border-top: 1px dashed rgba(18, 19, 22, 0.06);
          pointer-events: none;
        }
        .cmt-avail-cal__block {
          position: absolute;
          left: 4px;
          right: 4px;
          border-radius: 8px;
          background: rgba(210, 248, 36, 0.42);
          border: 1.5px solid var(--primary-olive);
          color: var(--charcoal-deep);
          padding: 4px 7px;
          z-index: 2;
          cursor: pointer;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          transition: box-shadow 0.12s ease, background 0.12s ease;
          box-shadow: 0 2px 6px rgba(86, 101, 0, 0.12);
        }
        .cmt-avail-cal__block:hover {
          background: rgba(210, 248, 36, 0.65);
          box-shadow: 0 4px 12px rgba(86, 101, 0, 0.22);
        }
        .cmt-avail-cal__block--selected {
          background: var(--electric-chartreuse);
          border-color: var(--charcoal-deep);
          box-shadow: 0 0 0 2px rgba(18, 19, 22, 0.25);
          z-index: 4;
        }
        .cmt-avail-cal__block-remove {
          position: absolute;
          top: 3px;
          right: 4px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          border: none;
          background: rgba(18, 19, 22, 0.14);
          color: var(--charcoal-deep);
          font-size: 0.72rem;
          font-weight: 800;
          line-height: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          opacity: 0;
          transition: opacity 0.12s ease, background 0.12s ease;
        }
        .cmt-avail-cal__block:hover .cmt-avail-cal__block-remove,
        .cmt-avail-cal__block--selected .cmt-avail-cal__block-remove,
        .cmt-avail-cal__block:focus-within .cmt-avail-cal__block-remove {
          opacity: 1;
        }
        .cmt-avail-cal__block-remove:hover {
          background: var(--charcoal-deep);
          color: var(--electric-chartreuse);
        }
        .cmt-avail-cal__drag-preview {
          position: absolute;
          left: 4px;
          right: 4px;
          border-radius: 8px;
          background: rgba(210, 248, 36, 0.75);
          border: 2px dashed var(--charcoal-deep);
          color: var(--charcoal-deep);
          padding: 4px 7px;
          z-index: 6;
          pointer-events: none;
          font-size: 0.74rem;
          font-weight: 800;
          box-shadow: var(--shadow-sm);
        }
        .cmt-avail-cal__booking {
          position: absolute;
          left: 10px;
          right: 4px;
          border-radius: 8px;
          padding: 4px 7px;
          z-index: 3;
          cursor: pointer;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          gap: 1px;
          box-shadow: 0 3px 10px rgba(18, 19, 22, 0.18);
        }
        .cmt-avail-cal__booking--confirmed {
          background: repeating-linear-gradient(
            -45deg,
            rgba(18, 19, 22, 0.92),
            rgba(18, 19, 22, 0.92) 7px,
            rgba(42, 45, 50, 0.94) 7px,
            rgba(42, 45, 50, 0.94) 14px
          );
          color: var(--text-on-dark);
          border: 1.5px solid var(--charcoal-deep);
        }
        .cmt-avail-cal__booking--pending {
          background: var(--tone-warning-bg);
          color: var(--tone-warning-text);
          border: 1.5px solid #d97706;
        }
        .cmt-avail-cal__inspector {
          padding: 14px 16px;
          border-radius: var(--radius-md);
          border: 1px solid var(--charcoal-deep);
          background: var(--bg-surface);
          box-shadow: var(--shadow-md);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        @media (max-width: 767px) {
          .cmt-avail-cal__mobile-tabs {
            display: flex;
          }
          .cmt-avail-cal__header-row {
            grid-template-columns: 50px minmax(0, 1fr);
          }
          .cmt-avail-cal__grid {
            grid-template-columns: 50px minmax(0, 1fr);
          }
          .cmt-avail-cal__day-header:not([data-mobile-active="true"]),
          .cmt-avail-cal__day-col:not([data-mobile-active="true"]) {
            display: none;
          }
          .cmt-avail-cal__block-remove {
            opacity: 1;
          }
        }
      `}</style>

      {/* Preset & Legend Toolbar */}
      <div className="cmt-avail-cal__toolbar">
        <div className="cmt-avail-cal__presets" role="group" aria-label="빠른 시간 프리셋">
          <button
            type="button"
            className="cmt-avail-cal__preset-btn"
            disabled={disabled}
            onClick={() => applyPreset([1, 2, 3, 4, 5], 19 * 60, 22 * 60)}
          >
            + 평일 저녁 (19:00~22:00)
          </button>
          <button
            type="button"
            className="cmt-avail-cal__preset-btn"
            disabled={disabled}
            onClick={() => applyPreset([6, 0], 13 * 60, 18 * 60)}
          >
            + 주말 오후 (13:00~18:00)
          </button>
          <button
            type="button"
            className="cmt-avail-cal__preset-btn"
            disabled={disabled}
            onClick={() => applyPreset([1, 2, 3, 4, 5], 9 * 60, 12 * 60)}
          >
            + 평일 오전 (09:00~12:00)
          </button>
          <button
            type="button"
            className="cmt-avail-cal__preset-btn cmt-avail-cal__preset-btn--danger"
            disabled={disabled || blocks.length === 0}
            onClick={handleClearAll}
          >
            전체 초기화
          </button>
        </div>

        <div className="cmt-avail-cal__legend">
          <span className="cmt-avail-cal__legend-item">
            <span
              className="cmt-avail-cal__legend-swatch"
              style={{
                background: "rgba(210, 248, 36, 0.6)",
                border: "1.5px solid var(--primary-olive)",
              }}
            />
            수업 가능 시간
          </span>
          <span className="cmt-avail-cal__legend-item">
            <span
              className="cmt-avail-cal__legend-swatch"
              style={{
                background: "var(--charcoal-deep)",
                border: "1.5px solid var(--charcoal-deep)",
              }}
            />
            확정 예약 (읽기 전용)
          </span>
          <span className="cmt-avail-cal__legend-item">
            <span
              className="cmt-avail-cal__legend-swatch"
              style={{
                background: "var(--tone-warning-bg)",
                border: "1.5px solid #d97706",
              }}
            />
            결제 대기 예약
          </span>
        </div>
      </div>

      {/* Accessible Keyboard Quick-Add Row */}
      <div className="cmt-avail-cal__quickadd">
        <span style={{ fontWeight: 800, color: "var(--charcoal-deep)" }}>빠른 추가</span>
        <select
          aria-label="추가할 요일"
          className="cmt-avail-cal__select"
          value={quickDay}
          disabled={disabled}
          onChange={(e) => setQuickDay(Number(e.target.value))}
        >
          {WEEKDAYS.map((d) => (
            <option key={d.dayOfWeek} value={d.dayOfWeek}>
              {d.label}
            </option>
          ))}
        </select>
        <select
          aria-label="시작 시간"
          className="cmt-avail-cal__select"
          value={quickStartMin}
          disabled={disabled}
          onChange={(e) => {
            const nextStart = Number(e.target.value);
            setQuickStartMin(nextStart);
            if (quickEndMin <= nextStart) {
              setQuickEndMin(Math.min(GRID_END_MINUTE, nextStart + SLOT_STEP_MINUTES));
            }
          }}
        >
          {TIME_OPTIONS_START.map((m) => (
            <option key={m} value={m}>
              {formatMinutesToHHmm(m)}
            </option>
          ))}
        </select>
        <span style={{ color: "var(--text-muted)", fontWeight: 700 }}>~</span>
        <select
          aria-label="종료 시간"
          className="cmt-avail-cal__select"
          value={quickEndMin}
          disabled={disabled}
          onChange={(e) => setQuickEndMin(Number(e.target.value))}
        >
          {TIME_OPTIONS_END.filter((m) => m > quickStartMin).map((m) => (
            <option key={m} value={m}>
              {formatMinutesToHHmm(m)}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || quickEndMin <= quickStartMin}
          onClick={handleQuickAdd}
        >
          블록 추가
        </Button>
        <span style={{ marginLeft: "auto", fontSize: "0.76rem", color: "var(--text-muted)" }}>
          그리드에서 드래그하거나 클릭해도 바로 추가됩니다
        </span>
      </div>

      {/* Mobile Weekday Tabs (< 768px) */}
      <div className="cmt-avail-cal__mobile-tabs" role="tablist" aria-label="요일 선택">
        {WEEKDAYS.map((d) => {
          const isSelected = mobileDay === d.dayOfWeek;
          const hasAvail = blocks.some((b) => b.dayOfWeek === d.dayOfWeek);
          const hasBooking = bookingOverlays.some((b) => b.dayOfWeek === d.dayOfWeek);
          return (
            <button
              key={d.dayOfWeek}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className="cmt-avail-cal__mobile-tab"
              onClick={() => setMobileDay(d.dayOfWeek)}
            >
              <span>{d.short}</span>
              <span style={{ display: "flex", gap: "3px", height: "5px" }}>
                {hasAvail && (
                  <span
                    style={{
                      width: "5px",
                      height: "5px",
                      borderRadius: "50%",
                      background: isSelected ? "var(--electric-chartreuse)" : "var(--primary-olive)",
                    }}
                  />
                )}
                {hasBooking && (
                  <span
                    style={{
                      width: "5px",
                      height: "5px",
                      borderRadius: "50%",
                      background: isSelected ? "#fbbf24" : "#d97706",
                    }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Block Inline Editor Panel */}
      {selectedBlock && (
        <div
          className="cmt-avail-cal__inspector"
          role="dialog"
          aria-label="선택한 가능 시간 블록 편집"
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  background: "var(--electric-chartreuse)",
                  border: "1px solid var(--charcoal-deep)",
                }}
              />
              <strong style={{ fontSize: "0.92rem", color: "var(--charcoal-deep)" }}>
                시간 블록 수정
              </strong>
              <span style={{ fontSize: "0.8rem", color: "var(--primary-olive)", fontWeight: 700 }}>
                ({formatDurationLabel(Math.max(0, editEndMin - editStartMin))})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBlockId(null)}
              style={{
                border: "none",
                background: "transparent",
                color: "var(--text-muted)",
                fontSize: "0.82rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              닫기 ✕
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <select
              aria-label="블록 요일 변경"
              className="cmt-avail-cal__select"
              value={editDay}
              disabled={disabled}
              onChange={(e) => setEditDay(Number(e.target.value))}
            >
              {WEEKDAYS.map((d) => (
                <option key={d.dayOfWeek} value={d.dayOfWeek}>
                  {d.label}
                </option>
              ))}
            </select>

            <select
              aria-label="블록 시작 시간 변경"
              className="cmt-avail-cal__select"
              value={editStartMin}
              disabled={disabled}
              onChange={(e) => {
                const nextStart = Number(e.target.value);
                setEditStartMin(nextStart);
                if (editEndMin <= nextStart) {
                  setEditEndMin(Math.min(GRID_END_MINUTE, nextStart + SLOT_STEP_MINUTES));
                }
              }}
            >
              {TIME_OPTIONS_START.map((m) => (
                <option key={m} value={m}>
                  {formatMinutesToHHmm(m)}
                </option>
              ))}
            </select>

            <span style={{ fontWeight: 700, color: "var(--text-muted)" }}>~</span>

            <select
              aria-label="블록 종료 시간 변경"
              className="cmt-avail-cal__select"
              value={editEndMin}
              disabled={disabled}
              onChange={(e) => setEditEndMin(Number(e.target.value))}
            >
              {TIME_OPTIONS_END.filter((m) => m > editStartMin).map((m) => (
                <option key={m} value={m}>
                  {formatMinutesToHHmm(m)}
                </option>
              ))}
            </select>

            <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={disabled}
                onClick={() => handleRemoveBlock(selectedBlock.id)}
              >
                블록 삭제
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={disabled || editEndMin <= editStartMin}
                onClick={handleApplyEdit}
              >
                적용하기
              </Button>
            </div>
          </div>

          {overlappingBookingsForEditor.length > 0 && (
            <div className="cmt-notice cmt-notice--warning" style={{ margin: 0, padding: "8px 12px", fontSize: "0.8rem" }}>
              이 시간대에 {overlappingBookingsForEditor.length}건의 예약(
              {overlappingBookingsForEditor.map((o) => o.rawTimeLabel).join(", ")})이 있습니다. 예약 시간대는 중복 신청이 자동 차단됩니다.
            </div>
          )}
        </div>
      )}

      {/* Selected Read-only Booking Popover */}
      {selectedBooking && (
        <div
          className="cmt-avail-cal__inspector"
          role="status"
          aria-label="예약 일정 상세"
          style={{ borderColor: "var(--primary-olive)", background: "var(--bg-ivory)" }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  background:
                    selectedBooking.booking.status === "confirmed"
                      ? "var(--charcoal-deep)"
                      : "var(--tone-warning-bg)",
                  color:
                    selectedBooking.booking.status === "confirmed"
                      ? "var(--electric-chartreuse)"
                      : "var(--tone-warning-text)",
                }}
              >
                {selectedBooking.booking.status === "confirmed" ? "확정 예약" : "결제 대기 예약"}
              </span>
              <strong style={{ fontSize: "0.92rem", color: "var(--charcoal-deep)" }}>
                {WEEKDAYS.find((d) => d.dayOfWeek === selectedBooking.dayOfWeek)?.label}{" "}
                {selectedBooking.rawTimeLabel}
              </strong>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBooking(null)}
              style={{
                border: "none",
                background: "transparent",
                color: "var(--text-muted)",
                fontSize: "0.82rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              닫기 ✕
            </button>
          </div>
          <div style={{ fontSize: "0.84rem", color: "var(--charcoal-deep)" }}>
            <strong>수업 목표:</strong> {selectedBooking.booking.learningGoal || "1:1 전공 튜터링"} ·{" "}
            <span style={{ color: "var(--text-muted)" }}>{selectedBooking.booking.location}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--text-muted)" }}>
            <span>확정·대기 예약 일정은 캘린더에서 수정할 수 없는 읽기 전용 블록입니다.</span>
            <Link href="/schedule" style={{ fontWeight: 700, color: "var(--primary-olive)", textDecoration: "underline" }}>
              일정 관리로 이동
            </Link>
          </div>
        </div>
      )}

      {/* Notion-style Interactive Weekly Time Grid */}
      <div className="cmt-avail-cal__shell">
        <div className="cmt-avail-cal__header-row">
          <div className="cmt-avail-cal__corner">GMT+9</div>
          {WEEKDAYS.map((d) => {
            const dayTotalMins = blocks
              .filter((b) => b.dayOfWeek === d.dayOfWeek)
              .reduce((sum, b) => sum + (b.endMinute - b.startMinute), 0);
            const isMobileActive = mobileDay === d.dayOfWeek;
            return (
              <div
                key={d.dayOfWeek}
                className="cmt-avail-cal__day-header"
                data-mobile-active={isMobileActive ? "true" : "false"}
              >
                <span style={{ fontSize: "0.86rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                  {d.short}
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    color: dayTotalMins > 0 ? "var(--primary-olive)" : "var(--text-dim)",
                  }}
                >
                  {dayTotalMins > 0 ? formatDurationLabel(dayTotalMins) : "미등록"}
                </span>
              </div>
            );
          })}
        </div>

        <div className="cmt-avail-cal__scroll-body">
          <div className="cmt-avail-cal__grid" style={{ height: `${gridHeightPx}px` }}>
            {/* Time Axis */}
            <div className="cmt-avail-cal__time-axis" style={{ height: `${gridHeightPx}px` }}>
              {HOUR_LABELS.map((hour) => {
                const offsetSlots = ((hour * 60 - GRID_START_MINUTE) / SLOT_STEP_MINUTES);
                const topPx = offsetSlots * SLOT_HEIGHT_PX;
                if (hour === 7 || hour === 24) return null;
                return (
                  <div
                    key={hour}
                    className="cmt-avail-cal__time-label"
                    style={{ top: `${topPx}px` }}
                  >
                    {`${pad2(hour)}:00`}
                  </div>
                );
              })}
            </div>

            {/* 7 Weekday Columns */}
            {WEEKDAYS.map((d) => {
              const isWeekend = d.dayOfWeek === 0 || d.dayOfWeek === 6;
              const isMobileActive = mobileDay === d.dayOfWeek;
              const dayBlocks = blocks.filter((b) => b.dayOfWeek === d.dayOfWeek);
              const dayBookings = bookingOverlays.filter((b) => b.dayOfWeek === d.dayOfWeek);

              const activePreview =
                dragState && dragState.dayOfWeek === d.dayOfWeek
                  ? {
                      startSlot: Math.min(dragState.anchorSlot, dragState.currentSlot),
                      endSlot: Math.max(dragState.anchorSlot, dragState.currentSlot) + 1,
                    }
                  : null;

              return (
                <div
                  key={d.dayOfWeek}
                  ref={(el) => {
                    if (el) columnRefs.current.set(d.dayOfWeek, el);
                    else columnRefs.current.delete(d.dayOfWeek);
                  }}
                  role="gridcell"
                  aria-label={`${d.label} 시간표`}
                  data-day={d.dayOfWeek}
                  data-weekend={isWeekend ? "true" : "false"}
                  data-mobile-active={isMobileActive ? "true" : "false"}
                  className="cmt-avail-cal__day-col"
                  style={{ height: `${gridHeightPx}px` }}
                  onPointerDown={(e) => handleColumnPointerDown(e, d.dayOfWeek)}
                >
                  {/* Grid lines (hour solid + half-hour dashed) */}
                  {Array.from({ length: TOTAL_SLOTS }, (_, slotIdx) => {
                    const topPx = slotIdx * SLOT_HEIGHT_PX;
                    const isHour = slotIdx % 2 === 0;
                    if (slotIdx === 0) return null;
                    return (
                      <div
                        key={slotIdx}
                        className={isHour ? "cmt-avail-cal__hour-line" : "cmt-avail-cal__half-line"}
                        style={{ top: `${topPx}px` }}
                      />
                    );
                  })}

                  {/* Existing Availability Blocks */}
                  {dayBlocks.map((block) => {
                    const topPx =
                      ((block.startMinute - GRID_START_MINUTE) / SLOT_STEP_MINUTES) *
                      SLOT_HEIGHT_PX;
                    const heightPx = Math.max(
                      SLOT_HEIGHT_PX - 2,
                      ((block.endMinute - block.startMinute) / SLOT_STEP_MINUTES) *
                        SLOT_HEIGHT_PX -
                        2,
                    );
                    const isSelected = selectedBlockId === block.id;
                    const durationMins = block.endMinute - block.startMinute;
                    const isCompact = durationMins <= 30;

                    return (
                      <div
                        key={block.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${d.label} ${formatMinutesToHHmm(block.startMinute)}부터 ${formatMinutesToHHmm(block.endMinute)}까지 가능 시간 편집`}
                        className={`cmt-avail-cal__block ${isSelected ? "cmt-avail-cal__block--selected" : ""}`}
                        style={{
                          top: `${topPx + 1}px`,
                          height: `${heightPx}px`,
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBooking(null);
                          setSelectedBlockId(isSelected ? null : block.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            setSelectedBooking(null);
                            setSelectedBlockId(isSelected ? null : block.id);
                          }
                        }}
                      >
                        <div
                          style={{
                            fontSize: isCompact ? "0.7rem" : "0.74rem",
                            fontWeight: 800,
                            lineHeight: 1.2,
                            paddingRight: "18px",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {formatMinutesToHHmm(block.startMinute)}~{formatMinutesToHHmm(block.endMinute)}
                        </div>
                        {!isCompact && (
                          <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--primary-olive)", marginTop: "2px" }}>
                            가능 · {formatDurationLabel(durationMins)}
                          </div>
                        )}
                        <button
                          type="button"
                          aria-label={`${d.label} ${formatMinutesToHHmm(block.startMinute)}~${formatMinutesToHHmm(block.endMinute)} 블록 삭제`}
                          className="cmt-avail-cal__block-remove"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveBlock(block.id);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}

                  {/* Confirmed / Pending Booking Overlays (Read-Only) */}
                  {dayBookings.map((overlay) => {
                    const topPx =
                      ((overlay.startMinute - GRID_START_MINUTE) / SLOT_STEP_MINUTES) *
                      SLOT_HEIGHT_PX;
                    const heightPx = Math.max(
                      SLOT_HEIGHT_PX - 2,
                      ((overlay.endMinute - overlay.startMinute) / SLOT_STEP_MINUTES) *
                        SLOT_HEIGHT_PX -
                        2,
                    );
                    const isConfirmed = overlay.booking.status === "confirmed";
                    const isCompact = overlay.endMinute - overlay.startMinute <= 30;

                    return (
                      <div
                        key={overlay.id}
                        role="button"
                        tabIndex={0}
                        title={`${isConfirmed ? "확정 예약" : "결제 대기"} · ${overlay.rawTimeLabel} · ${overlay.booking.learningGoal}`}
                        className={`cmt-avail-cal__booking ${
                          isConfirmed
                            ? "cmt-avail-cal__booking--confirmed"
                            : "cmt-avail-cal__booking--pending"
                        }`}
                        style={{
                          top: `${topPx + 1}px`,
                          height: `${heightPx}px`,
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBlockId(null);
                          setSelectedBooking(overlay);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            setSelectedBlockId(null);
                            setSelectedBooking(overlay);
                          }
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 800,
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          <span
                            style={{
                              color: isConfirmed ? "var(--electric-chartreuse)" : "inherit",
                            }}
                          >
                            {isConfirmed ? "확정 예약" : "결제 대기"}
                          </span>
                          <span>{overlay.rawTimeLabel}</span>
                        </div>
                        {!isCompact && (
                          <div
                            style={{
                              fontSize: "0.68rem",
                              opacity: 0.88,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {overlay.booking.learningGoal || "1:1 전공 튜터링"}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Live Drag Selection Highlight */}
                  {activePreview && (
                    <div
                      className="cmt-avail-cal__drag-preview"
                      style={{
                        top: `${activePreview.startSlot * SLOT_HEIGHT_PX + 1}px`,
                        height: `${(activePreview.endSlot - activePreview.startSlot) * SLOT_HEIGHT_PX - 2}px`,
                      }}
                    >
                      {formatMinutesToHHmm(
                        GRID_START_MINUTE + activePreview.startSlot * SLOT_STEP_MINUTES,
                      )}
                      ~
                      {formatMinutesToHHmm(
                        GRID_START_MINUTE + activePreview.endSlot * SLOT_STEP_MINUTES,
                      )}{" "}
                      (
                      {formatDurationLabel(
                        (activePreview.endSlot - activePreview.startSlot) * SLOT_STEP_MINUTES,
                      )}
                      )
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function sortWeekdayIndex(dayOfWeek: number): number {
  return DAY_ORDER_INDEX.get(dayOfWeek) ?? 99;
}
