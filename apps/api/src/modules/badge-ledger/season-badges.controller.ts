import { Controller, Get, Param } from "@nestjs/common";
import { BadgeLedgerService } from "./ledger/badge-ledger.service";
import type { SeasonBadgeListResponse, SeasonSummaryResponse } from "./ledger/badge-ledger.types";

/**
 * 시즌 배지 공개 조회 컨트롤러 (security: []).
 * 지갑 주소·토큰 ID·정책 문서 원문·PII를 절대 노출하지 않는다.
 */
@Controller()
export class SeasonBadgesController {
  constructor(private readonly badgeLedger: BadgeLedgerService) {}

  @Get("seasons/current")
  getCurrentSeason(): SeasonSummaryResponse {
    return this.badgeLedger.getCurrentSeasonSummary();
  }

  @Get("tutors/:id/season-badges")
  getTutorSeasonBadges(@Param("id") tutorId: string): SeasonBadgeListResponse {
    return this.badgeLedger.getTutorPublicBadges(tutorId);
  }
}
