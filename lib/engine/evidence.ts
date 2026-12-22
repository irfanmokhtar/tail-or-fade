import { EVIDENCE } from '../../config/filters';
import { followOutcomeAt, followSlippage } from './followCost';

/** One FIFO-closed lot, stored compactly in the snapshot. */
export type LotTuple = [qty: number, buy_ts: number, sell_ts: number, buy_price: number, sell_price: number];

export const lotPnlUsd = (l: LotTuple): number => l[0] * (l[4] - l[3]);

/** mulberry32: small deterministic PRNG in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Luck test: resample `values` with replacement `draws` times; share of resamples whose
 * sum is ≤ 0. High share = the positive total rests on a few draws. Null if no values.
 */
export function bootstrapShareNonPositive(values: number[], draws: number, seed: number): number | null {
  const n = values.length;
  if (!n) return null;
  const rnd = seededRandom(seed);
  let bad = 0;
  for (let d = 0; d < draws; d++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += values[Math.floor(rnd() * n)];
    if (sum <= 0) bad++;
  }
  return bad / draws;
}

/** Share of the total that comes from the single best value; null when the total is ≤ 0. */
export function topShare(values: number[]): number | null {
  const sum = values.reduce((s, v) => s + v, 0);
  if (!values.length || sum <= 0) return null;
  return Math.max(...values) / sum;
}

type Half = { pnl: number; lots: number };

/** Out-of-sample split of closed lots on sell time: before `splitTs` = earlier period. */
export function splitOos(lots: LotTuple[], splitTs: number, minLots: number): { first: Half; last: Half } | { na: string } {
  const first: Half = { pnl: 0, lots: 0 };
  const last: Half = { pnl: 0, lots: 0 };
  for (const l of lots) {
    const h = l[2] < splitTs ? first : last;
    h.pnl += lotPnlUsd(l);
    h.lots++;
  }
  if (first.lots < minLots) return { na: `Only ${first.lots} closed trades in the earlier period (minimum ${minLots}).` };
  if (last.lots < minLots) return { na: `Only ${last.lots} closed trades in the later period (minimum ${minLots}).` };
  return { first, last };
}

export interface FollowTradeLike {
  mint: string;
  side: 'buy' | 'sell';
  leader_price: number;
  entries: Record<string, number | null>;
  now_price: number;
  reserve_usd: number | null;
}

export interface FollowReturn {
  mint: string;
  /** Follower return after slippage, %. */
  follow: number;
  /** Return of doing the opposite (with a position already held; no shorting), same entry and costs, %. */
  fade: number;
}

/**
 * Per-trade follower and fader returns at `delayMin`, after slippage on both legs.
 * Trades with no entry candle, or no liquidity figure to cost them, are skipped.
 */
export function followReturns(trades: FollowTradeLike[], delayMin: number, sizeUsd: number): FollowReturn[] {
  const out: FollowReturn[] = [];
  for (const t of trades) {
    const entry = t.entries[String(delayMin)] ?? null;
    const s = followSlippage(sizeUsd, t.reserve_usd);
    if ('skip' in s) continue;
    const slip = s.pct;
    const f = followOutcomeAt(t.side, t.leader_price, entry, t.now_price, slip);
    const x = followOutcomeAt(t.side === 'buy' ? 'sell' : 'buy', t.leader_price, entry, t.now_price, slip);
    if (!f || !x) continue;
    out.push({ mint: t.mint, follow: f.followerReturnPct, fade: x.followerReturnPct });
  }
  return out;
}

/**
 * One-sided sign-flip test: if there were no edge, each stock's total would be as likely
 * negative as positive. p = share of the 2^k sign patterns whose sum is at least the observed sum.
 * Exact up to `exactMax` stocks, seeded Monte Carlo above. Null if no values.
 */
export function signFlipPValue(sums: number[], seed: number, draws: number, exactMax: number = EVIDENCE.exactSignFlipMaxStocks): number | null {
  const k = sums.length;
  if (!k) return null;
  const obs = sums.reduce((a, b) => a + b, 0) - 1e-9;
  let hits = 0;
  if (k <= exactMax) {
    const total = 1 << k;
    for (let m = 0; m < total; m++) {
      let s = 0;
      for (let i = 0; i < k; i++) s += m & (1 << i) ? -sums[i] : sums[i];
      if (s >= obs) hits++;
    }
    return hits / total;
  }
  const rnd = seededRandom(seed);
  for (let d = 0; d < draws; d++) {
    let s = 0;
    for (let i = 0; i < k; i++) s += rnd() < 0.5 ? -sums[i] : sums[i];
    if (s >= obs) hits++;
  }
  return hits / draws;
}

