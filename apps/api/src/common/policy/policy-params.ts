import {
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_ROOM_BYTES,
  DEFAULT_SIGNED_URL_TTL_SECONDS,
} from "../ports/object-storage.port";

/**
 * V5.1 정책 파라미터 중앙 레지스트리 (D-V51-7, Part 3 §3.5).
 *
 * 원칙:
 * - local / test 환경에서는 env 미설정 시 제안 기본값(source: "proposed-default")으로 동작한다.
 * - staging / production 환경에서는 필수 제안 파라미터가 하나라도 누락되면 즉시 Error를 던져
 *   미확정 제안값이 운영 상수로 굳어지는 사고를 차단한다.
 * - POLICY_MIN_TOTAL_PRICE_KRW(미정)는 값이 없으면 null이며 강제 코드를 두지 않는다.
 * - 모듈 코드에서 정책 숫자 리터럴을 하드코딩하지 말고 반드시 getPolicyParams()를 경유한다.
 */

export type PolicyParamSource = "env" | "proposed-default" | "unset";

export interface NoShowStrikeStep {
  strike: number;
  action: string;
}

export interface PolicyParamSources {
  checkinMinElapsedMin: PolicyParamSource;
  checkinReminderBeforeMin: PolicyParamSource;
  checkinReminderAfterMin: PolicyParamSource;
  tutorNoShowGraceMin: PolicyParamSource;
  depositRatePercent: PolicyParamSource;
  postConfirmWindowHours: PolicyParamSource;
  disputeGraceHours: PolicyParamSource;
  cancelFreeHoursBefore: PolicyParamSource;
  noShowStrikeLadder: PolicyParamSource;
  repeatPairBookingCapPerSeason: PolicyParamSource;
  minTotalPriceKrw: PolicyParamSource;
  archiveRetentionMonths: PolicyParamSource;
  storageMaxFileBytes: PolicyParamSource;
  storageMaxRoomBytes: PolicyParamSource;
  storageSignedUrlTtlSeconds: PolicyParamSource;
}

export interface PolicyParams {
  appEnv: string;
  source: "env" | "proposed-default";
  sources: PolicyParamSources;
  checkinMinElapsedMin: number;
  checkinReminderBeforeMin: number;
  checkinReminderAfterMin: number;
  tutorNoShowGraceMin: number;
  depositRatePercent: number;
  postConfirmWindowHours: number;
  disputeGraceHours: number;
  cancelFreeHoursBefore: number;
  noShowStrikeLadder: readonly NoShowStrikeStep[];
  repeatPairBookingCapPerSeason: number;
  /** 미정 파라미터: 미설정 시 null (강제 금지) */
  minTotalPriceKrw: number | null;
  /** 미정 파라미터: local/test 기본 6개월(proposed-default), staging/production 미설정 시 null(비활성) */
  archiveRetentionMonths: number | null;
  storageMaxFileBytes: number;
  storageMaxRoomBytes: number;
  storageSignedUrlTtlSeconds: number;
}

const PROPOSED_DEFAULTS = {
  checkinMinElapsedMin: 45,
  checkinReminderBeforeMin: 5,
  checkinReminderAfterMin: 10,
  tutorNoShowGraceMin: 15,
  depositRatePercent: 20,
  postConfirmWindowHours: 24,
  disputeGraceHours: 48,
  cancelFreeHoursBefore: 24,
  repeatPairBookingCapPerSeason: 2,
  archiveRetentionMonths: 6,
  noShowStrikeLadder: Object.freeze<NoShowStrikeStep[]>([
    { strike: 1, action: "warning_public" },
    { strike: 2, action: "restrict_and_demote" },
    { strike: 3, action: "suspend" },
  ]),
} as const;

function isStrictProductionEnv(appEnv: string): boolean {
  return appEnv === "staging" || appEnv === "production";
}

function parsePositiveInt(
  env: NodeJS.ProcessEnv,
  key: string,
  options: { min?: number; max?: number },
): number | undefined {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return undefined;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed)) {
    throw new Error(`Invalid integer for ${key}="${raw}"`);
  }
  if (options.min !== undefined && parsed < options.min) {
    throw new Error(`${key} must be >= ${options.min}, received ${parsed}`);
  }
  if (options.max !== undefined && parsed > options.max) {
    throw new Error(`${key} must be <= ${options.max}, received ${parsed}`);
  }
  return parsed;
}

