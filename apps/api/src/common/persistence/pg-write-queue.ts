import type { PgPoolService } from "./postgres";

/**
 * 동기 포트 호환 계층을 위한 PostgreSQL write-through 직렬화 큐.
 *
 * 동일한 PgPoolService 인스턴스에 속한 모든 PG 저장소가 하나의 FIFO 체인을 공유해
 * 교차 저장소 외래키 순서(예: bookings -> booking_time_holds -> payment_obligations)를 보존한다.
 */
class PgWriteQueue {
  private tail: Promise<void> = Promise.resolve();
  private lastError: unknown = null;

  enqueue(task: () => Promise<void>): void {
    const next = this.tail.then(async () => {
      try {
        await task();
      } catch (error) {
        this.lastError = error;
      }
    });
    this.tail = next;
  }

  async flush(): Promise<void> {
    await this.tail;
    if (this.lastError !== null) {
      const err = this.lastError;
      this.lastError = null;
      throw err;
    }
  }

  clearError(): void {
    this.lastError = null;
  }
}

const queuesByPool = new WeakMap<PgPoolService, PgWriteQueue>();

function getQueue(pool: PgPoolService): PgWriteQueue {
  let queue = queuesByPool.get(pool);
  if (!queue) {
    queue = new PgWriteQueue();
    queuesByPool.set(pool, queue);
  }
  return queue;
}

export function enqueuePgWrite(pool: PgPoolService, task: () => Promise<void>): void {
  if (!pool.isEnabled()) return;
  getQueue(pool).enqueue(task);
}

export async function flushPgWrites(pool: PgPoolService): Promise<void> {
  if (!pool.isEnabled()) return;
  await getQueue(pool).flush();
}