/** no_edge: enough trades and stocks to test, and neither side beat costs beyond chance. insufficient: too little data to test. */
export type VerdictLabel = 'tail' | 'fade' | 'no_edge' | 'insufficient';

export interface Verdict {
  label: VerdictLabel;
  reason: string;
  n: number;
  /** Distinct stock tokens among the followed trades (the units the test counts). */
  stocks: number;
  follower_mean_pct: number | null;
  fade_mean_pct: number | null;
  /** Sign-flip p-value of the side that was tested (null if not tested). */
  p_value: number | null;
}

/** Fewest stocks for which the best possible sign-flip result (all gains, p = 2^-k) can pass `maxP`. */
export const minStocksForVerdict = (maxP: number): number => Math.ceil(Math.log2(1 / maxP) - 1e-9);

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const pct = (x: number, digits = 2) => `${x >= 0 ? '+' : ''}${x.toFixed(digits)}%`;
const share = (p: number) => { const x = p * 100; return `${Number.isInteger(x) || x >= 10 ? Math.round(x) : x.toFixed(1)}%`; };

/** Per-stock totals: trades in the same stock share one mark-to-market price, so they count as one unit. */
function byStock(rows: FollowReturn[], key: 'follow' | 'fade'): number[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.mint, (m.get(r.mint) ?? 0) + r[key]);
  return [...m.values()];
}

export function verdict(rows: FollowReturn[], cfg: typeof EVIDENCE = EVIDENCE): Verdict {
  const n = rows.length;
  const stocks = new Set(rows.map((r) => r.mint)).size;
  const fm = mean(rows.map((r) => r.follow));
  const xm = mean(rows.map((r) => r.fade));
  const base = { n, stocks, follower_mean_pct: fm, fade_mean_pct: xm };
  const minStocks = minStocksForVerdict(cfg.maxPValue);
  const stocksWord = (k: number) => `${k} stock${k === 1 ? '' : 's'}`;
  if (n < cfg.minFollowTrades)
    return { ...base, label: 'insufficient', reason: `Only ${n} followed trades in ${stocksWord(stocks)}; a verdict needs ${cfg.minFollowTrades}+ trades in ${minStocks}+ stocks.`, p_value: null };
  const test = (key: 'follow' | 'fade') => signFlipPValue(byStock(rows, key), cfg.seed, cfg.signFlipDraws, cfg.exactSignFlipMaxStocks) as number;
  const sides = ([['follow', fm], ['fade', xm]] as const).filter(([, m]) => m !== null && m > 0).map(([key, m]) => ({ key, m: m as number, p: test(key) }));
  const enough = stocks >= minStocks;
  if (!sides.length) return { ...base, label: enough ? 'no_edge' : 'insufficient', reason: 'Neither following nor fading gained after costs.', p_value: null };
  const best = sides.reduce((a, b) => (b.p < a.p ? b : a));
  const units = `${n} trades in ${stocks} stock${stocks === 1 ? '' : 's'}`;
  if (best.p <= cfg.maxPValue) {
    return best.key === 'follow'
      ? { ...base, label: 'tail', p_value: best.p, reason: `Followers gained ${pct(best.m)} per trade after costs over ${units}; a result this good comes up by chance ${share(best.p)} of the time.` }
      : { ...base, label: 'fade', p_value: best.p, reason: `Doing the opposite gained ${pct(best.m)} per trade after costs over ${units}; a result this good comes up by chance ${share(best.p)} of the time.` };
  }
  const who = best.key === 'follow' ? 'Followers' : 'Doing the opposite';
  const thin = stocks < minStocks ? ` With trades in only ${stocksWord(stocks)}, ${minStocks}+ stocks are needed.` : '';
  return { ...base, label: enough ? 'no_edge' : 'insufficient', p_value: best.p, reason: `${who} gained ${pct(best.m)} per trade over ${units}, but that could be luck: a result this good comes up by chance ${share(best.p)} of the time (bar: ${share(cfg.maxPValue)}).${thin}` };
}

export function oosSummary(rows: { first_pnl: number; last_pnl: number }[]): { wallets: number; profitable_first: number; stayed_profitable: number } {
  const first = rows.filter((r) => r.first_pnl > 0);
  return { wallets: rows.length, profitable_first: first.length, stayed_profitable: first.filter((r) => r.last_pnl > 0).length };
}
