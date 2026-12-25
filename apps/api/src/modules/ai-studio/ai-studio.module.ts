import { Module } from "@nestjs/common";
import { AI_PROVIDER } from "../../common/ports/ai-provider.port";
import { PDF_RENDERER } from "../../common/ports/pdf-renderer.port";
import { CourseModule } from "../course/course.module";
import { TEXTBOOK_PDF_GENERATOR } from "../curriculum-ai/textbook-pdf.port";
import { MatchingModule } from "../matching/matching.module";
import { ReferenceModule } from "../reference/reference.module";
import { SubscriptionModule } from "../subscription/subscription.module";
import { AiUsageController } from "./ai-usage.controller";
import { DemandInsightsController } from "./demand/demand-insights.controller";
import { DemandInsightsService } from "./demand/demand-insights.service";
import { RoutingAiProvider } from "./providers/routing-ai.provider";
import { AiQuotaService } from "./quota/ai-quota.service";
import { AiUsageRepository } from "./quota/ai-usage.repository";
import { TextbookExportRepository } from "./textbook/textbook-export.repository";
import { TextbookPdfController } from "./textbook/textbook-pdf.controller";
import { TextbookPdfService } from "./textbook/textbook-pdf.service";
import { TextbookQcService } from "./textbook/textbook-qc.service";
import { TypstPdfRenderer } from "./textbook/typst-pdf.renderer";

/**
 * V4 AI 스튜디오 모듈 (W2-E):
 * - AiProviderPort (disabled 기본 · stub · gemini 코드만)
 * - AI 쿼터·사용량 계측 + GET /tutor/ai-usage
 * - 교재 PDF 파이프라인 (QC 게이트 · Typst 렌더러 · 상태 조회 · 다운로드)
 * - AI① 수요 인사이트 (GET /tutor/demand-insights)
 */
@Module({
  imports: [CourseModule, MatchingModule, ReferenceModule, SubscriptionModule],
  controllers: [AiUsageController, DemandInsightsController, TextbookPdfController],
  providers: [
    RoutingAiProvider,
    {
      provide: AI_PROVIDER,
      useExisting: RoutingAiProvider,
    },
    AiUsageRepository,
    AiQuotaService,
    TextbookQcService,
    TypstPdfRenderer,
    {
      provide: PDF_RENDERER,
      useExisting: TypstPdfRenderer,
    },
    TextbookExportRepository,
    TextbookPdfService,
    {
      provide: TEXTBOOK_PDF_GENERATOR,
      useExisting: TextbookPdfService,
    },
    DemandInsightsService,
  ],
  exports: [
    AI_PROVIDER,
    PDF_RENDERER,
    TEXTBOOK_PDF_GENERATOR,
    AiQuotaService,
    TextbookQcService,
    TextbookPdfService,
    DemandInsightsService,
  ],
})
export class AiStudioModule {}
