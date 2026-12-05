import { Injectable } from "@nestjs/common";

/**
 * 도메인 계층과 저장소 트랜잭션 경계를 분리하는 UnitOfWork 포트.
 * InMemory 구현은 함수를 즉시 실행하며, Postgres 구현은 단일 DB 트랜잭션 안에서 실행한다.
 */
export interface UnitOfWork {
  runInTransaction<T>(fn: () => Promise<T> | T): Promise<T>;
}

export const UNIT_OF_WORK = Symbol("UNIT_OF_WORK");

@Injectable()
export class InMemoryUnitOfWork implements UnitOfWork {
  async runInTransaction<T>(fn: () => Promise<T> | T): Promise<T> {
    return await fn();
  }
}
