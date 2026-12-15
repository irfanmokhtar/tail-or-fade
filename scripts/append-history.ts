/**
 * Adds today's row to data/snapshot/history.json from data/snapshot/latest.json (one row per UTC
 * date; a later snapshot replaces an earlier one for the same date). No API calls.
 *   npm run history
 */
import { readFileSync } from 'node:fs';
import { daySummary, upsertDay } from '../lib/history';
import { HISTORY_PATH, readHistory, writeHistory } from './history-lib';
import type { Snapshot } from '../lib/snapshot-types';

const snap = JSON.parse(readFileSync('data/snapshot/latest.json', 'utf8')) as Snapshot;
const day = daySummary(snap, 'data/snapshot/latest.json (daily refresh)');
const days = upsertDay(readHistory(), day);
writeHistory(days);
console.log(`${HISTORY_PATH}: ${days.length} days, latest ${day.date} (group ${day.group?.label ?? 'n/a'})`);
