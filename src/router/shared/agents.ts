import { z } from 'zod';

export const actionProposalSchema = z.object({
  actionType: z.enum(['refund', 'plan_change', 'cancellation']),
  parameters: z.record(z.string(), z.unknown()),
  rationale: z.string().min(1),
});
export type ActionProposal = z.infer<typeof actionProposalSchema>;

export interface ActionProposalInput {
  readonly customerId: string;
  readonly message: string;
}

export interface TextAgent {
  answer(prompt: string): Promise<string>;
}

export interface ActionAgent {
  propose(input: ActionProposalInput): Promise<ActionProposal>;
}
