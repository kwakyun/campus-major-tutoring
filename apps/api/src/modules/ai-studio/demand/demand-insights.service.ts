import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import {
  normalizeSearchQuery,
  SEARCH_SYNONYMS,
} from "../../../common/search/query-normalizer";
import { CourseService } from "../../course/course.service";
import type { CourseRecord } from "../../course/course.types";
import { MatchingService } from "../../matching/matching.service";
import { ReferenceService } from "../../reference/reference.service";

export interface DemandInsightCluster {
  clusterId: string;
  label: string;
  keywords: string[];
  requestCount: number;
  waitlistCount: number;
  medianBudget: number | null;
  openCourseCount: number;
  matchScore: number;
  reasonCodes: string[];
}

export interface DemandInsightList {
  items: DemandInsightCluster[];
  generatedAt: string;
  windowDays: number;
  modelVersion: string;
}

const DEMAND_WINDOW_DAYS = 30;
const MIN_CLUSTER_SAMPLE_COUNT = 3;
const MAX_OPEN_COURSE_GAP_COUNT = 1;
const DEMAND_MODEL_VERSION = "rule-cluster-v1";

/**
 * W1 SEARCH_SYNONYMS 기반 대표 클러스터 키 정규화 테이블.
 */
const CANONICAL_SYNONYM_MAP: Readonly<Record<string, string>> = {
  자구: "자료구조",
  자료구조: "자료구조",
  "data structure": "자료구조",
  알고: "알고리즘",
  알고리즘: "알고리즘",
  algorithm: "알고리즘",
  os: "운영체제",
  운영체제: "운영체제",
  "operating system": "운영체제",
  피그마: "피그마",
  figma: "피그마",
  회귀: "회귀분석",
  회귀분석: "회귀분석",
  파이썬: "파이썬",
  python: "파이썬",
  db: "데이터베이스",
  데이터베이스: "데이터베이스",
  sql: "데이터베이스",
  오픽: "오픽",
  opic: "오픽",
};

const STOPWORDS = new Set<string>([
  "배우고",
  "싶습니다",
  "싶어요",
  "시작하고",
  "수업",
  "과외",
  "튜터링",
  "전공",
  "기초",
  "기초부터",
  "입문",
  "중급",
  "심화",
  "완성",
  "대비",
  "준비",
  "공부",
  "따라가기",
  "어려워서",
  "다시",
  "혼자",
  "위해",
  "관련",
  "도움",
  "부탁",
  "합니다",
  "원합니다",
  "필요합니다",
  "1개월",
  "단기",
  "집중",
]);

