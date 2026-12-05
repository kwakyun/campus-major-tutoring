export interface ReviewRecord {
  id: string;
  bookingId: string;
  courseId: string;
  tutorId: string;
  learnerId: string;
  learnerDisplayName: string;
  rating: number;
  tags: string[];
  comment: string | null;
  isHidden: boolean;
  createdAt: string;
}

export interface CreateReviewInput {
  rating?: number;
  tags?: string[];
  comment?: string | null;
}

export interface TutorReviewStats {
  tutorId: string;
  reviewCount: number;
  averageRating: number | null;
}
