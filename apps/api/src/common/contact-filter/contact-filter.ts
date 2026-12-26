import { DomainError } from "../errors";

/**
 * 결제 전 협의방·학습방 메시지/파일 메모용 연락처·메신저·계좌번호 필터 (V5.1 D-V51-5/6).
 */

export type ContactInfoKind = "phone" | "kakao" | "account";

export interface ContactInfoDetectionResult {
  matched: boolean;
  kinds: ContactInfoKind[];
}

const PHONE_PATTERN = /01[016-9][-\s.]?\d{3,4}[-\s.]?\d{4}/g;
const KAKAO_PATTERN =
  /(?:(?:카톡|카카오톡|kakaoTalk|kakao|오픈채팅)\s*[:：]?\s*\S+|open\.kakao\.com\/\S+)/i;
const ACCOUNT_HYPHEN_PATTERN = /\b\d{2,6}-\d{2,6}-\d{4,8}\b/;
const ACCOUNT_BANK_PATTERN =
  /(?:국민|신한|우리|하나|농협|기업|카카오뱅크|토스뱅크|케이뱅크|부산|대구|경남|광주|전북|제주|수협|우체국|새마을|신협|SC제일|씨티|IBK|KB|NH|BNK)\s*(?:은행)?\s*[:：]?\s*\d[\d-]{7,}/i;

export function detectContactInfo(text: string): ContactInfoDetectionResult {
  if (!text || typeof text !== "string") {
    return { matched: false, kinds: [] };
  }

  const kinds: ContactInfoKind[] = [];
  const normalized = text.normalize("NFKC");

  const hasPhone = new RegExp(PHONE_PATTERN.source).test(normalized);
  if (hasPhone) {
    kinds.push("phone");
  }

  if (KAKAO_PATTERN.test(normalized)) {
    kinds.push("kakao");
  }

  // 휴대폰 번호 문자열을 제거한 뒤 계좌 패턴을 검사해 010-xxxx-xxxx 오탐을 방지한다.
  const withoutPhones = normalized.replace(PHONE_PATTERN, " ");
  if (ACCOUNT_HYPHEN_PATTERN.test(withoutPhones) || ACCOUNT_BANK_PATTERN.test(withoutPhones)) {
    kinds.push("account");
  }

  return {
    matched: kinds.length > 0,
    kinds,
  };
}

export function assertNoContactInfo(text: string): void {
  const result = detectContactInfo(text);
  if (result.matched) {
    throw new DomainError(
      "CONTACT_INFO_BLOCKED",
      "결제 전·학습방에서는 연락처·메신저 ID·계좌번호를 공유할 수 없습니다.",
    );
  }
}
