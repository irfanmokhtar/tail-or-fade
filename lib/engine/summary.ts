import type { FollowSkip, FollowStats } from './followCost';

export interface FollowSummary {
  wallets: number;
  trades: number;
  hitRate: number;
  costGapAvgPct: number;
  leaderAvgPct: number;
  followerAvgPct: number;
  /** Trades left out for liquidity, summed over all wallets given. */
  skipped: Record<FollowSkip, number>;
}

/** Trade-weighted mean of per-wallet follow stats (wallets with no followed trades are skipped). */
export function followSummary(stats: FollowStats[]): FollowSummary | null {
  const xs = stats.filter((s) => s.n > 0 && s.hitRate !== null && s.avgCostGapPct !== null && s.avgLeaderReturnPct !== null && s.avgFollowerReturnPct !== null);
  const skipped: Record<FollowSkip, number> = { thin_pool: 0, no_liquidity: 0 };
  for (const s of stats) for (const k of ['thin_pool', 'no_liquidity'] as const) skipped[k] += s.skipped?.[k] ?? 0;
  const trades = xs.reduce((a, s) => a + s.n, 0);
  if (!trades) return null;
  const w = (f: (s: FollowStats) => number | null) => xs.reduce((a, s) => a + s.n * (f(s) as number), 0) / trades;
  return {
    wallets: xs.length,
    trades,
    hitRate: w((s) => s.hitRate),
    costGapAvgPct: w((s) => s.avgCostGapPct),
    leaderAvgPct: w((s) => s.avgLeaderReturnPct),
    followerAvgPct: w((s) => s.avgFollowerReturnPct),
    skipped,
  };
}
