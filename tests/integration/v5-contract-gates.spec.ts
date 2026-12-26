import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertNoContactInfo,
  detectContactInfo,
} from "../../apps/api/src/common/contact-filter/contact-filter";
import { DomainEventBus } from "../../apps/api/src/common/domain-events";
import { DomainError } from "../../apps/api/src/common/errors";
import { getPolicyParams } from "../../apps/api/src/common/policy/policy-params";
import {
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_ROOM_BYTES,
} from "../../apps/api/src/common/ports/object-storage.port";
import {
  SEASON_BADGE_NAMES,
  SEASON_BADGE_PERCENTILE_LABELS,
  SEASON_BADGE_TIER_META,
} from "../../apps/api/src/common/ports/season-badge.types";
import {
  R2ObjectStorageAdapter,
  type R2S3ClientLike,
} from "../../apps/api/src/common/storage/r2-object-storage.adapter";
import { resolveStorageConfig } from "../../apps/api/src/common/storage/storage-config";
import type { BookingService } from "../../apps/api/src/modules/booking/booking.service";
import type { BookingRecord } from "../../apps/api/src/modules/booking/booking.types";
import { validateUploadedFile } from "../../apps/api/src/modules/classroom/file-guard";
import { CompletionAnchorAdapter } from "../../apps/api/src/modules/safety/anchor/completion-anchor.adapter";
import { calculateLearnerNoShowSettlement } from "../../apps/api/src/modules/safety/safety-policy.calculator";
import { InMemorySafetyRepository } from "../../apps/api/src/modules/safety/safety.repository";
import { SafetyService } from "../../apps/api/src/modules/safety/safety.service";
import { SEARCH_SUGGESTION_KEYWORDS } from "../../apps/web/src/lib/search/course-search";

const REPO_ROOT = path.resolve(__dirname, "../..");

interface Violation {
  file: string;
  line: number;
  term: string;
  snippet: string;
}

function walkFiles(
  rootRelPath: string,
  options: {
    extensions: readonly string[];
    excludeSpec?: boolean;
  },
): string[] {
  const startDir = path.join(REPO_ROOT, rootRelPath);
  const results: string[] = [];

  function visit(dir: string) {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (entry === "node_modules" || entry === ".next" || entry === "dist_app") continue;
        visit(full);
      } else {
        if (!options.extensions.some((ext) => entry.endsWith(ext))) continue;
        if (options.excludeSpec && (entry.endsWith(".spec.ts") || entry.endsWith(".test.ts"))) {
          continue;
        }
        results.push(full);
      }
    }
  }

  visit(startDir);
  return results;
}

function toRel(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).replace(/\\/g, "/");
}

function formatViolations(header: string, violations: Violation[]): string {
  if (violations.length === 0) return "";
  const rows = violations.map(
    (v) => `  - ${v.file}:${v.line} [검색어: ${v.term}] ${v.snippet}`,
  );
  return `${header} (${violations.length}건)\n${rows.join("\n")}`;
}

function scanFilesForPattern(
  files: string[],
  pattern: RegExp,
  options?: {
    stripComments?: boolean;
    lineFilter?: (line: string, relPath: string) => boolean;
  },
): Violation[] {
  const violations: Violation[] = [];
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  const globalRegex = new RegExp(pattern.source, flags);

  for (const absPath of files) {
    const relPath = toRel(absPath);
    let content = readFileSync(absPath, "utf8");
    if (options?.stripComments) {
      // 줄 번호를 보존하면서 블록 주석(/* ... */) 및 단일 줄 주석(// ...)을 공백 치환한다.
      content = content.replace(/\/\*[\s\S]*?\*\//g, (block) =>
        block.replace(/[^\n]/g, " "),
      );
      content = content
        .split(/\r?\n/)
        .map((line) => line.replace(/(?<!:)\/\/.*$/, ""))
        .join("\n");
    }

    const lines = content.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      if (options?.lineFilter && !options.lineFilter(line, relPath)) {
        continue;
      }
      globalRegex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = globalRegex.exec(line)) !== null) {
        violations.push({
          file: relPath,
          line: idx + 1,
          term: match[0],
          snippet: line.trim().slice(0, 140),
        });
      }
    }
  }

  return violations;
}

