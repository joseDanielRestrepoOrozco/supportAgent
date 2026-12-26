import { describe, expect, it, vi } from 'vitest';
import type { SupportDataReader } from '../../router/store/support-store.js';
import type { Customer } from '../../router/shared/support-data.js';
import {
  createGetCustomerTool,
  createGetServiceLogsTool,
  createSearchSimilarTicketsTool,
} from './support-tools.js';

const customer: Customer = {
  id: 'cust-1',
  name: 'Acme',
  email: 'ops@acme.test',
  plan: 'pro',
  metadata: {},
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('support tools', () => {
  it('get_customer returns the stored customer or null', async () => {
    const getCustomer = vi.fn<SupportDataReader['getCustomer']>(async (id) =>
      id === 'cust-1' ? customer : null,
    );
    const tool = createGetCustomerTool({ getCustomer });

    await expect(tool.execute({ customerId: 'cust-1' })).resolves.toEqual({ customer });
    await expect(tool.execute({ customerId: 'missing' })).resolves.toEqual({ customer: null });
    await expect(tool.execute({ customerId: '' })).rejects.toThrow();
  });

  it('get_service_logs resolves the requested time range', async () => {
    const getServiceLogs = vi.fn<SupportDataReader['getServiceLogs']>(async () => []);
    const now = new Date('2026-01-01T12:00:00.000Z');
    const tool = createGetServiceLogsTool({ getServiceLogs }, () => now);

    await tool.execute({ customerId: 'cust-1', timeRange: '7d' });

    expect(getServiceLogs).toHaveBeenCalledWith('cust-1', new Date('2025-12-25T12:00:00.000Z'));
  });

  it('get_service_logs defaults to the last 24 hours', async () => {
    const getServiceLogs = vi.fn<SupportDataReader['getServiceLogs']>(async () => []);
    const now = new Date('2026-01-01T12:00:00.000Z');
    const tool = createGetServiceLogsTool({ getServiceLogs }, () => now);

    await tool.execute({ customerId: 'cust-1' });

    expect(getServiceLogs).toHaveBeenCalledWith('cust-1', new Date('2025-12-31T12:00:00.000Z'));
  });

  it('search_similar_tickets requests the top 5 matches', async () => {
    const searchSimilarTickets = vi.fn<SupportDataReader['searchSimilarTickets']>(async () => []);
    const tool = createSearchSimilarTicketsTool({ searchSimilarTickets });

    await expect(tool.execute({ query: 'duplicate charge' })).resolves.toEqual({ tickets: [] });
    expect(searchSimilarTickets).toHaveBeenCalledWith('duplicate charge', 5);
    await expect(tool.execute({ query: '  ' })).rejects.toThrow();
  });
});
