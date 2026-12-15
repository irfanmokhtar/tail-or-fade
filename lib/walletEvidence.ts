import { EVIDENCE, SCORE } from '../config/filters';
import { bootstrapShareNonPositive, followReturns, type FollowReturn, lotPnlUsd, oosSummary, splitOos, topShare, verdict, type VerdictLabel } from './engine/evidence';
import type { Sourced } from './types';
import type { Snapshot, WalletEntry, WalletEvidence } from './snapshot-types';

const LOTS_SRC = `fifoLots(/onchain/networks/solana/wallets/{address}/trades (last ${SCORE.tradeLookbackDays}d))`;
const TRUNCATED = 'History truncated by the page cap; gaps would bias the split.';

const S = (value: number | null, source_endpoint: string, fetched_at: string, na_reason: string): Sourced =>
  value === null || !Number.isFinite(value) ? { value: null, source_endpoint, fetched_at, na_reason } : { value, source_endpoint, fetched_at };

/** Luck test, out-of-sample split and verdict for one wallet, from data stored in the snapshot. Null without stored lots. */
export function walletEvidence(w: WalletEntry, splitTs: number, fetchedAt: string): WalletEvidence | null {
  if (!w.lots) return null;
  const at = w.metrics?.closed_lots?.fetched_at ?? fetchedAt;
  const pnls = w.lots.map(lotPnlUsd);

  const luckSrc = `computed: bootstrapShareNonPositive(lot PnL, ${EVIDENCE.bootstrapDraws} draws, seed ${EVIDENCE.seed}) over ${LOTS_SRC}`;
  const luck = {
    share_nonpositive: S(bootstrapShareNonPositive(pnls, EVIDENCE.bootstrapDraws, EVIDENCE.seed), luckSrc, at, 'no closed trades in the window'),
    top_lot_share: S(topShare(pnls), `computed: best lot PnL ÷ total lot PnL over ${LOTS_SRC}`, at, pnls.length ? 'closed trades are not profitable in total' : 'no closed trades in the window'),
    lots: pnls.length,
  };

  const oosSrc = `computed: splitOos(lot PnL, last ${EVIDENCE.oosLastDays}d vs earlier) over ${LOTS_SRC}`;
  const split = w.metrics?.trade_history_truncated ? { na: TRUNCATED } : splitOos(w.lots, splitTs, EVIDENCE.minLotsPerHalf);
  const oos =
    'na' in split
      ? { first_pnl_usd: S(null, oosSrc, at, split.na), last_pnl_usd: S(null, oosSrc, at, split.na), first_lots: 0, last_lots: 0 }
      : { first_pnl_usd: S(split.first.pnl, oosSrc, at, ''), last_pnl_usd: S(split.last.pnl, oosSrc, at, ''), first_lots: split.first.lots, last_lots: split.last.lots };

  let v: WalletEvidence['verdict'] = null;
  if (w.status === 'qualified' && w.follow) {
    const r = followReturns(w.follow.trades, EVIDENCE.verdictDelayMin, w.follow.default_size_usd);
    v = {
      ...verdict(r),
      delay_min: EVIDENCE.verdictDelayMin,
      source_endpoint: `computed: verdict(signFlipPValue per stock, followReturns(${EVIDENCE.verdictDelayMin} min, $${w.follow.default_size_usd} size)) over /onchain/networks/solana/tokens/{mint}/ohlcv/minute`,
      fetched_at: at,
    };
  }
  return { luck, oos, verdict: v };
}

/** Sets `evidence` on every wallet and the snapshot-level `evidence_summary`. Pure apart from mutating `snap`. */
export function applyEvidence(snap: Snapshot): void {
  const splitTs = Date.parse(snap.generated_at) / 1000 - EVIDENCE.oosLastDays * 86400;
  const rows: { first_pnl: number; last_pnl: number }[] = [];
  const verdicts: Record<VerdictLabel, number> = { tail: 0, fade: 0, no_edge: 0, insufficient: 0 };
  const pooled: FollowReturn[] = [];
  let groupWallets = 0;
  for (const w of Object.values(snap.wallets)) {
    // The group verdict needs only followed trades, so it is pooled even without stored lots (older snapshots).
    if (w.status === 'qualified' && w.follow) {
      const r = followReturns(w.follow.trades, EVIDENCE.verdictDelayMin, w.follow.default_size_usd);
      if (r.length) groupWallets++;
      pooled.push(...r);
    }
    w.evidence = walletEvidence(w, splitTs, snap.generated_at);
    const e = w.evidence;
    if (!e) continue;
    if (w.status !== 'flagged' && e.oos.first_pnl_usd.value !== null && e.oos.last_pnl_usd.value !== null) rows.push({ first_pnl: e.oos.first_pnl_usd.value, last_pnl: e.oos.last_pnl_usd.value });
    if (e.verdict) verdicts[e.verdict.label]++;
  }
  snap.evidence_summary = {
    split_ts: splitTs,
    source_endpoint: `computed: oosSummary(splitOos per wallet, non-flagged, history not truncated) over ${LOTS_SRC}`,
    fetched_at: snap.generated_at,
    oos: oosSummary(rows),
    verdicts,
    group: groupWallets
      ? {
          ...verdict(pooled),
          wallets: groupWallets,
          delay_min: EVIDENCE.verdictDelayMin,
          source_endpoint: `computed: verdict(signFlipPValue per stock) over the followed trades of all proven wallets pooled, followReturns(${EVIDENCE.verdictDelayMin} min) over /onchain/networks/solana/tokens/{mint}/ohlcv/minute`,
          fetched_at: snap.generated_at,
        }
      : null,
    config: EVIDENCE,
  };
}
