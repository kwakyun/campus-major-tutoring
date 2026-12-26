import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { ResettableForTest } from "../../common/resettable";
import { CreateReviewRecordInput, ReviewRepositoryPort } from "./review.repository.port";
import { ReviewRecord } from "./reviews.types";

const SEED_REVIEWS: ReviewRecord[] = [
  {
    id: "review-seed-1",
    bookingId: "bk-seed-completed-1",
    courseId: "course-seed-econ-1",
    tutorId: "seed-tutor-0001",
    learnerId: "seed-learner-enrolled-0001",
    learnerDisplayName: "재학생 학습자",
    rating: 5,
    tags: ["친절한 설명", "핵심 개념 정리", "시간 엄수"],
    comment: "수요공급 그래프 이동 요인을 1시간 만에 깔끔하게 정리해주셔서 중간고사 대비에 큰 도움이 되었습니다.",
    isHidden: false,
    createdAt: "2026-01-15T10:00:00.000Z",
  },
  {
    id: "review-seed-2",
    bookingId: "bk-seed-completed-2",
    courseId: "course-seed-cs-1",
    tutorId: "seed-tutor-0003",
    learnerId: "seed-learner-prep-0001",
    learnerDisplayName: "학생 학습자",
    rating: 5,
    tags: ["실습 중심", "맞춤 피드백"],
    comment: "연결리스트와 트리 순회 코드를 직접 같이 짜보며 이해할 수 있어 좋았습니다.",
    isHidden: false,
    createdAt: "2026-01-20T14:30:00.000Z",
  },
];

@Injectable()
export class InMemoryReviewRepository implements ReviewRepositoryPort, ResettableForTest {
  private reviews = new Map<string, ReviewRecord>();
  private bookingIds = new Set<string>();
  private seq = 1000;

  constructor() {
    this.resetForTest();
  }

  resetForTest(): void {
    this.reviews = new Map();
    this.bookingIds = new Set();
    this.seq = 1000;

    for (const seed of SEED_REVIEWS) {
      this.reviews.set(seed.id, { ...seed, tags: [...seed.tags] });
      this.bookingIds.add(seed.bookingId);
    }
  }

  async create(input: CreateReviewRecordInput): Promise<ReviewRecord> {
    if (this.bookingIds.has(input.bookingId)) {
      throw new DomainError("CONDITION_NOT_MET", "이미 이 예약에 대한 후기를 작성했습니다.");
    }

    const record: ReviewRecord = {
      ...input,
      id: `review-${this.seq++}`,
      tags: [...input.tags],
      createdAt: new Date().toISOString(),
    };

    this.reviews.set(record.id, record);
    this.bookingIds.add(record.bookingId);
    return record;
  }

  async findById(id: string): Promise<ReviewRecord | undefined> {
    return this.reviews.get(id);
  }

  async findByBookingId(bookingId: string): Promise<ReviewRecord | undefined> {
    for (const review of this.reviews.values()) {
      if (review.bookingId === bookingId) return review;
    }
    return undefined;
  }

  async listByCourse(courseId: string, includeHidden = false): Promise<ReviewRecord[]> {
    return [...this.reviews.values()]
      .filter((r) => r.courseId === courseId && (includeHidden || !r.isHidden))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listByTutor(tutorId: string, includeHidden = false): Promise<ReviewRecord[]> {
    return [...this.reviews.values()]
      .filter((r) => r.tutorId === tutorId && (includeHidden || !r.isHidden))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listByLearner(learnerId: string): Promise<ReviewRecord[]> {
    return [...this.reviews.values()]
      .filter((r) => r.learnerId === learnerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listAllForAdmin(): Promise<ReviewRecord[]> {
    return [...this.reviews.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateVisibility(id: string, isHidden: boolean): Promise<ReviewRecord | undefined> {
    const record = this.reviews.get(id);
    if (!record) return undefined;
    record.isHidden = isHidden;
    return record;
  }
}
