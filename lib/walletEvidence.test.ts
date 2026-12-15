import { describe, expect, it } from 'vitest';
import { applyEvidence, walletEvidence } from './walletEvidence';
import { EVIDENCE } from '../config/filters';
import type { LotTuple } from './engine/evidence';
import type { Snapshot, WalletEntry } from './snapshot-types';

const AT = '2026-12-12T00:00:00.000Z';
const NOW = Date.parse(AT) / 1000;
const SPLIT = NOW - 30 * 86400;
const early = (pnl: number): LotTuple => [1, SPLIT - 50 * 86400, SPLIT - 10 * 86400, 10, 10 + pnl];
const late = (pnl: number): LotTuple => [1, SPLIT - 5 * 86400, SPLIT + 5 * 86400, 10, 10 + pnl];
const followTrades = (ret: number, n = 12) =>
  Array.from({ length: n }, (_, i) => ({ tx: `t${i}`, mint: `m${i % 8}`, side: 'buy' as const, ts: NOW - 86400, leader_price: 100, usd: 100, entries: { '5': 100, '30': 100, '60': 100 }, now_price: 100 + ret, reserve_usd: 1e12 }));

function wallet(p: Partial<WalletEntry> & { address: string }): WalletEntry {
  return {
    labels: [],
    status: 'qualified',
    flags: [],
    metrics: { trade_history_truncated: false } as WalletEntry['metrics'],
    follow: null,
    lots: [],
    ...p,
  } as WalletEntry;
}

describe('walletEvidence', () => {
  it('returns null without stored lots', () => {
    expect(walletEvidence(wallet({ address: 'a', lots: undefined }), SPLIT, AT)).toBeNull();
  });

  it('truncated history → out-of-sample n/a with reason', () => {
    const w = wallet({ address: 'a', lots: [...Array(6).fill(early(1)), ...Array(6).fill(late(1))], metrics: { trade_history_truncated: true } as WalletEntry['metrics'] });
    const e = walletEvidence(w, SPLIT, AT)!;
    expect(e.oos.first_pnl_usd.value).toBeNull();
    expect(e.oos.first_pnl_usd.na_reason).toBe('History truncated by the page cap; gaps would bias the split.');
  });

  it('splits lots into earlier and later periods', () => {
    const e = walletEvidence(wallet({ address: 'a', lots: [...Array(6).fill(early(2)), ...Array(5).fill(late(-1))] }), SPLIT, AT)!;
    expect(e.oos).toMatchObject({ first_lots: 6, last_lots: 5 });
    expect(e.oos.first_pnl_usd.value).toBeCloseTo(12);
    expect(e.oos.last_pnl_usd.value).toBeCloseTo(-5);
  });

  it('losing lots → top share n/a, luck share 1', () => {
    const e = walletEvidence(wallet({ address: 'a', lots: [early(-1), late(-2)] }), SPLIT, AT)!;
    expect(e.luck.top_lot_share.value).toBeNull();
    expect(e.luck.top_lot_share.na_reason).toMatch(/not profitable/);
    expect(e.luck.share_nonpositive.value).toBe(1);
    expect(e.luck.lots).toBe(2);
  });

  it('verdict only for proven wallets with follow data', () => {
    const f = { trades: followTrades(5), stats_by_delay: {}, default_size_usd: 1000 };
    expect(walletEvidence(wallet({ address: 'a', status: 'unproven', follow: f }), SPLIT, AT)!.verdict).toBeNull();
    const v = walletEvidence(wallet({ address: 'b', follow: f }), SPLIT, AT)!.verdict!;
    expect(v).toMatchObject({ label: 'tail', delay_min: 30, n: 12, stocks: 8 });
    expect(v.source_endpoint).toMatch(/ohlcv\/minute/);
  });
});

describe('applyEvidence', () => {
  it('sets evidence and a summary that skips flagged and truncated wallets', () => {
    const lots = [...Array(6).fill(early(1)), ...Array(6).fill(late(1))];
    const snap = {
      generated_at: AT,
      wallets: {
        q: wallet({ address: 'q', lots, follow: { trades: followTrades(5), stats_by_delay: {}, default_size_usd: 1000 } }),
        f: wallet({ address: 'f', status: 'flagged', lots }),
        t: wallet({ address: 't', status: 'unproven', lots, metrics: { trade_history_truncated: true } as WalletEntry['metrics'] }),
        x: wallet({ address: 'x', status: 'unprofitable', lots: undefined }),
      },
    } as unknown as Snapshot;
    applyEvidence(snap);
    expect(snap.wallets.q.evidence).toBeTruthy();
    expect(snap.wallets.x.evidence).toBeNull();
    expect(snap.evidence_summary!.split_ts).toBe(SPLIT);
    expect(snap.evidence_summary!.oos).toEqual({ wallets: 1, profitable_first: 1, stayed_profitable: 1 });
    expect(snap.evidence_summary!.verdicts).toEqual({ tail: 1, fade: 0, no_edge: 0, insufficient: 0 });
    expect(snap.evidence_summary!.config).toEqual(EVIDENCE);
    // Group verdict pools every proven wallet's followed trades (only q has them here).
    expect(snap.evidence_summary!.group).toMatchObject({ label: 'tail', n: 12, stocks: 8, wallets: 1 });
    expect(snap.evidence_summary!.group!.source_endpoint).toMatch(/all proven wallets/);
  });

  it('still gives the group verdict for an older snapshot with follow trades but no stored lots', () => {
    const snap = {
      generated_at: AT,
      wallets: { q: wallet({ address: 'q', lots: undefined, follow: { trades: followTrades(5), stats_by_delay: {}, default_size_usd: 1000 } }) },
    } as unknown as Snapshot;
    applyEvidence(snap);
    expect(snap.wallets.q.evidence).toBeNull();
    expect(snap.evidence_summary!.group).toMatchObject({ label: 'tail', n: 12, wallets: 1 });
  });
});
