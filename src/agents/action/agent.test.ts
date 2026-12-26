import { describe, expect, it } from 'vitest';
import { parseActionProposal } from './agent.js';

describe('parseActionProposal', () => {
  it('parses a plain or fenced JSON proposal', () => {
    const proposal = {
      actionType: 'refund',
      parameters: { amount: 20 },
      rationale: 'Duplicate charge confirmed.',
    };

    expect(parseActionProposal(JSON.stringify(proposal))).toEqual(proposal);
    expect(parseActionProposal(`\`\`\`json\n${JSON.stringify(proposal)}\n\`\`\``)).toEqual(
      proposal,
    );
  });

  it('rejects non-JSON output', () => {
    expect(() => parseActionProposal('I will refund the customer.')).toThrow('invalid JSON');
  });

  it('rejects invalid action types and missing fields', () => {
    expect(() =>
      parseActionProposal(JSON.stringify({ actionType: 'delete_account', parameters: {} })),
    ).toThrow('invalid action proposal');
    expect(() =>
      parseActionProposal(JSON.stringify({ actionType: 'refund', parameters: {} })),
    ).toThrow('invalid action proposal');
  });
});
