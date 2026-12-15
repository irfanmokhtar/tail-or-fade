import { describe, expect, it } from 'vitest';
import { estimateSlippagePct, followOutcome, followOutcomeAt, followStatsFromEntries, priceAt, walletFollowStats } from './followCost';
import type { Candle } from '../types';

// Minute candles [ts, o, h, l, c, v]; CoinGecko returns newest first.
const candles: Candle[] = [
  [3600, 112, 112, 112, 112, 1],
  [1800, 105, 106, 104, 106, 1],
  [300, 101, 102, 100, 102, 1],
  [0, 100, 100, 100, 100, 1],
];

describe('priceAt', () => {
  it('uses the close of the candle containing the time', () => {
    expect(priceAt(candles, 330)).toEqual({ price: 102, candleTs: 300 });
  });

  it('carries the last close across gaps (no swaps = unchanged price)', () => {
    expect(priceAt(candles, 1000)).toEqual({ price: 102, candleTs: 300 });
  });

  it('returns null when the time is before the first candle', () => {
    expect(priceAt(candles, -10)).toBeNull();
  });

  it('returns null when the last candle is older than the max gap', () => {
    expect(priceAt(candles, 3600 + 3 * 3600, 3600)).toBeNull();
  });
});

describe('estimateSlippagePct', () => {
  it('uses the constant-product estimate 2 * size / reserve', () => {
    expect(estimateSlippagePct(1_000, 1_000_000)).toBeCloseTo(0.2);
  });
  it('is null when reserve is unknown', () => {
    expect(estimateSlippagePct(1_000, null)).toBeNull();
    expect(estimateSlippagePct(1_000, 0)).toBeNull();
  });
});

describe('followOutcome', () => {
  it('compares leader buy return to a delayed follower after slippage both ways', () => {
    // Leader bought at 100 (t=0). Follower 30 min later at 106, +1% slippage in, -1% out. Now 112.
    const o = followOutcome({ side: 'buy', ts: 0, price_usd: 100 }, candles, 30, 112, 1)!;
    expect(o.leaderReturnPct).toBeCloseTo(12);
    expect(o.followerEntry).toBe(106);
    expect(o.followerReturnPct).toBeCloseTo(((112 * 0.99) / (106 * 1.01) - 1) * 100);
    expect(o.costGapPct).toBeCloseTo(o.leaderReturnPct - o.followerReturnPct);
  });

  it('scores a followed sell by the USD loss avoided vs holding (positive when price fell)', () => {
    const o = followOutcome({ side: 'sell', ts: 0, price_usd: 100 }, candles, 5, 90, 0)!;
    // $1 of stock sold at 100 instead of held to 90 keeps $1 instead of $0.90: +10%.
    expect(o.leaderReturnPct).toBeCloseTo((1 - 90 / 100) * 100);
    expect(o.followerEntry).toBe(102);
    expect(o.followerReturnPct).toBeCloseTo((1 - 90 / 102) * 100);
  });

  it('charges a followed sell slippage on the sale and on the buy-back', () => {
    const o = followOutcomeAt('sell', 100, 100, 90, 1)!;
    expect(o.followerReturnPct).toBeCloseTo((0.99 - (90 / 100) * 1.01) * 100);
  });

  it('makes buying and selling the same move mirror images: they sum to zero without costs', () => {
    for (const now of [50, 90, 100, 110, 200]) {
      const buy = followOutcomeAt('buy', 100, 100, now, 0)!;
      const sell = followOutcomeAt('sell', 100, 100, now, 0)!;
      expect(buy.followerReturnPct + sell.followerReturnPct).toBeCloseTo(0);
      expect(buy.leaderReturnPct + sell.leaderReturnPct).toBeCloseTo(0);
    }
  });

  it('makes buying and selling the same move sum below zero with costs, whichever way price went', () => {
    for (const now of [50, 90, 110, 200]) {
      const buy = followOutcomeAt('buy', 100, 100, now, 0.5)!;
      const sell = followOutcomeAt('sell', 100, 100, now, 0.5)!;
      expect(buy.followerReturnPct + sell.followerReturnPct).toBeLessThan(0);
    }
  });

  it('returns null when no price exists at the follower time', () => {
    expect(followOutcome({ side: 'buy', ts: -999999, price_usd: 100 }, candles, 5, 112, 0)).toBeNull();
  });
});

describe('walletFollowStats', () => {
  it('reports follower hit-rate and average cost gap', () => {
    const s = walletFollowStats([
      { leaderReturnPct: 10, followerReturnPct: 4, costGapPct: 6, followerEntry: 1 },
      { leaderReturnPct: 2, followerReturnPct: -1, costGapPct: 3, followerEntry: 1 },
    ]);
    expect(s).toEqual({ n: 2, hitRate: 0.5, avgCostGapPct: 4.5, avgLeaderReturnPct: 6, avgFollowerReturnPct: 1.5 });
  });

  it('is n=0 with nulls when there is nothing to measure', () => {
    expect(walletFollowStats([])).toEqual({ n: 0, hitRate: null, avgCostGapPct: null, avgLeaderReturnPct: null, avgFollowerReturnPct: null });
  });
});

describe('followOutcomeAt', () => {
  it('matches followOutcome when given the entry price that the candles would give', () => {
    const candles: Candle[] = [[1000, 10, 10, 10, 10.2, 0]];
    const viaCandles = followOutcome({ side: 'buy', ts: 700, price_usd: 10 }, candles, 5, 11, 0.4)!;
    const direct = followOutcomeAt('buy', 10, 10.2, 11, 0.4)!;
    expect(direct).toEqual(viaCandles);
  });
  it('is null without an entry price', () => {
    expect(followOutcomeAt('sell', 10, null, 11, 0.4)).toBeNull();
  });
});

describe('followStatsFromEntries', () => {
  it('computes per-delay stats, skipping trades with no entry at that delay', () => {
    const trades = [
      { side: 'buy' as const, leader_price: 10, entries: { '5': 10.1, '30': 10.3 }, now_price: 11, reserve_usd: 200_000 },
      { side: 'sell' as const, leader_price: 20, entries: { '5': 19.9, '30': null }, now_price: 19, reserve_usd: 200_000 },
    ];
    const st = followStatsFromEntries(trades, [5, 30], 1000);
    const slip = estimateSlippagePct(1000, 200_000)!;
    expect(st['5']).toEqual(walletFollowStats([followOutcomeAt('buy', 10, 10.1, 11, slip)!, followOutcomeAt('sell', 20, 19.9, 19, slip)!]));
    expect(st['30'].n).toBe(1);
  });
});
