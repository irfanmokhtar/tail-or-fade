import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { HistoryDay } from '../lib/history';

export const HISTORY_PATH = 'data/snapshot/history.json';

export function readHistory(): HistoryDay[] {
  return existsSync(HISTORY_PATH) ? (JSON.parse(readFileSync(HISTORY_PATH, 'utf8')) as { days: HistoryDay[] }).days : [];
}

export function writeHistory(days: HistoryDay[]): void {
  writeFileSync(HISTORY_PATH, JSON.stringify({ about: 'One summary per daily snapshot (lib/history.ts). Written by scripts/append-history.ts; days before it existed by scripts/backfill-history.ts.', days }, null, 1) + '\n');
}
