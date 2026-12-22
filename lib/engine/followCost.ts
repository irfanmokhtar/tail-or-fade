import { FOLLOW } from '../../config/filters';
import type { Candle } from '../types';

/**
 * Price at `ts` from minute candles (any order): close of the last candle that started at or
 * before `ts`. Gaps mean no swaps, so the last close still stands, up to `maxGapSec`.
 */
export function priceAt(candles: Candle[], ts: number, maxGapSec = 6 * 3600): { price: number; candleTs: number } | null {
  let best: Candle | null = null;
  for (const c of candles) if (c[0] <= ts && (!best || c[0] > best[0])) best = c;
  if (!best || ts - best[0] > maxGapSec) return null;
  return { price: best[4], candleTs: best[0] };
}

/**
 * Constant-product price impact for a swap of `sizeUsd` into a pool holding `reserveUsd`
 * (both sides): avg execution slippage = size / quote reserve = 2·size / reserve.
 * Conservative for concentrated pools (DLMM/CLMM); a live Jupiter quote is authoritative.
 */
export function estimateSlippagePct(sizeUsd: number, reserveUsd: number | null): number | null {
  if (!reserveUsd || reserveUsd <= 0) return null;
  return ((2 * sizeUsd) / reserveUsd) * 100;
}

/** Why a followed trade was left out of follow-cost: no liquidity figure, or a pool below FOLLOW.minReserveUsd. */
export type FollowSkip = 'no_liquidity' | 'thin_pool';

export const FOLLOW_SKIP_REASON: Record<FollowSkip, string> = {
  no_liquidity: 'no CoinGecko liquidity figure, so its cost is unknown',
  thin_pool: 'pool liquidity under $' + FOLLOW.minReserveUsd.toLocaleString('en-US') + ', where estimated slippage would swamp the result',
};

/** "N trades left out (n/a): reason" for the UI, or null when none were (or the snapshot predates the counts). */
export function followSkipNote(skipped: Record<FollowSkip, number> | undefined): string | null {
  if (!skipped) return null;
  const parts = (['thin_pool', 'no_liquidity'] as const).filter((k) => skipped[k] > 0);
  const total = parts.reduce((a, k) => a + skipped[k], 0);
  if (!total) return null;
  const head = `${total} trade${total === 1 ? '' : 's'} left out (n/a): `;
  if (parts.length === 1) return `${head}${FOLLOW_SKIP_REASON[parts[0]]}.`;
  return `${head}${parts.map((k) => `${skipped[k]} with ${FOLLOW_SKIP_REASON[k]}`).join('; ')}.`;
}

/** Estimated slippage for a follow of `sizeUsd`, or why the trade is left out (no liquidity figure / pool below the floor). */
export function followSlippage(sizeUsd: number, reserveUsd: number | null, minReserveUsd: number = FOLLOW.minReserveUsd): { pct: number } | { skip: FollowSkip } {
  const pct = estimateSlippagePct(sizeUsd, reserveUsd);
  if (pct === null) return { skip: 'no_liquidity' };
  if ((reserveUsd as number) < minReserveUsd) return { skip: 'thin_pool' };
  return { pct };
}

export interface FollowOutcome {
  leaderReturnPct: number;
  followerReturnPct: number;
  costGapPct: number;
  followerEntry: number;
}

/**
 * Leader vs a follower who copies `delayMin` minutes later.
 * Buy: return on $1 bought, marked to `nowPrice`.
 * Sell: USD kept vs holding, per $1 of stock sold (1 − now/entry; positive if price fell since).
 * Both are per $1 at entry, so buying and selling the same move sum to zero before costs.
 * Follower pays `slippagePct` on entry and exit (for a sell: the sale and the buy-back).
 */
export function followOutcome(
  leader: { side: 'buy' | 'sell'; ts: number; price_usd: number },
  candles: Candle[],
  delayMin: number,
  nowPrice: number,
  slippagePct: number,
): FollowOutcome | null {
  const at = priceAt(candles, leader.ts + delayMin * 60);
  return followOutcomeAt(leader.side, leader.price_usd, at?.price ?? null, nowPrice, slippagePct);
}

/** Same as followOutcome, given the follower's entry price directly (e.g. stored in the snapshot). */
export function followOutcomeAt(side: 'buy' | 'sell', leaderPrice: number, entry: number | null, nowPrice: number, slippagePct: number): FollowOutcome | null {
  if (entry === null || !(entry > 0) || !(leaderPrice > 0) || !(nowPrice > 0)) return null;
  const s = slippagePct / 100;
  const leaderReturnPct = side === 'buy' ? (nowPrice / leaderPrice - 1) * 100 : (1 - nowPrice / leaderPrice) * 100;
  const followerReturnPct = side === 'buy' ? ((nowPrice * (1 - s)) / (entry * (1 + s)) - 1) * 100 : (1 - s - (nowPrice / entry) * (1 + s)) * 100;
  return { leaderReturnPct, followerReturnPct, costGapPct: leaderReturnPct - followerReturnPct, followerEntry: entry };
}

export interface FollowStats {
  n: number;
  hitRate: number | null;
  avgCostGapPct: number | null;
  avgLeaderReturnPct: number | null;
  avgFollowerReturnPct: number | null;
  /** Trades left out for liquidity (followSlippage). Absent in snapshots built before 2026-12-22. */
  skipped?: Record<FollowSkip, number>;
}

export function walletFollowStats(outs: FollowOutcome[]): FollowStats {
  if (!outs.length) return { n: 0, hitRate: null, avgCostGapPct: null, avgLeaderReturnPct: null, avgFollowerReturnPct: null };
  const avg = (f: (o: FollowOutcome) => number) => outs.reduce((s, o) => s + f(o), 0) / outs.length;
  return {
    n: outs.length,
    hitRate: outs.filter((o) => o.followerReturnPct > 0).length / outs.length,
    avgCostGapPct: avg((o) => o.costGapPct),
    avgLeaderReturnPct: avg((o) => o.leaderReturnPct),
    avgFollowerReturnPct: avg((o) => o.followerReturnPct),
  };
}

/** Per-delay follow stats from stored entry prices (slippage sized for `sizeUsd` against each trade's reserve). */
export function followStatsFromEntries(
  trades: { side: 'buy' | 'sell'; leader_price: number; entries: Record<string, number | null>; now_price: number; reserve_usd: number | null }[],
  delays: readonly number[],
  sizeUsd: number,
): Record<string, FollowStats> {
  const out: Record<string, FollowStats> = {};
  for (const d of delays) {
    const skipped: Record<FollowSkip, number> = { thin_pool: 0, no_liquidity: 0 };
    const outs: FollowOutcome[] = [];
    for (const t of trades) {
      const slip = followSlippage(sizeUsd, t.reserve_usd);
      if ('skip' in slip) {
        skipped[slip.skip]++;
        continue;
      }
      const o = followOutcomeAt(t.side, t.leader_price, t.entries[String(d)] ?? null, t.now_price, slip.pct);
      if (o) outs.push(o);
    }
    out[String(d)] = { ...walletFollowStats(outs), skipped };
  }
  return out;
}
