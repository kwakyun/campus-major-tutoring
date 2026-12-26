import { Controller, Delete, Get, NotImplementedException, Post, Put } from "@nestjs/common";

/**
 * V5-0 계약 동결 501 스텁 컨트롤러 (classroom 도메인 13개 경로).
 * V5-D 트랙(v5-d-learning-room-storage)에서 실제 구현으로 교체한다.
 */
@Controller()
export class ClassroomController {
  @Get("bookings/:id/room")
  getBookingRoom(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Get("rooms/:roomId/messages")
  listMessages(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Post("rooms/:roomId/messages")
  createMessage(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Delete("rooms/:roomId/messages/:messageId")
  deleteMessage(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Post("rooms/:roomId/messages/:messageId/reactions")
  toggleMessageReaction(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Get("rooms/:roomId/files")
  listFiles(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Post("rooms/:roomId/files")
  uploadFile(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Get("rooms/:roomId/files/:fileId/download-url")
  getFileDownloadUrl(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Delete("rooms/:roomId/files/:fileId")
  deleteFile(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Get("rooms/:roomId/records")
  getRecords(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Put("rooms/:roomId/records/checklist")
  updateChecklist(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Post("rooms/:roomId/records/pins")
  createPin(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }

  @Delete("rooms/:roomId/records/pins/:pinId")
  deletePin(): never {
    throw new NotImplementedException("V5-D 트랙에서 구현");
  }
}
