import { decodeFunctionData } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DomainEventBus } from "../../apps/api/src/common/domain-events";
import {
  assertAllowedCompletionAnchorChainId,
  BASE_MAINNET_CHAIN_ID,
  buildCompletionLeaf,
  COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID,
  computePseudoId,
} from "../../apps/api/src/common/ports/completion-anchor.port";
import type { BookingService } from "../../apps/api/src/modules/booking/booking.service";
import type { BookingRecord } from "../../apps/api/src/modules/booking/booking.types";
import { COMPLETION_REGISTRY_ABI } from "../../apps/api/src/modules/safety/anchor/completion-anchor.abi";
import { CompletionAnchorAdapter } from "../../apps/api/src/modules/safety/anchor/completion-anchor.adapter";
import { InMemorySafetyRepository } from "../../apps/api/src/modules/safety/safety.repository";
import { SafetyService } from "../../apps/api/src/modules/safety/safety.service";

// 20바이트 EVM 지갑 주소 패턴 (32바이트 bytes32 해시와 구분)
const WALLET_ADDRESS_PATTERN = /(?<![0-9a-fA-F])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;

// 허구 PII 샘플 (실명·이메일·학번·학과·연락처·결제금액·채팅 원문·후기 원문·지갑 주소)
const FICTIONAL_PII_SAMPLES = [
  "김허구",
  "박가상",
  "fictional.student@fake-pnu.ac.kr",
  "virtual.tutor@example.edu",
  "202412345",
  "202398765",
  "정보컴퓨터공학부",
  "010-9876-5432",
  "01098765432",
  "85000",
  "85,000원",
  "비공개 채팅 원문 내일 정문 앞 스타벅스에서 만나요",
  "시험 족보 정리가 매우 유익했습니다 후기 원문",
  "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
  "0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B",
] as const;

