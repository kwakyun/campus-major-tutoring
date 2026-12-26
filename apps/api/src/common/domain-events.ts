import { Injectable } from "@nestjs/common";

/**
 * 도메인 이벤트 공통 필드 (명세서 IMP-05 6.1).
 * M3 이후 블록체인 이벤트 인덱서가 발행하는 이벤트도 같은 규칙(eventType, eventId, occurredAt)을 따른다.
 */
export interface DomainEvent {
  eventType: string;
  eventId: string;
  occurredAt: string;
}

export interface BookingCreatedEvent extends DomainEvent {
  eventType: "BookingCreated";
  bookingId: string;
  conversationId: string;
  proposalId: string;
  tutorId: string;
  learnerId: string;
  scheduledStart: string;
  scheduledEnd: string;
  agreedPriceAmount: number;
}

type Handler<E extends DomainEvent> = (event: E) => void | Promise<void>;

/**
 * 프로세스 내 순차 비동기 이벤트 버스.
 * IMP-05-R3: 발행자가 응답하기 전에 모든 구독자 처리가 끝나도록 순차 await한다.
 * IMP-05-R7: M0~M2는 같은 트랜잭션에서 처리하고, M3에서 아웃박스 패턴으로 교체한다.
 */
@Injectable()
export class DomainEventBus {
  private readonly handlers = new Map<string, Handler<DomainEvent>[]>();

  subscribe<E extends DomainEvent>(eventType: E["eventType"], handler: Handler<E>): void {
    const list = this.handlers.get(eventType) ?? [];
    list.push(handler as Handler<DomainEvent>);
    this.handlers.set(eventType, list);
  }

  async publish<E extends DomainEvent>(event: E): Promise<void> {
    for (const handler of this.handlers.get(event.eventType) ?? []) {
      await handler(event);
    }
  }
}
