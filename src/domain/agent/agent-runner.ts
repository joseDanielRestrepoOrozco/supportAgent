import type { AgentRequest } from './agent-request.js';
import type { AgentResult } from './agent-result.js';

export interface AgentRunner {
  run(request: AgentRequest): Promise<AgentResult>;
}
