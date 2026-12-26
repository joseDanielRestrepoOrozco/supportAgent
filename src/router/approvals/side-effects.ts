import type { ActionProposal } from '../shared/agents.js';

export interface SideEffects {
  sendReply(ticketId: string, text: string): Promise<void>;
  executeAction(ticketId: string, proposal: ActionProposal): Promise<Record<string, unknown>>;
}

export function createConsoleSideEffects(
  write: (line: string) => void = (line) => {
    process.stdout.write(line);
  },
): SideEffects {
  return {
    async sendReply(ticketId, text) {
      write(`${JSON.stringify({ event: 'reply.sent', ticketId, text })}\n`);
    },
    async executeAction(ticketId, proposal) {
      const result = {
        executed: true,
        actionType: proposal.actionType,
        parameters: proposal.parameters,
        executedAt: new Date().toISOString(),
      };
      write(`${JSON.stringify({ event: 'action.executed', ticketId, proposal })}\n`);
      return result;
    },
  };
}
