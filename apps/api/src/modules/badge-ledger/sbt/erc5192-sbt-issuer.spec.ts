import { decodeFunctionData, encodeAbiParameters, keccak256, parseAbiParameters } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DomainError } from "../../../common/errors";
import {
  BASE_MAINNET_CHAIN_ID,
  BASE_SEPOLIA_CHAIN_ID,
} from "../../../common/ports/merkle-anchor.port";
import type { SbtClaimIntent } from "../../../common/ports/sbt-issuer.port";
import { SEASON_BADGE_ACTIVATION_MIN_TUTORS } from "../../../common/ports/season-badge.types";
import { SeasonMerkleAnchorAdapter } from "../anchor/merkle-anchor.adapter";
import { BadgeLedgerRepository } from "../ledger/badge-ledger.repository";
import { BadgeLedgerService } from "../ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../ledger/badge-ledger.types";
import {
  assertAllowedSbtChainId,
  computeSbtTokenId,
  createSbtIssuer,
  DRY_RUN_SBT_CONTRACT,
  encodeSbtClaimCalldata,
  Erc5192SbtIssuer,
  LOCAL_ANVIL_CHAIN_ID,
  type SbtClaimSubmitRequest,
} from "./erc5192-sbt-issuer.adapter";
import { SEASON_SBT_ABI } from "./season-sbt.abi";

const TEST_CONTRACT = "0x1111111111111111111111111111111111115192" as `0x${string}`;
const TEST_TX_HASH =
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as `0x${string}`;

function createActiveBadgeLedgerService(tutorCount = SEASON_BADGE_ACTIVATION_MIN_TUTORS) {
  const repo = new BadgeLedgerRepository();
  const anchor = new SeasonMerkleAnchorAdapter({ mode: "dry-run" });
  const service = new BadgeLedgerService(repo, anchor);

  const bookings: SeasonBookingActivity[] = Array.from({ length: tutorCount }, (_, idx) => ({
    bookingId: `bk-sbt-${idx}`,
    tutorId: `tutor-${String(idx + 1).padStart(3, "0")}`,
    learnerId: `learner-${idx + 1}`,
    status: "completed",
    totalMinutes: 60,
    completedAt: "2027-04-15T10:00:00.000Z",
    refunded: false,
    hasOpenDispute: false,
  }));

  service.computeAndSaveSnapshot("2027-S1", "badge-admin-1", {
    rehearsal: false,
    activitiesOverride: bookings,
  });

  return service;
}

const SAMPLE_INTENT: SbtClaimIntent = {
  seasonId: "2027-S1",
  seasonIdOnChain: 20271,
  tutorPseudoId: keccak256(encodeAbiParameters(parseAbiParameters("string"), ["sample-pseudo"])),
  tierCode: "SEASON_TOP_1",
  merkleProof: [
    "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
  ],
};

