import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { CurrentUser } from "../../auth/current-user.decorator";
import { SessionGuard } from "../../auth/session.guard";
import { SessionUser } from "../../auth/session-user";
import type { TextbookExportView } from "./textbook-export.repository";
import { CreateTextbookPdfInput, TextbookPdfService } from "./textbook-pdf.service";

/**
 * Pro 튜터용 커리큘럼 기반 AI PDF 교재 생성·상태 조회·다운로드 컨트롤러.
 * - POST /tutor/courses/:id/textbook-pdf (202)
 * - GET /tutor/courses/:id/textbook-pdf/:exportId (200)
 * - GET /tutor/courses/:id/textbook-pdf/:exportId/download (200 application/pdf | 409 CONDITION_NOT_MET)
 */
@Controller("tutor/courses")
export class TextbookPdfController {
  constructor(private readonly textbookPdf: TextbookPdfService) {}

  @Post(":id/textbook-pdf")
  @HttpCode(202)
  @UseGuards(SessionGuard)
  createExport(
    @CurrentUser() user: SessionUser,
    @Param("id") courseId: string,
    @Body() body?: CreateTextbookPdfInput,
  ): Promise<TextbookExportView> {
    return this.textbookPdf.createExport(user, courseId, body ?? {});
  }

  @Get(":id/textbook-pdf/:exportId")
  @UseGuards(SessionGuard)
  async getExport(
    @CurrentUser() user: SessionUser,
    @Param("id") courseId: string,
    @Param("exportId") exportId: string,
  ): Promise<TextbookExportView> {
    return this.textbookPdf.getExport(user, courseId, exportId);
  }

  @Get(":id/textbook-pdf/:exportId/download")
  @UseGuards(SessionGuard)
  async downloadExport(
    @CurrentUser() user: SessionUser,
    @Param("id") courseId: string,
    @Param("exportId") exportId: string,
    @Res() res: Response,
  ): Promise<void> {
    // 소유권 및 ready 상태 검증을 먼저 수행해 DomainError(403/404/409)가 예외 필터로 전달되게 한다.
    const { buffer, fileName } = await this.textbookPdf.getDownloadFile(user, courseId, exportId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName.replace(/"/g, "")}"`);
    res.status(200).send(buffer);
  }
}
