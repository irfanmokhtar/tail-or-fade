/**
 * One-off: fills data/snapshot/history.json from every committed version of
 * data/snapshot/latest.json in git, re-scored with the current method (follow-cost stats from the
 * stored entry prices, then verdicts) so past days are comparable with today. No API calls.
 *   npx tsx scripts/backfill-history.ts
 */
import { execFileSync } from 'node:child_process';
import { daySummary, upsertDay } from '../lib/history';
import { applyEvidence } from '../lib/walletEvidence';
import { followStatsFromEntries } from '../lib/engine/followCost';
import { FOLLOW } from '../config/filters';
import { HISTORY_PATH, readHistory, writeHistory } from './history-lib';
import type { Snapshot } from '../lib/snapshot-types';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30 });
const commits = git('log', '--format=%h', '--', 'data/snapshot/latest.json').trim().split('\n').reverse();
const now = new Date().toISOString();
let days = readHistory();
for (const c of commits) {
  const snap = JSON.parse(git('show', `${c}:data/snapshot/latest.json`)) as Snapshot;
  for (const w of Object.values(snap.wallets)) {
    if (w.follow) w.follow.stats_by_delay = followStatsFromEntries(w.follow.trades, FOLLOW.delaysMin, w.follow.default_size_usd);
  }
  applyEvidence(snap);
  const day = { ...daySummary(snap, `data/snapshot/latest.json @ ${c}`), recomputed_at: now };
  days = upsertDay(days, day);
  console.log(`${c} ${snap.generated_at} proven ${day.proven.length} follow ${day.follow?.follower_avg_pct.toFixed(2) ?? 'n/a'}% group ${day.group?.label ?? 'n/a'} p ${day.group?.p_value ?? 'n/a'} verdicts ${JSON.stringify(day.verdicts)}`);
}
writeHistory(days);
console.log(`${HISTORY_PATH}: ${days.length} days`);
