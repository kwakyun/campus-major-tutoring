import { Module } from "@nestjs/common";
import { MERKLE_ANCHOR } from "../../common/ports/merkle-anchor.port";
import { SBT_ISSUER } from "../../common/ports/sbt-issuer.port";
import { AdminModule } from "../admin/admin.module";
import { BookingModule } from "../booking/booking.module";
import { ReviewsModule } from "../reviews/reviews.module";
import { AdminSeasonsController } from "./admin-seasons.controller";
import { DisabledSbtIssuer } from "./anchor/disabled-sbt-issuer.adapter";
import { SeasonMerkleAnchorAdapter } from "./anchor/merkle-anchor.adapter";
import { BadgeLedgerRepository } from "./ledger/badge-ledger.repository";
import { BadgeLedgerService } from "./ledger/badge-ledger.service";
import { SeasonBadgesController } from "./season-badges.controller";

/**
 * V4 시즌 배지 원장 모듈 (W2-F).
 * - 오프체인 시즌 집계·스냅샷·어뷰징 가드·shadow 모드(30명 임계)
 * - PII 0 머클 트리 및 Base Sepolia(84532) 앵커 포트 어댑터(기본 off)
 * - 공개 조회 API 및 ops.badge_admin 분리 운영자 API
 */
@Module({
  imports: [AdminModule, BookingModule, ReviewsModule],
  controllers: [SeasonBadgesController, AdminSeasonsController],
  providers: [
    BadgeLedgerRepository,
    {
      provide: SeasonMerkleAnchorAdapter,
      useFactory: () => new SeasonMerkleAnchorAdapter(),
    },
    {
      provide: MERKLE_ANCHOR,
      useExisting: SeasonMerkleAnchorAdapter,
    },
    DisabledSbtIssuer,
    {
      provide: SBT_ISSUER,
      useExisting: DisabledSbtIssuer,
    },
    BadgeLedgerService,
  ],
  exports: [BadgeLedgerService, MERKLE_ANCHOR, SBT_ISSUER],
})
export class BadgeLedgerModule {}
