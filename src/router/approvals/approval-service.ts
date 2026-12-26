import AppError from '../shared/errors.js';
import editDistance from './edit-distance.js';
import type { ApprovalRecord, ApprovalStatus } from './approval.js';
import type { SideEffects } from './side-effects.js';
import type { ApprovalStore } from '../store/support-store.js';

export interface ApprovalDecisionInput {
  readonly decision: 'approve' | 'reject';
  readonly finalText?: string;
  readonly reviewer?: string;
}

export interface ApprovalDecisionResult {
  readonly approval: ApprovalRecord;
  readonly executed: boolean;
}

export class ApprovalService {
  private readonly store: ApprovalStore;
  private readonly sideEffects: SideEffects;

  constructor(store: ApprovalStore, sideEffects: SideEffects) {
    this.store = store;
    this.sideEffects = sideEffects;
  }

  async list(status?: ApprovalStatus): Promise<ApprovalRecord[]> {
    return this.store.listApprovals(status);
  }

  async get(id: string): Promise<ApprovalRecord> {
    const approval = await this.store.getApproval(id);
    if (approval === null) {
      throw new AppError(404, 'Approval not found.');
    }
    return approval;
  }

  async decide(id: string, input: ApprovalDecisionInput): Promise<ApprovalDecisionResult> {
    const existing = await this.get(id);
    if (existing.status !== 'pending') {
      throw new AppError(409, 'Approval has already been decided.');
    }

    const reviewer = input.reviewer?.trim() || null;

    if (input.decision === 'reject') {
      const rejected = await this.store.resolveApproval({
        id,
        decision: 'rejected',
        finalText: null,
        reviewer,
        editDistance: null,
        ticketStatus: 'rejected',
      });
      if (rejected === null) {
        throw new AppError(409, 'Approval has already been decided.');
      }
      return { approval: rejected, executed: false };
    }

    if (existing.kind === 'action') {
      if (existing.actionPayload === null) {
        throw new Error('Action approval is missing its proposal.');
      }
      const approved = await this.store.resolveApproval({
        id,
        decision: 'approved',
        finalText: null,
        reviewer,
        editDistance: null,
        ticketStatus: 'action_executed',
      });
      if (approved === null) {
        throw new AppError(409, 'Approval has already been decided.');
      }
      const executionResult = await this.sideEffects.executeAction(
        approved.ticketId,
        existing.actionPayload,
      );
      const executed = await this.store.markApprovalExecuted(id, executionResult);
      return { approval: executed ?? approved, executed: true };
    }

    const proposedText = existing.proposedText ?? '';
    const finalText = input.finalText ?? proposedText;
    if (finalText.trim().length === 0) {
      throw new AppError(400, 'finalText must not be empty.');
    }
    const updated = await this.store.resolveApproval({
      id,
      decision: 'approved',
      finalText,
      reviewer,
      editDistance: editDistance(proposedText, finalText),
      ticketStatus: existing.kind === 'reply' ? 'reply_sent' : 'handed_to_human',
    });
    if (updated === null) {
      throw new AppError(409, 'Approval has already been decided.');
    }

    if (existing.kind === 'reply') {
      await this.sideEffects.sendReply(updated.ticketId, finalText);
      const executed = await this.store.markApprovalExecuted(id, { sent: true });
      return { approval: executed ?? updated, executed: true };
    }

    return { approval: updated, executed: false };
  }
}
