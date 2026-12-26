import { describe, expect, it } from "vitest";
import { DomainError } from "../../apps/api/src/common/errors";
import {
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_ROOM_BYTES,
} from "../../apps/api/src/common/ports/object-storage.port";
import {
  ALLOWED_FILE_EXTENSIONS,
  validateUploadedFile,
} from "../../apps/api/src/modules/classroom/file-guard";

const PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const HEIC_BYTES = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
]);
const ZIP_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
const OLE2_BYTES = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);
const PE_EXE_BYTES = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
const ELF_BYTES = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);

function expectDomainCode(fn: () => unknown, expectedCode: string, expectedStatus: number) {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(DomainError);
  const de = caught as DomainError;
  expect(de.code).toBe(expectedCode);
  expect(de.httpStatus).toBe(expectedStatus);
}

describe("V5-D 학습방 파일 업로드 보안 가드 (화이트리스트 · 매직바이트 · 20MB · 200MB)", () => {
  it("1. 화이트리스트 21종 확장자와 정상 매직바이트·MIME을 허용한다", () => {
    expect(ALLOWED_FILE_EXTENSIONS).toHaveLength(21);

    const cases: Array<[string, string, Buffer, string]> = [
      ["lecture.pdf", "application/pdf", PDF_BYTES, "pdf"],
      ["slides.ppt", "application/vnd.ms-powerpoint", OLE2_BYTES, "none"],
      ["slides.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", ZIP_BYTES, "none"],
      ["notes.doc", "application/msword", OLE2_BYTES, "none"],
      ["notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP_BYTES, "none"],
      ["sheet.xls", "application/vnd.ms-excel", OLE2_BYTES, "none"],
      ["sheet.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ZIP_BYTES, "none"],
      ["photo.jpg", "image/jpeg", JPEG_BYTES, "image"],
      ["photo.jpeg", "image/jpeg", JPEG_BYTES, "image"],
      ["diagram.png", "image/png", PNG_BYTES, "image"],
      ["board.webp", "image/webp", WEBP_BYTES, "image"],
      ["camera.heic", "image/heic", HEIC_BYTES, "image"],
      ["memo.txt", "text/plain", Buffer.from("자료구조 요약\n"), "text"],
      ["readme.md", "text/markdown", Buffer.from("# 중간고사 정리\n"), "text"],
      ["lab.ipynb", "application/json", Buffer.from('{"cells":[],"nbformat":4}'), "text"],
      ["algo.py", "text/x-python", Buffer.from("def bfs(g): return g\n"), "text"],
      ["Main.java", "text/x-java-source", Buffer.from("class Main {}"), "text"],
      ["main.c", "text/x-c", Buffer.from("int main(void) { return 0; }"), "text"],
      ["main.cpp", "text/x-c++", Buffer.from("int main() { return 0; }"), "text"],
      ["query.sql", "application/sql", Buffer.from("SELECT 1;"), "text"],
      ["bundle.zip", "application/zip", ZIP_BYTES, "none"],
    ];

    for (const [filename, mimeType, buffer, expectedPreview] of cases) {
      const res = validateUploadedFile({
        filename,
        mimeType,
        buffer,
        currentRoomUsageBytes: 0,
        maxFileBytes: DEFAULT_MAX_FILE_BYTES,
        maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
      });
      expect(res.previewKind).toBe(expectedPreview);
      expect(res.sizeBytes).toBe(buffer.length);
    }
  });

  it("2. 실행파일·스크립트·비허용 확장자는 415 UNSUPPORTED_FILE_TYPE으로 차단한다", () => {
    const blocked = [
      "malware.exe",
      "script.bat",
      "run.cmd",
      "setup.msi",
      "hook.dll",
      "exploit.sh",
      "macro.vbs",
      "screen.scr",
      "payload.ps1",
      "inject.js",
      "noext",
    ];

    for (const filename of blocked) {
      expectDomainCode(
        () =>
          validateUploadedFile({
            filename,
            mimeType: "application/octet-stream",
            buffer: Buffer.from("echo hi"),
            currentRoomUsageBytes: 0,
            maxFileBytes: DEFAULT_MAX_FILE_BYTES,
            maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
          }),
        "UNSUPPORTED_FILE_TYPE",
        415,
      );
    }
  });

  it("3. 매직바이트 불일치 및 위장 실행파일·MIME 불일치는 415 FILE_TYPE_MISMATCH로 차단한다", () => {
    // PNG 내용을 .pdf로 위장
    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "disguised.pdf",
          mimeType: "application/pdf",
          buffer: PNG_BYTES,
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TYPE_MISMATCH",
      415,
    );

    // Windows PE 실행파일(MZ)을 .txt로 위장
    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "not-text.txt",
          mimeType: "text/plain",
          buffer: PE_EXE_BYTES,
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TYPE_MISMATCH",
      415,
    );

    // Linux ELF 바이너리를 .py로 위장
    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "not-python.py",
          mimeType: "text/plain",
          buffer: ELF_BYTES,
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TYPE_MISMATCH",
      415,
    );

    // 확장자(.pdf)와 MIME(image/png) 불일치
    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "valid.pdf",
          mimeType: "image/png",
          buffer: PDF_BYTES,
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TYPE_MISMATCH",
      415,
    );

    // 잘못된 JSON을 .ipynb로 위장
    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "broken.ipynb",
          mimeType: "application/json",
          buffer: Buffer.from("not valid json"),
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TYPE_MISMATCH",
      415,
    );
  });

  it("4. 단일 파일 20MB 초과 시 413 FILE_TOO_LARGE, 방 누적 200MB 초과 시 413 ROOM_STORAGE_QUOTA_EXCEEDED", () => {
    const over20Mb = Buffer.alloc(DEFAULT_MAX_FILE_BYTES + 1, 0x41);
    over20Mb.set(PDF_BYTES, 0);

    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "huge.pdf",
          mimeType: "application/pdf",
          buffer: over20Mb,
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TOO_LARGE",
      413,
    );

    expectDomainCode(
      () =>
        validateUploadedFile({
          filename: "quota.pdf",
          mimeType: "application/pdf",
          buffer: PDF_BYTES,
          currentRoomUsageBytes: DEFAULT_MAX_ROOM_BYTES - PDF_BYTES.length + 1,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "ROOM_STORAGE_QUOTA_EXCEEDED",
      413,
    );
  });
});
