import { describe, expect, it } from 'vitest';
import { followSummary } from './summary';

describe('followSummary', () => {
  it('weights each wallet by its number of followed trades', () => {
    const s = followSummary([
      { n: 19, hitRate: 0.42, avgCostGapPct: 1.03, avgLeaderReturnPct: -1.08, avgFollowerReturnPct: -2.11 },
      { n: 1, hitRate: 1, avgCostGapPct: 0.1, avgLeaderReturnPct: 5, avgFollowerReturnPct: 4.9 },
    ])!;
    expect(s.wallets).toBe(2);
    expect(s.trades).toBe(20);
    expect(s.leaderAvgPct).toBeCloseTo((19 * -1.08 + 5) / 20, 9);
    expect(s.followerAvgPct).toBeCloseTo((19 * -2.11 + 4.9) / 20, 9);
    expect(s.costGapAvgPct).toBeCloseTo((19 * 1.03 + 0.1) / 20, 9);
    expect(s.hitRate).toBeCloseTo((19 * 0.42 + 1) / 20, 9);
  });

  it('adds up trades left out for liquidity across wallets (older stats without counts add nothing)', () => {
    const s = followSummary([
      { n: 2, hitRate: 0.5, avgCostGapPct: 1, avgLeaderReturnPct: 1, avgFollowerReturnPct: 0, skipped: { thin_pool: 1, no_liquidity: 0 } },
      { n: 3, hitRate: 0.5, avgCostGapPct: 1, avgLeaderReturnPct: 1, avgFollowerReturnPct: 0, skipped: { thin_pool: 2, no_liquidity: 1 } },
      { n: 1, hitRate: 1, avgCostGapPct: 1, avgLeaderReturnPct: 1, avgFollowerReturnPct: 0 },
    ])!;
    expect(s.skipped).toEqual({ thin_pool: 3, no_liquidity: 1 });
  });

  it('skips wallets with no followed trades and is null when none remain', () => {
    expect(followSummary([{ n: 0, hitRate: 0, avgCostGapPct: 0, avgLeaderReturnPct: 0, avgFollowerReturnPct: 0 }])).toBeNull();
  });
});
