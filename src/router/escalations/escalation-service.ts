import AppError from '../shared/errors.js';
import type { EscalationRecord, EscalationReviewOutcome } from './escalation.js';
import type { SupportStore } from '../store/support-store.js';

export default class EscalationService {
  private readonly store: Pick<SupportStore, 'reviewEscalation'>;

  constructor(store: Pick<SupportStore, 'reviewEscalation'>) {
    this.store = store;
  }

  async review(id: string, outcome: EscalationReviewOutcome): Promise<EscalationRecord> {
    const escalation = await this.store.reviewEscalation(id, outcome);
    if (escalation === null) {
      throw new AppError(404, 'Escalation not found.');
    }
    return escalation;
  }
}
