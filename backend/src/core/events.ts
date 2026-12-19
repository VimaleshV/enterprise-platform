import { EventEmitter } from 'node:events';
import { logger } from './logger.js';

/**
 * Domain events: the ONLY way one module reacts to another module.
 * Modules never import each other's services or tables directly.
 *
 * Today this is in-process. To scale out, swap the implementation for
 * RabbitMQ / Redis Streams / SQS without changing any module code.
 */
export interface DomainEvents {
  'crm.deal.won': { dealId: string; customerId: string; customerName: string; amount: number; userId: string };
  'recruitment.candidate.hired': { candidateId: string; name: string; email: string; department: string; userId: string };
  'finance.invoice.paid': { invoiceId: string; amount: number; userId: string };
}

type Handler<K extends keyof DomainEvents> = (payload: DomainEvents[K]) => Promise<void> | void;

class EventBus {
  private emitter = new EventEmitter();

  on<K extends keyof DomainEvents>(event: K, handler: Handler<K>) {
    this.emitter.on(event, async (payload: DomainEvents[K]) => {
      try {
        await handler(payload);
      } catch (err) {
        // A failing subscriber must never break the publisher's request.
        logger.error({ err, event }, 'event handler failed');
      }
    });
  }

  emit<K extends keyof DomainEvents>(event: K, payload: DomainEvents[K]) {
    logger.info({ event }, 'domain event');
    this.emitter.emit(event, payload);
  }
}

export const bus = new EventBus();
