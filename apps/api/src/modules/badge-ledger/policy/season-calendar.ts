import { DomainError } from "../../../common/errors";
import { toOnChainSeasonId } from "../../../common/ports/season-badge.types";

export interface SeasonDefinition {
  seasonId: string;
  seasonIdOnChain: number;
  label: string;
  startsAt: string;
  endsAt: string;
}

const SEASON_ID_REGEX = /^(\d{4})-(S[12]|W)$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function isValidSeasonId(seasonId: string): boolean {
  return SEASON_ID_REGEX.test(seasonId);
}

/**
 * 학기 시즌 문자열("2027-S1", "2027-S2", "2027-W")을 기간·라벨·온체인 ID로 파싱한다.
 */
export function parseSeasonDefinition(seasonId: string): SeasonDefinition {
  const match = SEASON_ID_REGEX.exec(seasonId);
  if (!match) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `유효하지 않은 시즌 ID입니다(${seasonId}). YYYY-S1, YYYY-S2, YYYY-W 형식이어야 합니다.`,
    );
  }

  const year = Number(match[1]);
  const term = match[2];
  const seasonIdOnChain = toOnChainSeasonId(seasonId);

  if (term === "S1") {
    return {
      seasonId,
      seasonIdOnChain,
      label: `${year}년 1학기 시즌`,
      startsAt: `${year}-03-01T00:00:00.000Z`,
      endsAt: `${year}-08-31T23:59:59.999Z`,
    };
  }
  if (term === "S2") {
    return {
      seasonId,
      seasonIdOnChain,
      label: `${year}년 2학기 시즌`,
      startsAt: `${year}-09-01T00:00:00.000Z`,
      endsAt: `${year}-12-31T23:59:59.999Z`,
    };
  }

  const febLastDay = isLeapYear(year) ? "29" : "28";
  return {
    seasonId,
    seasonIdOnChain,
    label: `${year}년 동계 시즌`,
    startsAt: `${year}-01-01T00:00:00.000Z`,
    endsAt: `${year}-02-${febLastDay}T23:59:59.999Z`,
  };
}

/**
 * 기준 시각(UTC)에 해당하는 현재 학기 시즌을 계산한다.
 * 1~2월: YYYY-W, 3~8월: YYYY-S1, 9~12월: YYYY-S2
 */
export function resolveCurrentSeasonDefinition(now: Date = new Date()): SeasonDefinition {
  const configured = process.env.CURRENT_SEASON_ID?.trim();
  if (configured && isValidSeasonId(configured)) {
    return parseSeasonDefinition(configured);
  }

  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  if (month <= 2) {
    return parseSeasonDefinition(`${year}-W`);
  }
  if (month <= 8) {
    return parseSeasonDefinition(`${year}-S1`);
  }
  return parseSeasonDefinition(`${year}-S2`);
}
