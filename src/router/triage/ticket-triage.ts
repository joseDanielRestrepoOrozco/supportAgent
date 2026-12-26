import { randomUUID } from 'node:crypto';
import type { TicketRoute, TicketRouter } from '../classification/ticket-router.js';
import type { ActionAgent, ActionProposal, TextAgent } from '../shared/agents.js';
import type { SaveTriageInput, SupportStore } from '../store/support-store.js';
import type { TicketStatus } from './ticket.js';

export interface TriageAgents {
  readonly faq: TextAgent;
  readonly diagnostic: TextAgent;
  readonly action: ActionAgent;
}

export interface TriageTicketInput {
  readonly ticketId?: string;
  readonly customerId: string;
  readonly message: string;
}

export type TriageRoute = Pick<TicketRoute, 'type'>;

export type TriageResult =
  | {
      readonly status: 'draft_pending_approval';
      readonly ticketId: string;
      readonly route: TriageRoute;
      readonly approvalId: string;
      readonly draft: string;
    }
  | {
      readonly status: 'diagnostic_draft';
      readonly ticketId: string;
      readonly route: TriageRoute;
      readonly approvalId: string;
      readonly escalationId: string;
      readonly draft: string;
    }
  | {
      readonly status: 'escalated';
      readonly ticketId: string;
      readonly route: TriageRoute;
      readonly escalationId: string;
      readonly summary: string;
    }
  | {
      readonly status: 'action_pending_approval';
      readonly ticketId: string;
      readonly route: TriageRoute;
      readonly approvalId: string;
      readonly action: ActionProposal;
    };

export interface TriageTicketDependencies {
  readonly router: TicketRouter;
  readonly agents: TriageAgents;
  readonly store: Pick<SupportStore, 'saveTriage' | 'getCustomer'>;
  readonly generateId?: () => string;
}

function newTicketInput(
  ticketId: string,
  input: TriageTicketInput,
  route: TicketRoute,
  status: TicketStatus,
): SaveTriageInput['ticket'] {
  return {
    id: ticketId,
    customerId: input.customerId,
    message: input.message,
    routeType: route.type,
    confidence: route.confidence,
    probabilities: route.probabilities,
    needsReview: route.needsReview,
    status,
  };
}

export class TriageTicketUseCase {
  private readonly router: TicketRouter;
  private readonly agents: TriageAgents;
  private readonly store: Pick<SupportStore, 'saveTriage' | 'getCustomer'>;
  private readonly generateId: () => string;

  constructor(dependencies: TriageTicketDependencies) {
    this.router = dependencies.router;
    this.agents = dependencies.agents;
    this.store = dependencies.store;
    this.generateId = dependencies.generateId ?? randomUUID;
  }

  async execute(input: TriageTicketInput): Promise<TriageResult> {
    const route = await this.router.route(input.message);
    const publicRoute: TriageRoute = { type: route.type };
    const ticketId = input.ticketId ?? this.generateId();

    switch (route.type) {
      case 'faq': {
        const draft = await this.agents.faq.answer(input.message);
        const approvalId = this.generateId();
        await this.store.saveTriage({
          ticket: newTicketInput(ticketId, input, route, 'draft_pending_approval'),
          approval: {
            id: approvalId,
            ticketId,
            kind: 'reply',
            proposedText: draft,
            actionPayload: null,
          },
        });
        return {
          status: 'draft_pending_approval',
          ticketId,
          route: publicRoute,
          approvalId,
          draft,
        };
      }

      case 'technical': {
        const prompt = `Customer ID: ${input.customerId}\nTicket message:\n${input.message}`;
        const draft = await this.agents.diagnostic.answer(prompt);
        const approvalId = this.generateId();
        const escalationId = this.generateId();
        await this.store.saveTriage({
          ticket: newTicketInput(ticketId, input, route, 'diagnostic_draft'),
          approval: {
            id: approvalId,
            ticketId,
            kind: 'diagnostic_draft',
            proposedText: draft,
            actionPayload: null,
          },
          escalation: {
            id: escalationId,
            ticketId,
            summary: `Technical issue from customer ${input.customerId}: ${input.message}`,
            reason: 'technical',
          },
        });
        return {
          status: 'diagnostic_draft',
          ticketId,
          route: publicRoute,
          approvalId,
          escalationId,
          draft,
        };
      }

      case 'complaint': {
        const customer = await this.store.getCustomer(input.customerId);
        const customerLabel =
          customer === null ? input.customerId : `${customer.name} (${customer.plan})`;
        const summary = `Complaint from customer ${customerLabel}: ${input.message}`;
        const escalationId = this.generateId();
        await this.store.saveTriage({
          ticket: newTicketInput(ticketId, input, route, 'escalated'),
          escalation: {
            id: escalationId,
            ticketId,
            summary,
            reason: 'complaint',
          },
        });
        return { status: 'escalated', ticketId, route: publicRoute, escalationId, summary };
      }

      case 'action': {
        const action = await this.agents.action.propose({
          customerId: input.customerId,
          message: input.message,
        });
        const approvalId = this.generateId();
        await this.store.saveTriage({
          ticket: newTicketInput(ticketId, input, route, 'action_pending_approval'),
          approval: {
            id: approvalId,
            ticketId,
            kind: 'action',
            proposedText: null,
            actionPayload: action,
          },
        });
        return {
          status: 'action_pending_approval',
          ticketId,
          route: publicRoute,
          approvalId,
          action,
        };
      }

      default:
        throw new Error(`Unsupported ticket route: ${String(route.type)}`);
    }
  }
}
