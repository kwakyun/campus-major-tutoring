export interface TutorCareerItem {
  label: string;
  verified?: boolean;
}

export interface TutorProfileRecord {
  userId: string;
  selfReportedSchool: string | null;
  selfReportedMajor: string | null;
  selfReportedCareer: TutorCareerItem[];
  updatedAt: string;
}

export interface UpsertTutorProfileRecordInput {
  selfReportedSchool?: string;
  selfReportedMajor?: string;
  selfReportedCareer?: TutorCareerItem[];
}

export interface TutorProfileRepositoryPort {
  upsert(userId: string, input: UpsertTutorProfileRecordInput): Promise<TutorProfileRecord>;
  findByUserId(userId: string): Promise<TutorProfileRecord | undefined>;
}

export const TUTOR_PROFILE_REPOSITORY = Symbol("TUTOR_PROFILE_REPOSITORY");