describe("V5-INT 완료 증명 Base L2 PII 0건 게이트 (AC-I11)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. 허구 PII를 사용자 ID·메모·예약 금액에 주입해도 leaf·calldata·DB 앵커 레코드에 PII와 지갑 주소가 0건이다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const safetyRepo = new InMemorySafetyRepository();
    const anchorAdapter = new CompletionAnchorAdapter({ mode: "dry-run", env: {} });
    const eventBus = new DomainEventBus();

    // 의도적으로 모든 허구 PII를 식별자·위치·결제액·완료확인 메모에 주입
    const learnerId =
      "learner-김허구-fictional.student@fake-pnu.ac.kr-202412345-010-9876-5432-0x71C7656EC7ab88b098defB751B7401B5f6d8976F";
    const tutorId =
      "tutor-박가상-virtual.tutor@example.edu-202398765-정보컴퓨터공학부-01098765432-0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B";
    const bookingId = "bk-v5-pii-gate-001";

    const booking: BookingRecord = {
      id: bookingId,
      conversationId: "conv-pii-1",
      proposalId: "prop-pii-1",
      courseId: "course-pii-1",
      tutorId,
      learnerId,
      scheduledStart: "2026-12-26T09:00:00.000Z",
      scheduledEnd: "2026-12-26T10:00:00.000Z",
      totalMinutes: 60,
      location: "부산대 정문 (비공개 채팅 원문 내일 정문 앞 스타벅스에서 만나요)",
      agreedPriceAmount: 85000,
      status: "confirmed",
      createdAt: "2026-12-25T09:00:00.000Z",
      updatedAt: "2026-12-25T09:00:00.000Z",
    };

    const mockBookingService = {
      requireParticipant: vi.fn(async (_id: string, userId: string) => {
        if (userId !== learnerId && userId !== tutorId) {
          throw new Error("FORBIDDEN");
        }
        return booking;
      }),
    } as unknown as BookingService;

    const safetyService = new SafetyService(safetyRepo, anchorAdapter, mockBookingService, eventBus);
    const confirmTime = "2026-12-26T10:30:00.000Z";

    // 양측 positive 제출 (메모에 채팅·후기·금액·이름 PII 주입)
    await safetyService.submitCompletionConfirmation(
      bookingId,
      learnerId,
      {
        decision: "positive",
        note: "김허구 85,000원 시험 족보 정리가 매우 유익했습니다 후기 원문",
      },
      confirmTime,
    );
    await safetyService.submitCompletionConfirmation(
      bookingId,
      tutorId,
      {
        decision: "positive",
        note: "박가상 비공개 채팅 원문 내일 정문 앞 스타벅스에서 만나요",
      },
      confirmTime,
    );

    const storedAnchor = await safetyRepo.findCompletionAnchorByBooking(bookingId);
    expect(storedAnchor).not.toBeNull();
    expect(storedAnchor?.mode).toBe("dry-run");
    expect(storedAnchor?.chainId).toBe(COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID);
    expect(storedAnchor?.leafHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(storedAnchor?.calldata).toMatch(/^0x[0-9a-fA-F]+$/);
    expect(storedAnchor?.txHash).toBeNull();

    // calldata ABI 디코딩 검증: 오직 bytes32 leafHash 단일 인자만 전달
    const decoded = decodeFunctionData({
      abi: COMPLETION_REGISTRY_ABI,
      data: storedAnchor!.calldata as `0x${string}`,
    });
    expect(decoded.functionName).toBe("anchor");
    expect(decoded.args).toEqual([storedAnchor!.leafHash]);

    const statusView = await safetyService.getCompletionStatus(bookingId, learnerId, confirmTime);
    expect(statusView.state).toBe("both_positive");
    expect(statusView.anchor?.leafHash).toBe(storedAnchor?.leafHash);

    // leaf · calldata · DB 앵커 레코드 · API 앵커 뷰 직렬화 전체에서 PII 및 지갑 주소 0건
    const serialized = JSON.stringify({
      storedAnchor,
      anchorView: statusView.anchor,
      decodedArgs: decoded.args,
    });
    const serializedLower = serialized.toLowerCase();

    for (const pii of FICTIONAL_PII_SAMPLES) {
      expect(serialized, `앵커 표면에서 허구 PII '${pii}'가 검출되었습니다.`).not.toContain(pii);
      expect(serializedLower).not.toContain(pii.toLowerCase());
    }

    const walletMatches = serialized.match(WALLET_ADDRESS_PATTERN) ?? [];
    expect(walletMatches).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("2. Base 메인넷(chainId=8453) 및 미지원 체인 ID를 즉시 거부한다", () => {
    expect(() => assertAllowedCompletionAnchorChainId(BASE_MAINNET_CHAIN_ID)).toThrow(/8453/);
    expect(() => new CompletionAnchorAdapter({ chainId: BASE_MAINNET_CHAIN_ID })).toThrow(/8453/);
    expect(() =>
      new CompletionAnchorAdapter({
        env: { COMPLETION_ANCHOR_CHAIN_ID: String(BASE_MAINNET_CHAIN_ID) },
      }),
    ).toThrow(/8453/);
    expect(() => assertAllowedCompletionAnchorChainId(1)).toThrow(/Unsupported/);
    expect(assertAllowedCompletionAnchorChainId(COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID)).toBe(
      84532,
    );
  });

  it("3. computePseudoId와 buildCompletionLeaf는 결정론적 32바이트 해시이며 pepper 변경 시 값이 달라진다", () => {
    const rawUser = "김허구-202412345-fictional.student@fake-pnu.ac.kr";
    const pseudoA1 = computePseudoId("pepper-alpha", rawUser);
    const pseudoA2 = computePseudoId("pepper-alpha", rawUser);
    const pseudoB = computePseudoId("pepper-beta", rawUser);

    expect(pseudoA1).toMatch(/^0x[0-9a-f]{64}$/);
    expect(pseudoA1).toBe(pseudoA2);
    expect(pseudoA1).not.toBe(pseudoB);
    expect(pseudoA1).not.toContain("202412345");

    const leafA = buildCompletionLeaf({
      bookingId: "bk-det-1",
      decidedAtIso: "2026-12-26T12:00:00.000Z",
      learnerPseudoId: pseudoA1,
      tutorPseudoId: computePseudoId("pepper-alpha", "tutor-1"),
    });
    const leafB = buildCompletionLeaf({
      bookingId: "bk-det-1",
      decidedAtIso: "2026-12-26T12:00:00.000Z",
      learnerPseudoId: pseudoB,
      tutorPseudoId: computePseudoId("pepper-beta", "tutor-1"),
    });
    expect(leafA).toMatch(/^0x[0-9a-f]{64}$/);
    expect(leafA).not.toBe(leafB);
  });
});