function parseStrikeLadder(raw: string): NoShowStrikeStep[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid JSON for POLICY_NOSHOW_STRIKE_LADDER");
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("POLICY_NOSHOW_STRIKE_LADDER must be a non-empty JSON array");
  }
  return parsed.map((entry, idx) => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      typeof (entry as Record<string, unknown>).strike !== "number" ||
      !Number.isInteger((entry as Record<string, unknown>).strike) ||
      typeof (entry as Record<string, unknown>).action !== "string" ||
      ((entry as Record<string, unknown>).action as string).trim() === ""
    ) {
      throw new Error(`Invalid entry at POLICY_NOSHOW_STRIKE_LADDER[${idx}]`);
    }
    return {
      strike: (entry as { strike: number }).strike,
      action: (entry as { action: string }).action.trim(),
    };
  });
}

function resolveRequiredProposedInt(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  strict: boolean,
  bounds: { min?: number; max?: number } = { min: 1 },
): { value: number; source: PolicyParamSource } {
  const parsed = parsePositiveInt(env, key, bounds);
  if (parsed !== undefined) {
    return { value: parsed, source: "env" };
  }
  if (strict) {
    throw new Error(`Missing required policy env ${key} in APP_ENV=${env.APP_ENV}`);
  }
  return { value: fallback, source: "proposed-default" };
}

function resolveConfirmedInt(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  bounds: { min?: number; max?: number } = { min: 1 },
): { value: number; source: PolicyParamSource } {
  const parsed = parsePositiveInt(env, key, bounds);
  if (parsed !== undefined) {
    return { value: parsed, source: "env" };
  }
  return { value: fallback, source: "proposed-default" };
}

