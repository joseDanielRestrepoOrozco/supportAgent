import type { SupportStore } from './store.js';
import type { MetricsSummary } from './types.js';

export default class MetricsService {
  private readonly store: Pick<SupportStore, 'getMetrics'>;

  constructor(store: Pick<SupportStore, 'getMetrics'>) {
    this.store = store;
  }

  async summary(): Promise<MetricsSummary> {
    return this.store.getMetrics();
  }
}
