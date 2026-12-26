import type { LlmTool } from '../../core/llm/index.js';
import type { SupportDataReader } from '../../router/store/support-store.js';
import {
  createGetCustomerTool,
  createGetServiceLogsTool,
  createSearchSimilarTicketsTool,
} from '../shared/support-tools.js';

export default function createDiagnosticTools(store: SupportDataReader): readonly LlmTool[] {
  return [
    createGetCustomerTool(store),
    createGetServiceLogsTool(store),
    createSearchSimilarTicketsTool(store),
  ];
}
