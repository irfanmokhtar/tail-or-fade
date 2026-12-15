import { followSummary } from './engine/summary';
import { FOLLOW } from '../config/filters';
import type { VerdictLabel } from './engine/evidence';
import type { Snapshot } from './snapshot-types';

/**
 * One row of data/snapshot/history.json: a small summary of one day's snapshot, so the History
 * page can show past days without loading each 12 MB snapshot. Every figure is read or computed
 * from that day's latest.json (named in `source`); null means the snapshot had no such data.
 */
export interface HistoryDay {
  /** UTC date of the snapshot (YYYY-MM-DD); one row per date. */
  date: string;
  generated_at: string;
  /** Where the figures come from, e.g. "data/snapshot/latest.json @ 244d4ec". */
  source: string;
  /** Set when a past snapshot was re-scored with the current method (scripts/backfill-history.ts). */
  recomputed_at?: string;
  wallets: number;
  /** Addresses of proven (qualified) traders. */
  proven: string[];
  follow: { delay_min: number; window_days: number; trades: number; wallets: number; leader_avg_pct: number; follower_avg_pct: number } | null;
  group: { label: VerdictLabel; n: number; stocks: number; follower_mean_pct: number | null; fade_mean_pct: number | null; p_value: number | null } | null;
  verdicts: Record<VerdictLabel, number> | null;
  top_buy: { ticker: string; net7d: number } | null;
  top_sell: { ticker: string; net7d: number } | null;
}

export function daySummary(snap: Snapshot, source: string): HistoryDay {
  const wallets = Object.values(snap.wallets);
  const proven = wallets.filter((w) => w.status === 'qualified');
  const delay = FOLLOW.delaysMin[1];
  const fs = followSummary(proven.flatMap((w) => (w.follow?.stats_by_delay[String(delay)] ? [w.follow.stats_by_delay[String(delay)]] : [])));
  const g = snap.evidence_summary?.group;
  const flows = snap.stocks.flatMap((s) => (s.flows ? [{ ticker: s.ticker, net7d: s.flows.net7d }] : []));
  const top = (sign: 1 | -1) => flows.filter((f) => f.net7d * sign > 0).sort((a, b) => b.net7d * sign - a.net7d * sign)[0] ?? null;
  return {
    date: snap.generated_at.slice(0, 10),
    generated_at: snap.generated_at,
    source,
    wallets: wallets.length,
    proven: proven.map((w) => w.address).sort(),
    follow: fs ? { delay_min: delay, window_days: (snap.config as { FOLLOW?: { lookbackDays?: number } } | undefined)?.FOLLOW?.lookbackDays ?? FOLLOW.lookbackDays, trades: fs.trades, wallets: fs.wallets, leader_avg_pct: fs.leaderAvgPct, follower_avg_pct: fs.followerAvgPct } : null,
    group: g ? { label: g.label, n: g.n, stocks: g.stocks, follower_mean_pct: g.follower_mean_pct, fade_mean_pct: g.fade_mean_pct, p_value: g.p_value } : null,
    // Counts only mean something if wallets were scored (older snapshots have no stored lots).
    verdicts: wallets.some((w) => w.evidence) ? (snap.evidence_summary?.verdicts ?? null) : null,
    top_buy: top(1),
    top_sell: top(-1),
  };
}

/** Adds or replaces the row for `day.date` (a later snapshot wins), sorted oldest first. */
export function upsertDay(history: HistoryDay[], day: HistoryDay): HistoryDay[] {
  const old = history.find((d) => d.date === day.date);
  if (old && old.generated_at > day.generated_at) return history;
  return [...history.filter((d) => d.date !== day.date), day].sort((a, b) => a.date.localeCompare(b.date));
}

/** Wallets that joined / left the proven list since the previous row; null on the first row. */
export function provenChanges(prev: HistoryDay | undefined, cur: HistoryDay): { joined: string[]; left: string[] } | null {
  if (!prev) return null;
  const before = new Set(prev.proven);
  const now = new Set(cur.proven);
  return { joined: cur.proven.filter((a) => !before.has(a)), left: prev.proven.filter((a) => !now.has(a)) };
}

/** How many of the most recent days with a group verdict share the latest one, out of all days with one. */
export function verdictRun(history: HistoryDay[]): { label: VerdictLabel; days: number; of: number } | null {
  const labels = history.flatMap((d) => (d.group ? [d.group.label] : []));
  if (!labels.length) return null;
  const label = labels[labels.length - 1];
  let days = 0;
  for (let i = labels.length - 1; i >= 0 && labels[i] === label; i--) days++;
  return { label, days, of: labels.length };
}
