import { describe, expect, it, vi } from 'vitest';
import type { RetrieveChunksUseCase } from '../rag/retrieve-chunks.js';
import type { SupportDataReader } from '../router/store/support-store.js';
import createActionTools from './action/tools.js';
import createDiagnosticTools from './diagnostic/tools.js';
import createFaqTools from './faq/tools.js';

describe('agent tools', () => {
  it('gives the knowledge-base search tool only to the FAQ agent', () => {
    const store = {
      getCustomer: vi.fn(),
      getServiceLogs: vi.fn(),
      searchSimilarTickets: vi.fn(),
    } as unknown as SupportDataReader;
    const retrieveChunks = {
      execute: vi.fn(),
    } as unknown as Pick<RetrieveChunksUseCase, 'execute'>;

    expect(createFaqTools(retrieveChunks).map((tool) => tool.name)).toEqual(['search_kb']);
    expect(createDiagnosticTools(store).map((tool) => tool.name)).toEqual([
      'get_customer',
      'get_service_logs',
      'search_similar_tickets',
    ]);
    expect(createActionTools(store).map((tool) => tool.name)).toEqual([
      'get_customer',
      'search_similar_tickets',
    ]);
  });
});