describe("Erc5192SbtIssuer (W4-B SbtIssuerPort 구현)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("기본 off 모드에서는 available=false이며 prepareClaim/submitClaim 모두 DomainError(CONDITION_NOT_MET)로 차단한다", async () => {
    delete process.env.SEASON_SBT_MODE;
    delete process.env.SEASON_SBT_CHAIN_ID;
    delete process.env.SEASON_SBT_CONTRACT_ADDRESS;

    const issuer = createSbtIssuer();
    expect(issuer.available).toBe(false);

    await expect(issuer.prepareClaim("tutor-001", "2027-S1")).rejects.toMatchObject({
      code: "CONDITION_NOT_MET",
    });
    await expect(issuer.submitClaim(SAMPLE_INTENT)).rejects.toMatchObject({
      code: "CONDITION_NOT_MET",
    });
  });

  it("dry-run 모드에서는 available=true이며 네트워크 0으로 결정론적 tokenId·calldata·txHash를 반환한다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const ledger = createActiveBadgeLedgerService(32);

    const issuer = new Erc5192SbtIssuer({
      mode: "dry-run",
      badgeLedger: ledger,
    });

    expect(issuer.available).toBe(true);
    expect(issuer.contractAddress).toBe(DRY_RUN_SBT_CONTRACT);
    expect(issuer.chainId).toBe(BASE_SEPOLIA_CHAIN_ID);

    const intent = await issuer.prepareClaim("tutor-001", "2027-S1");
    expect(intent.seasonId).toBe("2027-S1");
    expect(intent.seasonIdOnChain).toBe(20271);
    expect(intent.tutorPseudoId).toMatch(/^0x[0-9a-f]{64}$/);
    expect(intent.merkleProof.length).toBeGreaterThan(0);

    const call = issuer.buildClaimCall(intent);
    const decoded = decodeFunctionData({
      abi: SEASON_SBT_ABI,
      data: call.calldata,
    });
    expect(decoded.functionName).toBe("claim");
    expect(decoded.args[0]).toBe(20271);
    expect(decoded.args[1]).toBe(intent.tutorPseudoId);

    const res1 = await issuer.submitClaim(intent);
    const res2 = await issuer.submitClaim(intent);
    expect(res1.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(res1.txHash).toBe(res2.txHash);
    expect(res1.tokenId).toBe(call.tokenId);
    expect(res1.tokenId).toBe(computeSbtTokenId(intent.seasonIdOnChain, intent.tutorPseudoId));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("Base 메인넷(chainId=8453) 및 미지원 체인은 생성자·환경변수·검증 함수 모두 즉시 거부한다", () => {
    expect(() => assertAllowedSbtChainId(BASE_MAINNET_CHAIN_ID)).toThrow(DomainError);
    expect(() => assertAllowedSbtChainId(1)).toThrow(DomainError);

    expect(
      () => new Erc5192SbtIssuer({ mode: "dry-run", chainId: BASE_MAINNET_CHAIN_ID }),
    ).toThrow(DomainError);

    process.env.SEASON_SBT_CHAIN_ID = String(BASE_MAINNET_CHAIN_ID);
    expect(() => new Erc5192SbtIssuer({ mode: "off" })).toThrow(DomainError);

    delete process.env.SEASON_SBT_CHAIN_ID;
    expect(
      () => new Erc5192SbtIssuer({ mode: "anvil", chainId: BASE_SEPOLIA_CHAIN_ID }),
    ).toThrow(DomainError);
    expect(
      () => new Erc5192SbtIssuer({ mode: "base-sepolia", chainId: LOCAL_ANVIL_CHAIN_ID }),
    ).toThrow(DomainError);
  });

  it("anvil(31337) 및 base-sepolia(84532) 모드는 contractAddress와 외부 주입 transport가 모두 있어야 활성화되며 콜백으로 제출한다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const incompleteAnvil = new Erc5192SbtIssuer({
      mode: "anvil",
      contractAddress: TEST_CONTRACT,
    });
    expect(incompleteAnvil.available).toBe(false);

    const captured: SbtClaimSubmitRequest[] = [];
    const anvilIssuer = new Erc5192SbtIssuer({
      mode: "anvil",
      contractAddress: TEST_CONTRACT,
      transport: async (req) => {
        captured.push(req);
        return { txHash: TEST_TX_HASH };
      },
    });
    expect(anvilIssuer.available).toBe(true);
    expect(anvilIssuer.chainId).toBe(LOCAL_ANVIL_CHAIN_ID);

    const anvilRes = await anvilIssuer.submitClaim(SAMPLE_INTENT);
    expect(anvilRes.txHash).toBe(TEST_TX_HASH);
    expect(anvilRes.tokenId).toBe(
      computeSbtTokenId(SAMPLE_INTENT.seasonIdOnChain, SAMPLE_INTENT.tutorPseudoId),
    );
    expect(captured).toHaveLength(1);
    expect(captured[0].chainId).toBe(LOCAL_ANVIL_CHAIN_ID);
    expect(captured[0].contractAddress).toBe(TEST_CONTRACT);
    expect(captured[0].calldata).toBe(encodeSbtClaimCalldata(SAMPLE_INTENT));

    const sepoliaLedger = createActiveBadgeLedgerService(30);
    await sepoliaLedger.recordAnchorReceipt("2027-S1", "badge-admin-1", {
      txHash: TEST_TX_HASH,
      chainId: BASE_SEPOLIA_CHAIN_ID,
    });

    const sepoliaIssuer = new Erc5192SbtIssuer({
      mode: "base-sepolia",
      contractAddress: TEST_CONTRACT,
      badgeLedger: sepoliaLedger,
      transport: async (req) => {
        expect(req.chainId).toBe(BASE_SEPOLIA_CHAIN_ID);
        return { txHash: TEST_TX_HASH };
      },
    });
    expect(sepoliaIssuer.available).toBe(true);

    const prepared = await sepoliaIssuer.prepareClaim("tutor-001", "2027-S1");
    const submitted = await sepoliaIssuer.submitClaim(prepared);
    expect(submitted.txHash).toBe(TEST_TX_HASH);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shadow/리허설 스냅샷(30명 미만)은 dry-run에서도 prepareClaim을 차단한다", async () => {
    const shadowLedger = createActiveBadgeLedgerService(10);
    const issuer = new Erc5192SbtIssuer({
      mode: "dry-run",
      badgeLedger: shadowLedger,
    });

    await expect(issuer.prepareClaim("tutor-001", "2027-S1")).rejects.toMatchObject({
      code: "CONDITION_NOT_MET",
    });
  });

  it("computeSbtTokenId는 Solidity uint256(keccak256(abi.encode(uint16, bytes32)))와 정확히 일치한다", () => {
    const pseudo =
      "0x2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f" as `0x${string}`;
    const expected = BigInt(
      keccak256(encodeAbiParameters(parseAbiParameters("uint16, bytes32"), [20271, pseudo])),
    ).toString(10);

    expect(computeSbtTokenId(20271, pseudo)).toBe(expected);
    expect(computeSbtTokenId(20271, pseudo)).not.toBe(computeSbtTokenId(20272, pseudo));
  });
});