export function getPolicyParams(env: NodeJS.ProcessEnv = process.env): PolicyParams {
  const appEnv = (env.APP_ENV ?? "local").trim().toLowerCase();
  const strict = isStrictProductionEnv(appEnv);

  const checkinMinElapsedMin = resolveRequiredProposedInt(
    env,
    "POLICY_CHECKIN_MIN_ELAPSED_MIN",
    PROPOSED_DEFAULTS.checkinMinElapsedMin,
    strict,
    { min: 1, max: 600 },
  );
  const checkinReminderBeforeMin = resolveRequiredProposedInt(
    env,
    "POLICY_CHECKIN_REMINDER_BEFORE_MIN",
    PROPOSED_DEFAULTS.checkinReminderBeforeMin,
    strict,
    { min: 0, max: 120 },
  );
  const checkinReminderAfterMin = resolveRequiredProposedInt(
    env,
    "POLICY_CHECKIN_REMINDER_AFTER_MIN",
    PROPOSED_DEFAULTS.checkinReminderAfterMin,
    strict,
    { min: 0, max: 120 },
  );
  const tutorNoShowGraceMin = resolveRequiredProposedInt(
    env,
    "POLICY_TUTOR_NOSHOW_GRACE_MIN",
    PROPOSED_DEFAULTS.tutorNoShowGraceMin,
    strict,
    { min: 1, max: 120 },
  );
  const depositRatePercent = resolveRequiredProposedInt(
    env,
    "POLICY_DEPOSIT_RATE_PERCENT",
    PROPOSED_DEFAULTS.depositRatePercent,
    strict,
    { min: 0, max: 100 },
  );
  const postConfirmWindowHours = resolveRequiredProposedInt(
    env,
    "POLICY_POST_CONFIRM_WINDOW_HOURS",
    PROPOSED_DEFAULTS.postConfirmWindowHours,
    strict,
    { min: 1, max: 168 },
  );
  const disputeGraceHours = resolveRequiredProposedInt(
    env,
    "POLICY_DISPUTE_GRACE_HOURS",
    PROPOSED_DEFAULTS.disputeGraceHours,
    strict,
    { min: 1, max: 168 },
  );
  const cancelFreeHoursBefore = resolveRequiredProposedInt(
    env,
    "POLICY_CANCEL_FREE_HOURS_BEFORE",
    PROPOSED_DEFAULTS.cancelFreeHoursBefore,
    strict,
    { min: 0, max: 168 },
  );
  const repeatPairBookingCapPerSeason = resolveRequiredProposedInt(
    env,
    "POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON",
    PROPOSED_DEFAULTS.repeatPairBookingCapPerSeason,
    strict,
    { min: 1, max: 100 },
  );

  let noShowStrikeLadder: readonly NoShowStrikeStep[];
  let noShowStrikeLadderSource: PolicyParamSource;
  const rawStrikeLadder = env.POLICY_NOSHOW_STRIKE_LADDER;
  if (rawStrikeLadder !== undefined && rawStrikeLadder.trim() !== "") {
    noShowStrikeLadder = parseStrikeLadder(rawStrikeLadder.trim());
    noShowStrikeLadderSource = "env";
  } else if (strict) {
    throw new Error(
      `Missing required policy env POLICY_NOSHOW_STRIKE_LADDER in APP_ENV=${env.APP_ENV}`,
    );
  } else {
    noShowStrikeLadder = PROPOSED_DEFAULTS.noShowStrikeLadder;
    noShowStrikeLadderSource = "proposed-default";
  }

  // 미정 파라미터: 미설정 시 null (강제 금지)
  const parsedMinTotalPrice = parsePositiveInt(env, "POLICY_MIN_TOTAL_PRICE_KRW", { min: 1 });
  const minTotalPriceKrw = parsedMinTotalPrice ?? null;
  const minTotalPriceKrwSource: PolicyParamSource =
    parsedMinTotalPrice !== undefined ? "env" : "unset";

  // 미정 파라미터: local/test는 제안 6개월, staging/production 미설정 시 null(비활성 허용)
  const parsedArchiveRetention = parsePositiveInt(env, "POLICY_ARCHIVE_RETENTION_MONTHS", {
    min: 1,
    max: 120,
  });
  let archiveRetentionMonths: number | null;
  let archiveRetentionMonthsSource: PolicyParamSource;
  if (parsedArchiveRetention !== undefined) {
    archiveRetentionMonths = parsedArchiveRetention;
    archiveRetentionMonthsSource = "env";
  } else if (strict) {
    archiveRetentionMonths = null;
    archiveRetentionMonthsSource = "unset";
  } else {
    archiveRetentionMonths = PROPOSED_DEFAULTS.archiveRetentionMonths;
    archiveRetentionMonthsSource = "proposed-default";
  }

  const storageMaxFileBytes = resolveConfirmedInt(
    env,
    "STORAGE_MAX_FILE_BYTES",
    DEFAULT_MAX_FILE_BYTES,
    { min: 1024 },
  );
  const storageMaxRoomBytes = resolveConfirmedInt(
    env,
    "STORAGE_MAX_ROOM_BYTES",
    DEFAULT_MAX_ROOM_BYTES,
    { min: 1024 },
  );
  const storageSignedUrlTtlSeconds = resolveConfirmedInt(
    env,
    "STORAGE_SIGNED_URL_TTL_SECONDS",
    DEFAULT_SIGNED_URL_TTL_SECONDS,
    { min: 10, max: 3600 },
  );

  const sources: PolicyParamSources = {
    checkinMinElapsedMin: checkinMinElapsedMin.source,
    checkinReminderBeforeMin: checkinReminderBeforeMin.source,
    checkinReminderAfterMin: checkinReminderAfterMin.source,
    tutorNoShowGraceMin: tutorNoShowGraceMin.source,
    depositRatePercent: depositRatePercent.source,
    postConfirmWindowHours: postConfirmWindowHours.source,
    disputeGraceHours: disputeGraceHours.source,
    cancelFreeHoursBefore: cancelFreeHoursBefore.source,
    noShowStrikeLadder: noShowStrikeLadderSource,
    repeatPairBookingCapPerSeason: repeatPairBookingCapPerSeason.source,
    minTotalPriceKrw: minTotalPriceKrwSource,
    archiveRetentionMonths: archiveRetentionMonthsSource,
    storageMaxFileBytes: storageMaxFileBytes.source,
    storageMaxRoomBytes: storageMaxRoomBytes.source,
    storageSignedUrlTtlSeconds: storageSignedUrlTtlSeconds.source,
  };

  const hasProposedDefault = Object.values(sources).includes("proposed-default");

  return {
    appEnv,
    source: hasProposedDefault ? "proposed-default" : "env",
    sources,
    checkinMinElapsedMin: checkinMinElapsedMin.value,
    checkinReminderBeforeMin: checkinReminderBeforeMin.value,
    checkinReminderAfterMin: checkinReminderAfterMin.value,
    tutorNoShowGraceMin: tutorNoShowGraceMin.value,
    depositRatePercent: depositRatePercent.value,
    postConfirmWindowHours: postConfirmWindowHours.value,
    disputeGraceHours: disputeGraceHours.value,
    cancelFreeHoursBefore: cancelFreeHoursBefore.value,
    noShowStrikeLadder,
    repeatPairBookingCapPerSeason: repeatPairBookingCapPerSeason.value,
    minTotalPriceKrw,
    archiveRetentionMonths,
    storageMaxFileBytes: storageMaxFileBytes.value,
    storageMaxRoomBytes: storageMaxRoomBytes.value,
    storageSignedUrlTtlSeconds: storageSignedUrlTtlSeconds.value,
  };
}
