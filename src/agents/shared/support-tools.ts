import { z } from 'zod';
import type { LlmTool } from '../../core/llm/index.js';
import type { SupportDataReader } from '../../router/store/support-store.js';
import type { Customer, ServiceLog, SimilarTicket } from '../../router/shared/support-data.js';

export interface GetCustomerInput {
  readonly customerId: string;
}

export interface GetCustomerOutput {
  readonly customer: Customer | null;
}

const getCustomerInputSchema = z.object({
  customerId: z.string().trim().min(1),
});

export function createGetCustomerTool(
  store: Pick<SupportDataReader, 'getCustomer'>,
): LlmTool<GetCustomerInput, GetCustomerOutput> {
  return {
    name: 'get_customer',
    description: 'Looks up a customer by ID and returns their plan and account metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        customerId: {
          type: 'string',
          description: 'Customer identifier from the ticket.',
        },
      },
      required: ['customerId'],
      additionalProperties: false,
    },
    async execute(input) {
      const { customerId } = getCustomerInputSchema.parse(input);
      return { customer: await store.getCustomer(customerId) };
    },
  };
}

export interface GetServiceLogsInput {
  readonly customerId: string;
  readonly timeRange?: '1h' | '24h' | '7d' | '30d';
}

export interface GetServiceLogsOutput {
  readonly logs: readonly ServiceLog[];
}

const getServiceLogsInputSchema = z.object({
  customerId: z.string().trim().min(1),
  timeRange: z.enum(['1h', '24h', '7d', '30d']).optional(),
});

const TIME_RANGE_MS: Record<'1h' | '24h' | '7d' | '30d', number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

export function createGetServiceLogsTool(
  store: Pick<SupportDataReader, 'getServiceLogs'>,
  now: () => Date = () => new Date(),
): LlmTool<GetServiceLogsInput, GetServiceLogsOutput> {
  return {
    name: 'get_service_logs',
    description: 'Returns recent service logs for a customer to help diagnose technical issues.',
    inputSchema: {
      type: 'object',
      properties: {
        customerId: {
          type: 'string',
          description: 'Customer identifier from the ticket.',
        },
        timeRange: {
          type: 'string',
          enum: ['1h', '24h', '7d', '30d'],
          description: 'How far back to look for logs. Defaults to 24h.',
        },
      },
      required: ['customerId'],
      additionalProperties: false,
    },
    async execute(input) {
      const { customerId, timeRange = '24h' } = getServiceLogsInputSchema.parse(input);
      const since = new Date(now().getTime() - TIME_RANGE_MS[timeRange]);
      return { logs: await store.getServiceLogs(customerId, since) };
    },
  };
}

export interface SearchSimilarTicketsInput {
  readonly query: string;
}

export interface SearchSimilarTicketsOutput {
  readonly tickets: readonly SimilarTicket[];
}

const searchSimilarTicketsInputSchema = z.object({
  query: z.string().trim().min(1),
});

export function createSearchSimilarTicketsTool(
  store: Pick<SupportDataReader, 'searchSimilarTickets'>,
): LlmTool<SearchSimilarTicketsInput, SearchSimilarTicketsOutput> {
  return {
    name: 'search_similar_tickets',
    description:
      'Searches previously resolved support tickets for similar issues and their resolutions.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Short description of the issue to match against resolved tickets.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async execute(input) {
      const { query } = searchSimilarTicketsInputSchema.parse(input);
      return { tickets: await store.searchSimilarTickets(query, 5) };
    },
  };
}
