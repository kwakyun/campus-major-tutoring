export interface NormalizedSearchQuery {
  raw: string;
  normalized: string; // trim·소문자·전각→반각·연속 공백 1개
  terms: string[]; // 공백 분리 토큰
  expandedTerms: string[]; // 원 토큰 + 동의어(중복 제거)
}

export const SEARCH_WEIGHTS = {
  title: 3,
  customTopic: 3,
  subjectName: 2,
  description: 1,
  category: 0.5,
} as const;

/** 동결 초기 사전(대소문자 무시) — 추가만 가능, 삭제·의미 변경 금지 */
export const SEARCH_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  자구: ["자료구조", "알고리즘"],
  자료구조: ["자구", "알고리즘", "data structure", "algorithm"],
  os: ["운영체제"],
  운영체제: ["os", "operating system"],
  피그마: ["figma", "ui", "ux", "디자인"],
  figma: ["피그마", "ui", "ux"],
  회귀: ["회귀분석", "통계", "r", "파이썬"],
  회귀분석: ["회귀", "통계"],
  파이썬: ["python", "데이터분석"],
  python: ["파이썬"],
  db: ["데이터베이스", "sql"],
  데이터베이스: ["db", "sql"],
  알고: ["알고리즘"],
  오픽: ["opic", "영어회화"],
};

export function normalizeSearchQuery(raw: string | null | undefined): NormalizedSearchQuery {
  const safeRaw = typeof raw === "string" ? raw : "";
  const normalized = safeRaw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return {
      raw: safeRaw,
      normalized: "",
      terms: [],
      expandedTerms: [],
    };
  }

  const terms = normalized.split(" ").filter((t) => t.length > 0);
  const expandedSet = new Set<string>();

  for (const term of terms) {
    expandedSet.add(term);
    const synonyms = SEARCH_SYNONYMS[term];
    if (synonyms) {
      for (const syn of synonyms) {
        const normSyn = syn.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
        if (normSyn) expandedSet.add(normSyn);
      }
    }
  }

  const fullPhraseSynonyms = SEARCH_SYNONYMS[normalized];
  if (fullPhraseSynonyms) {
    for (const syn of fullPhraseSynonyms) {
      const normSyn = syn.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
      if (normSyn) expandedSet.add(normSyn);
    }
  }

  return {
    raw: safeRaw,
    normalized,
    terms,
    expandedTerms: [...expandedSet],
  };
}