function stripKoreanParticles(token: string): string {
  const cleaned = token.replace(/[^a-z0-9가-힣+#.-]/gi, "").trim();
  if (cleaned.length <= 2) return cleaned;
  return cleaned.replace(
    /(에서|부터|까지|으로|에게|하고|처럼|보다|은|는|이|가|을|를|의|로|와|과|도|만)$/,
    "",
  );
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return Math.round(sorted[mid]);
  }
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * AI① 수요 인사이트 서비스 (Pro 튜터 전용, 규칙 기반 클러스터링).
 * - 타 모듈의 export된 서비스(MatchingService, CourseService, ReferenceService)만 호출(B1 준수).
 * - 최근 30일 학습 요청·대기·공개 수업을 집계하며, 표본 ≥ 3건 && 개설 수업 0~1건만 수요 갭으로 노출한다.
 * - 원문 요청(goal)이나 학습자 식별자는 절대 노출하지 않고 정규화된 라벨·집계치만 반환한다.
 */
@Injectable()
export class DemandInsightsService {
  constructor(
    private readonly matching: MatchingService,
    private readonly courses: CourseService,
    private readonly reference: ReferenceService,
  ) {}

  async getInsights(lifeZoneId?: string, now: Date = new Date()): Promise<DemandInsightList> {
    const normalizedZone = lifeZoneId?.trim() || undefined;
    if (normalizedZone) {
      this.reference.requireLifeZone(normalizedZone);
    }

    const cutoffMs = now.getTime() - DEMAND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const [allRequests, allWaitlists, openCourses] = await Promise.all([
      this.matching.listRequestsForAdmin(),
      this.matching.listWaitlistForAdmin(),
      this.collectAllPublicCourses(normalizedZone),
    ]);
    const recentRequests = allRequests.filter((req) => {
      if (req.status === "withdrawn") return false;
      if (normalizedZone && req.lifeZoneId !== normalizedZone) return false;
      const createdMs = new Date(req.createdAt).getTime();
      return Number.isFinite(createdMs) && createdMs >= cutoffMs;
    });

    const activeWaitlists = allWaitlists.filter(
      (w) => w.status === "open" || w.status === "notified",
    );
    const waitlistByRequestId = new Map<string, number>();
    for (const entry of activeWaitlists) {
      waitlistByRequestId.set(
        entry.learningRequestId,
        (waitlistByRequestId.get(entry.learningRequestId) ?? 0) + 1,
      );
    }

    const subjectNameById = new Map(
      this.reference.listSubjects().map((s) => [s.id, s.name]),
    );

    const clusters = new Map<
      string,
      {
        canonicalKey: string;
        keywordCounts: Map<string, number>;
        expandedTerms: Set<string>;
        requestCount: number;
        waitlistCount: number;
        budgets: number[];
      }
    >();

    for (const req of recentRequests) {
      const extracted = this.extractTopicTerms(req.goal);
      if (extracted.tokens.length === 0) continue;

      const clusterKey = extracted.canonicalKey;
      let bucket = clusters.get(clusterKey);
      if (!bucket) {
        bucket = {
          canonicalKey: clusterKey,
          keywordCounts: new Map<string, number>(),
          expandedTerms: new Set<string>([clusterKey]),
          requestCount: 0,
          waitlistCount: 0,
          budgets: [],
        };
        clusters.set(clusterKey, bucket);
      }

      bucket.requestCount += 1;
      bucket.waitlistCount += waitlistByRequestId.get(req.id) ?? 0;

      if (
        typeof req.totalBudgetAmount === "number" &&
        Number.isFinite(req.totalBudgetAmount) &&
        req.totalBudgetAmount > 0
      ) {
        bucket.budgets.push(req.totalBudgetAmount);
      }

      for (const token of extracted.tokens) {
        bucket.keywordCounts.set(token, (bucket.keywordCounts.get(token) ?? 0) + 1);
      }
      for (const term of extracted.expandedTerms) {
        bucket.expandedTerms.add(term);
      }
    }

    const items: DemandInsightCluster[] = [];

    for (const bucket of clusters.values()) {
      // 프라이버시·통계 최소 표본(≥ 3건) 미만은 노출 금지
      if (bucket.requestCount < MIN_CLUSTER_SAMPLE_COUNT) continue;

      const openCourseCount = this.countMatchingOpenCourses(
        openCourses,
        subjectNameById,
        this.getClusterMatchTerms(bucket.canonicalKey),
      );

      // 개설 수업 0~1개인 수요 갭만 추천 카드로 노출
      if (openCourseCount > MAX_OPEN_COURSE_GAP_COUNT) continue;

      // 단일 학습자 원문 단어 유출 방지: 최소 2건 이상 공통 등장한 키워드만 집계 노출
      const topKeywords = [...bucket.keywordCounts.entries()]
        .filter(([, count]) => count >= 2)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([kw]) => kw)
        .slice(0, 5);

      const keywords = topKeywords.includes(bucket.canonicalKey)
        ? topKeywords
        : [bucket.canonicalKey, ...topKeywords].slice(0, 5);

      const medianBudget = computeMedian(bucket.budgets);
      const reasonCodes: string[] = ["DEMAND_HIGH_REQUESTS"];
      if (openCourseCount === 0) {
        reasonCodes.push("SUPPLY_GAP_ZERO_COURSES");
      } else {
        reasonCodes.push("SUPPLY_GAP_LOW_SUPPLY");
      }
      if (bucket.waitlistCount > 0) {
        reasonCodes.push("WAITLIST_BACKLOG");
      }
      if (medianBudget !== null) {
        reasonCodes.push("BUDGET_SIGNAL_AVAILABLE");
      }

      const rawScore =
        45 +
        Math.min(bucket.requestCount * 7, 30) +
        (openCourseCount === 0 ? 15 : 6) +
        Math.min(bucket.waitlistCount * 4, 10) +
        (medianBudget !== null ? 3 : 0);
      const matchScore = Math.min(100, Number(rawScore.toFixed(1)));

      const hash = createHash("sha256")
        .update(`${normalizedZone ?? "all"}:${bucket.canonicalKey}`)
        .digest("hex")
        .slice(0, 10);

      items.push({
        clusterId: `cluster-${hash}`,
        label: `${bucket.canonicalKey} 집중 수요`,
        keywords,
        requestCount: bucket.requestCount,
        waitlistCount: bucket.waitlistCount,
        medianBudget,
        openCourseCount,
        matchScore,
        reasonCodes,
      });
    }

    items.sort(
      (a, b) =>
        b.matchScore - a.matchScore ||
        b.requestCount - a.requestCount ||
        a.clusterId.localeCompare(b.clusterId),
    );

    return {
      items,
      generatedAt: now.toISOString(),
      windowDays: DEMAND_WINDOW_DAYS,
      modelVersion: DEMAND_MODEL_VERSION,
    };
  }

  private extractTopicTerms(goal: string): {
    canonicalKey: string;
    tokens: string[];
    expandedTerms: string[];
  } {
    const normalized = normalizeSearchQuery(goal);
    const cleanedTokens: string[] = [];
    const expanded = new Set<string>(normalized.expandedTerms);

    for (const rawToken of normalized.terms) {
      const stripped = stripKoreanParticles(rawToken);
      if (!stripped || stripped.length < 2 || STOPWORDS.has(stripped)) continue;

      const canonical = CANONICAL_SYNONYM_MAP[stripped] ?? stripped;
      cleanedTokens.push(canonical);
      expanded.add(stripped);
      expanded.add(canonical);

      const syns = SEARCH_SYNONYMS[stripped] ?? SEARCH_SYNONYMS[canonical];
      if (syns) {
        for (const syn of syns) {
          expanded.add(syn.toLowerCase());
        }
      }
    }

    const uniqueTokens = [...new Set(cleanedTokens)];
    const canonicalFromSynonyms = uniqueTokens.find((t) =>
      Object.values(CANONICAL_SYNONYM_MAP).includes(t),
    );
    const canonicalKey = canonicalFromSynonyms ?? uniqueTokens[0] ?? "";

    return {
      canonicalKey,
      tokens: uniqueTokens,
      expandedTerms: [...expanded],
    };
  }

  private async collectAllPublicCourses(lifeZoneId?: string): Promise<CourseRecord[]> {
    const collected: CourseRecord[] = [];
    let cursor: string | undefined;

    for (let page = 0; page < 10; page += 1) {
      const res = await this.courses.listPublic({
        lifeZoneId,
        cursor,
        limit: 50,
      });
      collected.push(...res.items);
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }

    return collected;
  }

  private getClusterMatchTerms(canonicalKey: string): string[] {
    const terms = new Set<string>([canonicalKey]);
    for (const [alias, canonical] of Object.entries(CANONICAL_SYNONYM_MAP)) {
      if (canonical === canonicalKey) {
        terms.add(alias.toLowerCase());
      }
    }
    return [...terms].filter((t) => t.length >= 2);
  }

  private countMatchingOpenCourses(
    courses: CourseRecord[],
    subjectNameById: Map<string, string>,
    clusterTerms: string[],
  ): number {
    let matches = 0;

    for (const course of courses) {
      const subjectName = subjectNameById.get(course.subjectId) ?? "";
      const searchable = normalizeSearchQuery(
        [
          course.customTopic ?? "",
          course.learningGoal,
          course.sampleDescription ?? "",
          subjectName,
        ].join(" "),
      );

      const haystack = searchable.normalized;
      const expandedSet = new Set(searchable.expandedTerms);
      const tokenSet = new Set(searchable.terms.map((t) => stripKoreanParticles(t)));

      const hit = clusterTerms.some((term) => {
        if (/^[a-z0-9]{1,2}$/.test(term)) {
          return tokenSet.has(term) || expandedSet.has(term);
        }
        return tokenSet.has(term) || expandedSet.has(term) || haystack.includes(term);
      });
      if (hit) {
        matches += 1;
      }
    }

    return matches;
  }
}