function expectZeroViolations(header: string, violations: Violation[]) {
  if (violations.length > 0) {
    expect.fail(formatViolations(header, violations));
  }
  expect(violations).toEqual([]);
}

describe("V5-INT 정적 계약 게이트 (AC-I2 ~ AC-I7)", () => {
  const webSourceFiles = walkFiles("apps/web/src", {
    extensions: [".ts", ".tsx", ".css"],
  });
  const apiSourceFiles = walkFiles("apps/api/src", {
    extensions: [".ts"],
    excludeSpec: true,
  });
  const seedFiles = walkFiles("db/seeds", {
    extensions: [".sql"],
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("AC-I2 문구 게이트: 선배|후배 0건, 홈 H1 '전공자에게 배우는 딱 필요한 시간' 존재·'한 시간' 0건, 검색 추천·placeholder 파이썬 0건", () => {
    const copyTargets = [
      ...webSourceFiles,
      ...seedFiles,
      path.join(REPO_ROOT, "apps/api/src/modules/auth/in-memory-user.repository.ts"),
    ];

    const seniorJuniorViolations = scanFilesForPattern(copyTargets, /전공\s*선배|선배|후배/g);
    expectZeroViolations(
      "[AC-I2] 선배|후배|전공 선배 금지 문구 발견",
      seniorJuniorViolations,
    );

    // 홈 H1 검증
    const homePath = path.join(REPO_ROOT, "apps/web/src/app/page.tsx");
    const homeSource = readFileSync(homePath, "utf8");
    const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(homeSource);
    expect(h1Match, "[AC-I2] apps/web/src/app/page.tsx에서 <h1> 태그를 찾을 수 없습니다.").not.toBeNull();
    const h1Plain = (h1Match?.[1] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    expect(h1Plain).toContain("전공자에게 배우는 딱 필요한 시간");
    expect(h1Plain).not.toMatch(/(?<![가-힣])한 시간/);

    const oneHourViolations = scanFilesForPattern([homePath], /(?<![가-힣])한 시간/g);
    expectZeroViolations(
      "[AC-I2] 홈(apps/web/src/app/page.tsx)에 금지 문구 '한 시간' 발견",
      oneHourViolations,
    );

    // SEARCH_SUGGESTION_KEYWORDS 및 홈/검색 placeholder에 파이썬 0건
    expect(SEARCH_SUGGESTION_KEYWORDS).not.toContain("파이썬");
    for (const kw of SEARCH_SUGGESTION_KEYWORDS) {
      expect(kw).not.toMatch(/파이썬/i);
    }

    const searchUiFiles = [
      path.join(REPO_ROOT, "apps/web/src/lib/search/course-search.ts"),
      path.join(REPO_ROOT, "apps/web/src/app/courses/page.tsx"),
      homePath,
    ];
    const pythonViolations = scanFilesForPattern(searchUiFiles, /파이썬/g);
    expectZeroViolations(
      "[AC-I2] 검색 추천 키워드·홈·검색 placeholder에 '파이썬' 발견",
      pythonViolations,
    );
  });

  it("AC-I3 총액 게이트: 시간당|시급|/시간|1시간당 0건(허용: 매 시간 N회), 12500·12,500 0건, policies.md 폐기 표기, 카드·상세·요청서 총 표기", () => {
    // 허용 예외: "매 시간 \d+회" 또는 "매 시간", 필터 기준 라벨 "과목/시간/생활권"
    const sanitizeAllowedTimePhrases = (line: string): string =>
      line
        .replace(/매 시간(?:\s*\d+회)?/g, "")
        .replace(/과목\/시간\/생활권/g, "");

    const webRateViolations: Violation[] = [];
    for (const absPath of webSourceFiles) {
      const relPath = toRel(absPath);
      const lines = readFileSync(absPath, "utf8").split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const cleaned = sanitizeAllowedTimePhrases(lines[i]);
        const regex = /시간당|시급|(?<!\/)\/\s*시간|1시간당/g;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(cleaned)) !== null) {
          webRateViolations.push({
            file: relPath,
            line: i + 1,
            term: m[0],
            snippet: lines[i].trim().slice(0, 140),
          });
        }
      }
    }
    expectZeroViolations(
      "[AC-I3] apps/web/src에 시간 단가 표현 발견",
      webRateViolations,
    );

    // apps/api/src + db/seeds 런타임 코드(주석 제외)에서 시간 단가 표현 0건
    const apiRateViolations = scanFilesForPattern(
      [...apiSourceFiles, ...seedFiles],
      /시간당|시급|(?<!\/)\/\s*시간|1시간당/g,
      {
        stripComments: true,
        lineFilter: (line) => !/과목\/시간\/생활권/.test(line),
      },
    );
    expectZeroViolations(
      "[AC-I3] apps/api/src·시드 런타임 코드에 시간 단가 표현 발견",
      apiRateViolations,
    );

    // 12500 / 12,500 코드 0건
    const minPriceLiteralViolations = scanFilesForPattern(
      [...webSourceFiles, ...apiSourceFiles, ...seedFiles],
      /12,?500/g,
    );
    expectZeroViolations(
      "[AC-I3] 폐기된 시간당 하한 리터럴(12500/12,500) 발견",
      minPriceLiteralViolations,
    );

    // docs/decisions/policies.md에 폐기 표기 + POLICY_MIN_TOTAL_PRICE_KRW 존재
    const policiesText = readFileSync(path.join(REPO_ROOT, "docs/decisions/policies.md"), "utf8");
    expect(policiesText).toContain("폐기");
    expect(policiesText).toContain("POLICY_MIN_TOTAL_PRICE_KRW");

    // 카드·상세·요청서 총 표기 존재
    const cardText = readFileSync(
      path.join(REPO_ROOT, "apps/web/src/app/courses/_components/course-search-card.tsx"),
      "utf8",
    );
    const detailText = readFileSync(
      path.join(REPO_ROOT, "apps/web/src/app/courses/[id]/page.tsx"),
      "utf8",
    );
    const requestNewText = readFileSync(
      path.join(REPO_ROOT, "apps/web/src/app/learning-requests/new/page.tsx"),
      "utf8",
    );
    expect(cardText, "[AC-I3] course-search-card.tsx에 '총' 가격 표기 누락").toContain("총");
    expect(detailText, "[AC-I3] courses/[id]/page.tsx에 '총' 가격 표기 누락").toContain("총");
    expect(
      requestNewText,
      "[AC-I3] learning-requests/new/page.tsx에 '총 지불 희망 금액' 누락",
    ).toContain("총 지불 희망 금액");
  });

  it("AC-I4 디자인 게이트: 금지 hex·800/900·brutal·fixed bottom 72px·--electric-chartreuse 0건, Calm v5 토큰·Pretendard 1순위 존재", () => {
    const forbiddenHexViolations = scanFilesForPattern(
      webSourceFiles,
      /#(?:D2F824|1E5B45|174837|B45309|E6F0EA|FAFAF7|F3F2EC|E5E3DB|14161A)\b/gi,
    );
    expectZeroViolations("[AC-I4] 금지된 구 버전/형광 hex 토큰 발견", forbiddenHexViolations);

    const heavyFontViolations = scanFilesForPattern(
      webSourceFiles,
      /fontWeight\s*:\s*["']?[89]00["']?|font-weight\s*:\s*[89]00/g,
    );
    expectZeroViolations("[AC-I4] 금지된 fontWeight 800/900 발견", heavyFontViolations);

    const brutalViolations = scanFilesForPattern(
      webSourceFiles,
      /data-theme\s*=\s*["']brutal["']/gi,
    );
    expectZeroViolations("[AC-I4] 금지된 data-theme=\"brutal\" 발견", brutalViolations);

    const chartreuseViolations = scanFilesForPattern(webSourceFiles, /--electric-chartreuse/g);
    expectZeroViolations("[AC-I4] 금지된 --electric-chartreuse 토큰 발견", chartreuseViolations);

    // position: fixed와 결합된 bottom: 72px 2겹 고정 바 0건 (padding-bottom: 72px는 제외)
    const fixedBottom72Violations: Violation[] = [];
    for (const absPath of webSourceFiles) {
      const relPath = toRel(absPath);
      const content = readFileSync(absPath, "utf8");
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        if (/(?<![a-zA-Z-])bottom\s*:\s*["']?72px["']?/.test(lines[i])) {
          const windowStart = Math.max(0, i - 6);
          const windowEnd = Math.min(lines.length - 1, i + 6);
          const nearby = lines.slice(windowStart, windowEnd + 1).join("\n");
          if (/position\s*:\s*["']?fixed["']?/.test(nearby)) {
            fixedBottom72Violations.push({
              file: relPath,
              line: i + 1,
              term: "position: fixed + bottom: 72px",
              snippet: lines[i].trim().slice(0, 140),
            });
          }
        }
      }
    }
    expectZeroViolations(
      "[AC-I4] 금지된 position: fixed + bottom: 72px 하단 고정 바 발견",
      fixedBottom72Violations,
    );

    // globals.css에 Calm v5 핵심 토큰 및 Pretendard Variable 1순위 폰트 스택 존재
    const globalsCss = readFileSync(
      path.join(REPO_ROOT, "apps/web/src/app/globals.css"),
      "utf8",
    );
    const requiredTokens = [
      "#FBF9F4",
      "#F5F3EC",
      "#D8EE6F",
      "#566500",
      "#121316",
      "1240px",
      "64px",
      "9999px",
    ];
    for (const token of requiredTokens) {
      expect(
        globalsCss.toUpperCase(),
        `[AC-I4] apps/web/src/app/globals.css에 Calm v5 필수 토큰 '${token}' 누락`,
      ).toContain(token.toUpperCase());
    }
    expect(globalsCss).toMatch(/--font-sans:\s*"Pretendard Variable"/);
  });

  it("AC-I5 배지 게이트: 5등급 이름·백분위·tierCode 1~5 일치, 배지 영역 금속명 0건, apps/web/src Web3 7용어 0건", () => {
    const orderedByTierCode = Object.values(SEASON_BADGE_TIER_META).sort(
      (a, b) => a.onChainTierCode - b.onChainTierCode,
    );

    expect(orderedByTierCode.map((m) => m.onChainTierCode)).toEqual([1, 2, 3, 4, 5]);
    expect(orderedByTierCode.map((m) => m.name)).toEqual([
      "메이트",
      "튜터",
      "프로",
      "펠로우",
      "마스터",
    ]);
    expect(orderedByTierCode.map((m) => m.percentileLabel)).toEqual([
      "활동 중",
      "상위 40%",
      "상위 15%",
      "상위 5%",
      "상위 1%",
    ]);
    expect([...SEASON_BADGE_NAMES]).toEqual(["메이트", "튜터", "프로", "펠로우", "마스터"]);
    expect([...SEASON_BADGE_PERCENTILE_LABELS]).toEqual([
      "활동 중",
      "상위 40%",
      "상위 15%",
      "상위 5%",
      "상위 1%",
    ]);

    // 배지 영역(칩·튜터 프로필·badge-ledger API) 금속명 0건
    const badgeFiles = [
      path.join(REPO_ROOT, "apps/web/src/components/season-badge-chip.tsx"),
      path.join(REPO_ROOT, "apps/web/src/app/tutors/[id]/page.tsx"),
      ...walkFiles("apps/api/src/modules/badge-ledger", {
        extensions: [".ts"],
        excludeSpec: true,
      }),
    ];
    const metalViolations = scanFilesForPattern(
      badgeFiles,
      /브론즈|실버|골드|플래티넘|다이아/g,
    );
    expectZeroViolations("[AC-I5] 시즌 배지 영역에 금속 등급명 발견", metalViolations);

    // apps/web/src 전체 Web3 7용어 0건
    const web3Violations = scanFilesForPattern(
      webSourceFiles,
      /NFT|SBT|지갑|가스|토큰|블록체인|온체인/g,
    );
    expectZeroViolations("[AC-I5] apps/web/src에 Web3 금지 7용어 발견", web3Violations);
  });

  it("AC-I6 안전망 게이트: 무응답 자동 완료·자동 환불 경로 0, POLICY_DEPOSIT_RATE_PERCENT env 반응, contact-filter 적용 확인", async () => {
    // 1) 무응답 + 마감 경과 시 ops_queue 이관 및 booking 상태 자동 완료/환불 0건
    const safetyRepo = new InMemorySafetyRepository();
    const anchor = new CompletionAnchorAdapter({ mode: "off", env: {} });
    const eventBus = new DomainEventBus();

    const bookingState: BookingRecord = {
      id: "bk-gate-no-auto",
      conversationId: "conv-gate-1",
      proposalId: "prop-gate-1",
      courseId: "course-gate-1",
      tutorId: "tutor-gate-1",
      learnerId: "learner-gate-1",
      scheduledStart: "2026-12-20T10:00:00.000Z",
      scheduledEnd: "2026-12-20T11:00:00.000Z",
      totalMinutes: 60,
      location: "부산대 정문",
      agreedPriceAmount: 40000,
      status: "confirmed",
      createdAt: "2026-12-19T10:00:00.000Z",
      updatedAt: "2026-12-19T10:00:00.000Z",
    };

    const completeSpy = vi.fn();
    const cancelSpy = vi.fn();
    const mockBookingService = {
      requireParticipant: vi.fn(async () => bookingState),
      completeBooking: completeSpy,
      cancelBooking: cancelSpy,
      markDisputed: vi.fn(),
    } as unknown as BookingService;

    const safetyService = new SafetyService(safetyRepo, anchor, mockBookingService, eventBus);

    // 종료 후 30시간 경과(24h 마감 초과) 시점 조회 -> ops_queue 이관, 자동 완료/취소 호출 0건
    const status = await safetyService.getCompletionStatus(
      bookingState.id,
      bookingState.learnerId,
      "2026-12-21T17:00:00.000Z",
    );
    expect(status.state).toBe("ops_queue");
    expect(bookingState.status).toBe("confirmed");
    expect(completeSpy).not.toHaveBeenCalled();
    expect(cancelSpy).not.toHaveBeenCalled();

    const queueItems = await safetyService.listSafetyQueue("open");
    expect(queueItems.some((q) => q.bookingId === bookingState.id && q.kind === "checkin_missing")).toBe(
      true,
    );

    // 2) POLICY_DEPOSIT_RATE_PERCENT env 변경 반응
    const paramsDefault = getPolicyParams({});
    const paramsCustom = getPolicyParams({ POLICY_DEPOSIT_RATE_PERCENT: "35" });
    expect(paramsDefault.depositRatePercent).toBe(20);
    expect(paramsCustom.depositRatePercent).toBe(35);

    const calc20 = calculateLearnerNoShowSettlement(100_000, {});
    const calc35 = calculateLearnerNoShowSettlement(100_000, { POLICY_DEPOSIT_RATE_PERCENT: "35" });
    expect(calc20.tutorCompensationAmount).toBe(20_000);
    expect(calc20.learnerRefundAmount).toBe(80_000);
    expect(calc35.tutorCompensationAmount).toBe(35_000);
    expect(calc35.learnerRefundAmount).toBe(65_000);

    // 3) assertNoContactInfo 동작 및 협의방·학습방 적용 확인
    expect(detectContactInfo("연락처 010-1234-5678로 주세요").matched).toBe(true);
    expect(detectContactInfo("카톡: mykakao99").matched).toBe(true);
    expect(detectContactInfo("국민 123456-01-789012").matched).toBe(true);
    expect(() => assertNoContactInfo("010-9999-8888")).toThrow(DomainError);

    const negotiationSrc = readFileSync(
      path.join(REPO_ROOT, "apps/api/src/modules/negotiation/negotiation.service.ts"),
      "utf8",
    );
    const classroomSrc = readFileSync(
      path.join(REPO_ROOT, "apps/api/src/modules/classroom/classroom.service.ts"),
      "utf8",
    );
    expect(negotiationSrc).toContain("assertNoContactInfo");
    expect(classroomSrc).toContain("assertNoContactInfo");
  });

  it("AC-I7 스토리지 게이트: production+STORAGE_MODE=local 부팅 거부, 20MB/200MB/화이트리스트/매직바이트 오류 코드, R2 실호출 0건", async () => {
    // 1) production + STORAGE_MODE=local 부팅 거부
    expect(() =>
      resolveStorageConfig({
        APP_ENV: "production",
        STORAGE_MODE: "local",
      }),
    ).toThrow(/STORAGE_MODE=local is forbidden/i);

    expect(() =>
      resolveStorageConfig({
        APP_ENV: "staging",
        STORAGE_MODE: "local",
      }),
    ).toThrow(/STORAGE_MODE=local is forbidden/i);

    expect(() =>
      resolveStorageConfig({
        APP_ENV: "production",
        STORAGE_MODE: "r2",
        R2_ACCOUNT_ID: "only-account",
      }),
    ).toThrow(/Missing env/i);

    // 2) 20MB / 200MB / 화이트리스트 / 매직바이트 오류 코드
    const validPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
    const over20Mb = Buffer.alloc(DEFAULT_MAX_FILE_BYTES + 1, 0x20);
    over20Mb.set(validPdf, 0);

    const assertCode = (fn: () => unknown, code: string, status: number) => {
      try {
        fn();
        expect.fail(`DomainError(${code})가 발생해야 합니다.`);
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe(code);
        expect((err as DomainError).httpStatus).toBe(status);
      }
    };

    assertCode(
      () =>
        validateUploadedFile({
          filename: "big.pdf",
          mimeType: "application/pdf",
          buffer: over20Mb,
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TOO_LARGE",
      413,
    );

    assertCode(
      () =>
        validateUploadedFile({
          filename: "quota.pdf",
          mimeType: "application/pdf",
          buffer: validPdf,
          currentRoomUsageBytes: DEFAULT_MAX_ROOM_BYTES,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "ROOM_STORAGE_QUOTA_EXCEEDED",
      413,
    );

    assertCode(
      () =>
        validateUploadedFile({
          filename: "payload.exe",
          mimeType: "application/octet-stream",
          buffer: Buffer.from("MZ\x90\x00"),
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "UNSUPPORTED_FILE_TYPE",
      415,
    );

    assertCode(
      () =>
        validateUploadedFile({
          filename: "fake.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          currentRoomUsageBytes: 0,
          maxFileBytes: DEFAULT_MAX_FILE_BYTES,
          maxRoomBytes: DEFAULT_MAX_ROOM_BYTES,
        }),
      "FILE_TYPE_MISMATCH",
      415,
    );

    // 3) R2 실호출 0건 검증 (fetch spy + stub S3 client)
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const stubClient: R2S3ClientLike = {
      send: vi.fn(async () => ({ ContentLength: validPdf.length })),
    };
    const r2Adapter = new R2ObjectStorageAdapter({
      bucket: "gate-private-bucket",
      endpoint: "https://gate-stub.r2.cloudflarestorage.com",
      accessKeyId: "stub-key",
      secretAccessKey: "stub-secret",
      client: stubClient,
      presigner: async (_c, _cmd, opts) =>
        `https://gate-stub.r2.cloudflarestorage.com/gate-private-bucket/rooms/r1/f1?X-Amz-Expires=${opts.expiresIn}`,
    });

    await r2Adapter.putObject({
      key: "rooms/r1/f1/blob.pdf",
      body: validPdf,
      contentType: "application/pdf",
    });
    const signed = await r2Adapter.getSignedDownloadUrl("rooms/r1/f1/blob.pdf", 300);
    expect(signed.url).toContain("X-Amz-Expires=300");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
