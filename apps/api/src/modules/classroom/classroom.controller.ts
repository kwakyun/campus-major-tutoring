import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { DomainError } from "../../common/errors";
import { getPolicyParams } from "../../common/policy/policy-params";
import type { ParticipantRole, RoomPinTargetType } from "../../common/ports/checkin.types";
import { CurrentUser } from "../auth/current-user.decorator";
import type { SessionUser } from "../auth/session-user";
import { SessionGuard } from "../auth/session.guard";
import { ClassroomService } from "./classroom.service";
import type { ChecklistUpdateItemInput } from "./classroom.types";
import { parseMultipartRequest } from "./multipart-parser";

/**
 * V5.1 슬랙형 1:1 학습방 컨트롤러 (OpenAPI active 13개 경로 1:1 구현).
 */
@Controller()
@UseGuards(SessionGuard)
export class ClassroomController {
  constructor(private readonly classroom: ClassroomService) {}

  @Get("bookings/:id/room")
  getBookingRoom(@Param("id") bookingId: string, @CurrentUser() user: SessionUser) {
    return this.classroom.getBookingRoom(bookingId, user);
  }

  @Get("rooms/:roomId/messages")
  listMessages(
    @Param("roomId") roomId: string,
    @CurrentUser() user: SessionUser,
    @Query("before") before?: string,
    @Query("limit") limit?: string,
    @Query("q") q?: string,
  ) {
    const parsedLimit = limit !== undefined ? Number(limit) : undefined;
    return this.classroom.listMessages(roomId, user, {
      before,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      q,
    });
  }

  @Post("rooms/:roomId/messages")
  @HttpCode(201)
  createMessage(
    @Param("roomId") roomId: string,
    @CurrentUser() user: SessionUser,
    @Body()
    body: {
      text?: string;
      parentMessageId?: string;
      attachmentFileIds?: string[];
    },
  ) {
    return this.classroom.createMessage(roomId, user, body);
  }

  @Delete("rooms/:roomId/messages/:messageId")
  deleteMessage(
    @Param("roomId") roomId: string,
    @Param("messageId") messageId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.classroom.deleteMessage(roomId, messageId, user);
  }

  @Post("rooms/:roomId/messages/:messageId/reactions")
  @HttpCode(201)
  toggleMessageReaction(
    @Param("roomId") roomId: string,
    @Param("messageId") messageId: string,
    @CurrentUser() user: SessionUser,
    @Body() body: { type?: string },
  ) {
    return this.classroom.toggleMessageReaction(roomId, messageId, user, body);
  }

  @Get("rooms/:roomId/files")
  listFiles(
    @Param("roomId") roomId: string,
    @CurrentUser() user: SessionUser,
    @Query("q") q?: string,
    @Query("uploaderRole") uploaderRole?: ParticipantRole,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("limit") limit?: string,
    @Query("cursor") cursor?: string,
  ) {
    const parsedLimit = limit !== undefined ? Number(limit) : undefined;
    const validRole =
      uploaderRole === "learner" || uploaderRole === "tutor" ? uploaderRole : undefined;
    return this.classroom.listFiles(roomId, user, {
      q,
      uploaderRole: validRole,
      from,
      to,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      cursor,
    });
  }

  @Post("rooms/:roomId/files")
  @HttpCode(201)
  async uploadFile(
    @Param("roomId") roomId: string,
    @CurrentUser() user: SessionUser,
    @Req() req: Request,
  ) {
    await this.classroom.assertRoomCanUpload(roomId, user);
    const policy = getPolicyParams(process.env);
    const parsed = await parseMultipartRequest(req, policy.storageMaxFileBytes);
    if (!parsed.file) {
      throw new DomainError("VALIDATION_ERROR", "업로드할 file 필드가 필요합니다.");
    }

    return this.classroom.uploadFile(roomId, user, {
      filename: parsed.file.filename,
      mimeType: parsed.file.mimeType,
      buffer: parsed.file.buffer,
      note: parsed.fields.note,
      messageId: parsed.fields.messageId,
    });
  }

  @Get("rooms/:roomId/files/:fileId/download-url")
  async getFileDownloadUrl(
    @Param("roomId") roomId: string,
    @Param("fileId") fileId: string,
    @CurrentUser() user: SessionUser,
    @Query("download") download?: string,
    @Query("exp") exp?: string,
    @Query("sig") sig?: string,
    @Query("disposition") disposition?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    if (download === "1" && exp && sig && res) {
      const payload = await this.classroom.readLocalSignedFile(roomId, fileId, user, exp, sig);
      const dispMode = disposition === "attachment" ? "attachment" : "inline";
      res.setHeader("Content-Type", payload.mimeType);
      res.setHeader(
        "Content-Disposition",
        `${dispMode}; filename*=UTF-8''${encodeURIComponent(payload.filename)}`,
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      res.send(payload.buffer);
      return;
    }

    return this.classroom.getFileDownloadUrl(roomId, fileId, user);
  }

  @Delete("rooms/:roomId/files/:fileId")
  deleteFile(
    @Param("roomId") roomId: string,
    @Param("fileId") fileId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.classroom.deleteFile(roomId, fileId, user);
  }

  @Get("rooms/:roomId/records")
  getRecords(@Param("roomId") roomId: string, @CurrentUser() user: SessionUser) {
    return this.classroom.getRecords(roomId, user);
  }

  @Put("rooms/:roomId/records/checklist")
  updateChecklist(
    @Param("roomId") roomId: string,
    @CurrentUser() user: SessionUser,
    @Body() body: { items?: ChecklistUpdateItemInput[] },
  ) {
    return this.classroom.updateChecklist(roomId, user, body);
  }

  @Post("rooms/:roomId/records/pins")
  @HttpCode(201)
  createPin(
    @Param("roomId") roomId: string,
    @CurrentUser() user: SessionUser,
    @Body() body: { targetType?: RoomPinTargetType; targetId?: string },
  ) {
    return this.classroom.createPin(roomId, user, body);
  }

  @Delete("rooms/:roomId/records/pins/:pinId")
  deletePin(
    @Param("roomId") roomId: string,
    @Param("pinId") pinId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.classroom.deletePin(roomId, pinId, user);
  }
}
