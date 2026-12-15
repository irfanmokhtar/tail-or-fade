/**
 * Recomputes per-delay follow stats, the luck test, out-of-sample check and verdicts from data
 * already in the snapshot (stored lots + follow trades with entry prices). No API calls; use after
 * changing EVIDENCE in config/filters.ts or the follow-cost math in lib/engine/followCost.ts.
 *   npm run evidence
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { applyEvidence } from '../lib/walletEvidence';
import { followStatsFromEntries } from '../lib/engine/followCost';
import { FOLLOW } from '../config/filters';
import type { Snapshot } from '../lib/snapshot-types';

const PATH = 'data/snapshot/latest.json';
const snap = JSON.parse(readFileSync(PATH, 'utf8')) as Snapshot;
if (!Object.values(snap.wallets).some((w) => w.lots)) {
  console.error('no lots in snapshot: rebuild with npm run snapshot');
  process.exit(1);
}
for (const w of Object.values(snap.wallets)) {
  if (w.follow) w.follow.stats_by_delay = followStatsFromEntries(w.follow.trades, FOLLOW.delaysMin, w.follow.default_size_usd);
}
applyEvidence(snap);
writeFileSync(PATH, JSON.stringify(snap));
const s = snap.evidence_summary!;
console.log(`verdicts: ${s.verdicts.tail} tail, ${s.verdicts.fade} fade, ${s.verdicts.no_edge} no edge after costs, ${s.verdicts.insufficient} not enough evidence`);
console.log(`group: ${s.group ? `${s.group.label} — ${s.group.reason}` : "n/a"}`);
console.log(`out of sample: ${s.oos.stayed_profitable} of ${s.oos.profitable_first} wallets profitable in the earlier period stayed profitable (of ${s.oos.wallets} with both periods)`);
