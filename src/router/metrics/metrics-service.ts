import type { MetricsSummary } from './metrics.js';
import type { SupportStore } from '../store/support-store.js';

export default class MetricsService {
  private readonly store: Pick<SupportStore, 'getMetrics'>;

  constructor(store: Pick<SupportStore, 'getMetrics'>) {
    this.store = store;
  }

  async summary(): Promise<MetricsSummary> {
    return this.store.getMetrics();
  }
}
