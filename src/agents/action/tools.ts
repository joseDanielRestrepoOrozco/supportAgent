import type { LlmTool } from '../../core/llm/index.js';
import type { SupportDataReader } from '../../router/store/support-store.js';
import { createGetCustomerTool, createSearchSimilarTicketsTool } from '../shared/support-tools.js';

export default function createActionTools(store: SupportDataReader): readonly LlmTool[] {
  return [createGetCustomerTool(store), createSearchSimilarTicketsTool(store)];
}
