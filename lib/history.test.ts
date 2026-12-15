import { describe, expect, it } from 'vitest';
import { daySummary, provenChanges, upsertDay, verdictRun, type HistoryDay } from './history';
import type { Snapshot, StockEntry, WalletEntry } from './snapshot-types';

const stats = (n: number, leader: number, follower: number) => ({ n, hitRate: 0.5, avgCostGapPct: leader - follower, avgLeaderReturnPct: leader, avgFollowerReturnPct: follower });
const wallet = (address: string, status: WalletEntry['status'], follow: WalletEntry['follow'] = null) => ({ address, status, follow }) as WalletEntry;
const stock = (ticker: string, net7d: number | null) => ({ ticker, flows: net7d === null ? null : { net7d } }) as StockEntry;

function snap(p: Partial<Snapshot> = {}): Snapshot {
  return {
    generated_at: '2026-12-14T13:34:01.931Z',
    wallets: {
      a: wallet('a', 'qualified', { trades: [], default_size_usd: 1000, stats_by_delay: { '30': stats(10, 2, 1) } }),
      b: wallet('b', 'qualified', { trades: [], default_size_usd: 1000, stats_by_delay: { '30': stats(30, -2, -3) } }),
      c: wallet('c', 'flagged'),
    },
    stocks: [stock('NVDA', 500), stock('TSLA', -900), stock('SPY', 100), stock('AMC', null)],
    evidence_summary: {
      verdicts: { tail: 0, fade: 0, no_edge: 2, insufficient: 1 },
      group: { label: 'no_edge', reason: 'r', n: 40, stocks: 9, follower_mean_pct: -1.5, fade_mean_pct: 1, p_value: 0.1, wallets: 2, delay_min: 30, source_endpoint: 's', fetched_at: 'f' },
    },
    ...p,
  } as Snapshot;
}

describe('daySummary', () => {
  it('summarises counts, follow-cost, verdicts and the biggest net flows of one snapshot', () => {
    const d = daySummary(snap(), 'data/snapshot/latest.json @ abc1234');
    expect(d.date).toBe('2026-12-14');
    expect(d.generated_at).toBe('2026-12-14T13:34:01.931Z');
    expect(d.source).toBe('data/snapshot/latest.json @ abc1234');
    expect(d.wallets).toBe(3);
    expect(d.proven).toEqual(['a', 'b']);
    expect(d.follow).toEqual({ delay_min: 30, window_days: 30, trades: 40, wallets: 2, leader_avg_pct: (10 * 2 + 30 * -2) / 40, follower_avg_pct: (10 * 1 + 30 * -3) / 40 });
    expect(d.group).toEqual({ label: 'no_edge', n: 40, stocks: 9, follower_mean_pct: -1.5, fade_mean_pct: 1, p_value: 0.1 });
    expect(d.top_buy).toEqual({ ticker: 'NVDA', net7d: 500 });
    expect(d.top_sell).toEqual({ ticker: 'TSLA', net7d: -900 });
  });

  it("takes the follow window from the snapshot's own config (older snapshots used 7 days)", () => {
    expect(daySummary(snap({ config: { FOLLOW: { lookbackDays: 7 } } }), 's').follow!.window_days).toBe(7);
  });

  it('gives no per-wallet verdict counts when no wallet was scored (snapshot without stored lots)', () => {
    expect(daySummary(snap(), 's').verdicts).toBeNull();
    const scored = snap();
    scored.wallets.a.evidence = {} as WalletEntry['evidence'];
    expect(daySummary(scored, 's').verdicts).toEqual({ tail: 0, fade: 0, no_edge: 2, insufficient: 1 });
  });

  it('gives null (not zero) where a snapshot has no follow data, no verdicts or no net selling', () => {
    const d = daySummary(snap({ wallets: { c: wallet('c', 'flagged') }, evidence_summary: undefined, stocks: [stock('NVDA', 5)] }), 's');
    expect(d.follow).toBeNull();
    expect(d.group).toBeNull();
    expect(d.verdicts).toBeNull();
    expect(d.top_sell).toBeNull();
  });
});

const day = (date: string, at: string, proven: string[] = [], label: HistoryDay['group'] = null): HistoryDay =>
  ({ date, generated_at: at, source: 's', wallets: 1, proven, follow: null, group: label, verdicts: null, top_buy: null, top_sell: null });

describe('upsertDay', () => {
  it('keeps one row per date (the later snapshot) sorted oldest first', () => {
    const h = upsertDay(upsertDay(upsertDay([], day('2026-12-13', '2026-12-13T10:00Z')), day('2026-12-12', '2026-12-12T09:00Z')), day('2026-12-13', '2026-12-13T14:00Z'));
    expect(h.map((d) => d.generated_at)).toEqual(['2026-12-12T09:00Z', '2026-12-13T14:00Z']);
  });

  it('does not let an older snapshot replace a newer one for the same date', () => {
    const h = upsertDay([day('2026-12-13', '2026-12-13T14:00Z')], day('2026-12-13', '2026-12-13T10:00Z'));
    expect(h.map((d) => d.generated_at)).toEqual(['2026-12-13T14:00Z']);
  });
});

describe('provenChanges', () => {
  it('lists wallets that joined and left the proven list since the previous day', () => {
    expect(provenChanges(day('1', '1', ['a', 'b']), day('2', '2', ['b', 'c']))).toEqual({ joined: ['c'], left: ['a'] });
  });
  it('is null on the first day', () => {
    expect(provenChanges(undefined, day('2', '2', ['a']))).toBeNull();
  });
});

describe('verdictRun', () => {
  const g = (label: 'tail' | 'fade' | 'no_edge' | 'insufficient') => ({ label, n: 1, stocks: 1, follower_mean_pct: 0, fade_mean_pct: 0, p_value: null });
  it('counts how many most recent days in a row share the latest group verdict, skipping days without one', () => {
    const h = [day('1', '1', [], g('fade')), day('2', '2', [], null), day('3', '3', [], g('no_edge')), day('4', '4', [], g('no_edge'))];
    expect(verdictRun(h)).toEqual({ label: 'no_edge', days: 2, of: 3 });
  });
  it('is null when no day has a verdict', () => {
    expect(verdictRun([day('1', '1')])).toBeNull();
  });
});
