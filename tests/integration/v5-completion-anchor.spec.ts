import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertAllowedCompletionAnchorChainId,
  BASE_MAINNET_CHAIN_ID,
  COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID,
  computePseudoId,
} from "../../apps/api/src/common/ports/completion-anchor.port";
import { CompletionAnchorAdapter } from "../../apps/api/src/modules/safety/anchor/completion-anchor.adapter";

describe("V5-C Base L2 하이브리드 완료 증명 어댑터 검증 (AC-C7)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("기본 모드는 off이며, off 상태에서 anchor() 호출 시 거부하고 네트워크 호출은 0건이다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const adapter = new CompletionAnchorAdapter({ env: {} });
    expect(adapter.mode).toBe("off");
    expect(adapter.chainId).toBe(COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID);

    const leaf = adapter.buildLeaf({
      bookingId: "bk-off-1",
      decidedAtIso: "2026-12-26T10:00:00.000Z",
      learnerPseudoId: computePseudoId("test-pepper", "learner-1"),
      tutorPseudoId: computePseudoId("test-pepper", "tutor-1"),
    });

    await expect(adapter.anchor(leaf)).rejects.toThrow(/COMPLETION_ANCHOR_MODE=off/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("Base 메인넷(chainId=8453) 및 미지원 체인 ID는 즉시 거부한다", () => {
    expect(() => assertAllowedCompletionAnchorChainId(BASE_MAINNET_CHAIN_ID)).toThrow(/8453/);
    expect(() => new CompletionAnchorAdapter({ chainId: BASE_MAINNET_CHAIN_ID })).toThrow(/8453/);
    expect(() =>
      new CompletionAnchorAdapter({
        env: { COMPLETION_ANCHOR_CHAIN_ID: String(BASE_MAINNET_CHAIN_ID) },
      }),
    ).toThrow(/8453/);
    expect(() => assertAllowedCompletionAnchorChainId(1)).toThrow(/Unsupported/);
  });

  it("dry-run 모드는 calldata만 생성하고 txHash=null이며 네트워크 호출이 0건이다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const adapter = new CompletionAnchorAdapter({ mode: "dry-run", env: {} });

    const learnerPseudoId = computePseudoId("test-pepper-v5", "user-learner-99");
    const tutorPseudoId = computePseudoId("test-pepper-v5", "user-tutor-99");
    const leaf = adapter.buildLeaf({
      bookingId: "bk-dry-run-1",
      decidedAtIso: "2026-12-26T12:00:00.000Z",
      learnerPseudoId,
      tutorPseudoId,
    });

    expect(leaf).toMatch(/^0x[0-9a-fA-F]{64}$/);
    const receipt = await adapter.anchor(leaf);
    expect(receipt.mode).toBe("dry-run");
    expect(receipt.chainId).toBe(COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID);
    expect(receipt.leafHash).toBe(leaf);
    expect(receipt.txHash).toBeNull();
    expect(receipt.explorerUrl).toBeNull();
    expect(receipt.calldata).toMatch(/^0x[0-9a-fA-F]+$/);
    expect(receipt.calldata?.toLowerCase()).toContain(leaf.slice(2).toLowerCase());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("leaf와 calldata·영수증 어디에도 실명·학번·학과·연락처·결제액 등 PII가 포함되지 않는다", async () => {
    const piiSamples = [
      "홍길동",
      "202312345",
      "컴퓨터공학과",
      "010-9876-5432",
      "50000",
      "student@pusan.ac.kr",
    ];
    const adapter = new CompletionAnchorAdapter({ mode: "dry-run", env: {} });

    const leaf = adapter.buildLeaf({
      bookingId: "bk-pii-check-1",
      decidedAtIso: "2026-12-26T15:00:00.000Z",
      learnerPseudoId: computePseudoId("pepper-secret", "learner-uid-1"),
      tutorPseudoId: computePseudoId("pepper-secret", "tutor-uid-1"),
    });
    const receipt = await adapter.anchor(leaf);
    const serialized = JSON.stringify({ leaf, receipt });

    for (const pii of piiSamples) {
      expect(serialized).not.toContain(pii);
    }
  });
});
