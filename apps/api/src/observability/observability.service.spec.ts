import { describe, expect, it } from 'vitest';
import { ObservabilityService } from './observability.service.js';

describe('ObservabilityService', () => {
  it('caps request metric cardinality', () => {
    const service = new ObservabilityService();

    for (let index = 0; index < 1_005; index += 1) {
      service.recordRequest('GET', `/dynamic/${index}`, 200, 1);
    }

    const snapshot = service.snapshot();
    expect(Object.keys(snapshot.requests)).toHaveLength(1_000);
    expect(snapshot.requests['GET /dynamic/0 200']).toBeUndefined();
    expect(snapshot.requests['GET /dynamic/1004 200']).toBe(1);
  });
});
