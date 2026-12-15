import Link from 'next/link';
import { getHistory } from '@/lib/server/snapshot';
import { provenChanges, verdictRun, type HistoryDay } from '@/lib/history';
import { fmtNum, fmtPct, fmtTime, fmtUsd, shortAddr } from '@/lib/format';
import { Calc } from '@/components/Src';
import { VerdictBadge } from '@/components/bits';

export const metadata = { title: 'History · Tail or Fade' };

const VERDICT_WORDS = { tail: 'Tail', fade: 'Fade', no_edge: 'No edge after costs', insufficient: 'Not enough evidence' } as const;
const tone = (x: number) => (x >= 0 ? 'text-buy' : 'text-sell');
const chance = (p: number | null) => (p === null ? 'n/a' : `${fmtPct(p * 100, { digits: p * 100 >= 10 ? 0 : 1 })}`);

function srcLine(d: HistoryDay): string {
  return `Source: ${d.source}\nSnapshot built ${fmtTime(d.generated_at)}${d.recomputed_at ? `\nRe-scored with the current method ${fmtTime(d.recomputed_at)}` : ''}`;
}

function groupReason(d: HistoryDay): string {
  const g = d.group!;
  if (g.p_value === null) return `${fmtNum(g.n)} followed trades in ${g.stocks} stocks. Neither following nor doing the opposite gained after costs.`;
  return `Following: ${fmtPct(g.follower_mean_pct, { signed: true })} per trade · opposite: ${fmtPct(g.fade_mean_pct, { signed: true })} · chance ${chance(g.p_value)}`;
}

export default function HistoryPage() {
  const days = getHistory();
  if (!days.length) return <p className="na">No history yet. Run <code>npm run history</code> after a snapshot.</p>;
  const run = verdictRun(days);
  const rows = days.map((d, i) => ({ d, ch: provenChanges(days[i - 1], d) })).reverse();

  return (
    <div className="space-y-8">
      <section className="max-w-3xl">
        <p className="eyebrow mb-3">Day by day</p>
        <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
          {run ? (
            <>
              {VERDICT_WORDS[run.label]}
              {run.days === run.of ? ` on every one of ${run.of} days.` : ` on the last ${run.days} of ${run.of} days.`}
            </>
          ) : (
            'No verdict history yet.'
          )}
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-mute">
          One row per daily snapshot. A single day can be luck; an answer that holds as new trades come in is worth more. Past days are re-scored with today&rsquo;s method from what each snapshot stored (no new API calls), so rows compare like for like. The proven list changes as wallets cross the <Link href="/method">thresholds</Link>; hover a number for its source.
        </p>
      </section>

      <div className="panel overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Data as of</th>
              <th className="r">Proven</th>
              <th className="r">Leaders, per trade</th>
              <th className="r">Followers, 30 min late</th>
              <th>All proven wallets together</th>
              <th>One by one</th>
              <th>Biggest 7d net buy / sell</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ d, ch }) => (
              <tr key={d.date}>
                <td className="num whitespace-nowrap">
                  <Calc text={fmtTime(d.generated_at)} how={srcLine(d)} />
                </td>
                <td className="r num whitespace-nowrap">
                  <Calc text={`${d.proven.length} of ${fmtNum(d.wallets)}`} how={`Wallets that passed every filter that day\n${srcLine(d)}`} />
                  {ch && (ch.joined.length > 0 || ch.left.length > 0) && (
                    <div className="text-xs text-mute">
                      <Calc
                        text={`+${ch.joined.length} / −${ch.left.length}`}
                        how={`Joined: ${ch.joined.map(shortAddr).join(', ') || 'none'}\nLeft: ${ch.left.map(shortAddr).join(', ') || 'none'}\n(vs the previous row)`}
                      />
                    </div>
                  )}
                </td>
                {d.follow ? (
                  <>
                    <td className="r num">
                      <Calc className={tone(d.follow.leader_avg_pct)} text={fmtPct(d.follow.leader_avg_pct, { signed: true })} how={`Trade-weighted mean over ${fmtNum(d.follow.trades)} trades by ${d.follow.wallets} proven wallets, last ${d.follow.window_days} days, marked to that day's price\n${srcLine(d)}`} />
                    </td>
                    <td className="r num">
                      <Calc className={tone(d.follow.follower_avg_pct)} text={fmtPct(d.follow.follower_avg_pct, { signed: true })} how={`Entry ${d.follow.delay_min} min after the leader + estimated slippage both ways, ${fmtNum(d.follow.trades)} trades, last ${d.follow.window_days} days\n${srcLine(d)}`} />
                    </td>
                  </>
                ) : (
                  <td colSpan={2} className="na" title="That snapshot has no followed trades">n/a</td>
                )}
                <td>
                  {d.group ? (
                    <div className="space-y-1">
                      <VerdictBadge label={d.group.label} reason={groupReason(d)} />
                      <div className="text-xs text-mute">
                        <Calc text={`${fmtNum(d.group.n)} trades · ${d.group.stocks} stocks · chance ${chance(d.group.p_value)}`} how={`${groupReason(d)}\nSign-flip test on per-stock totals, 30 min late, after slippage (see Method 5b)\n${srcLine(d)}`} />
                      </div>
                    </div>
                  ) : (
                    <span className="na" title="No proven wallet had followed trades that day">n/a</span>
                  )}
                </td>
                <td className="text-xs">
                  {d.verdicts ? (
                    <div className="space-y-0.5 whitespace-nowrap">
                      <div><Calc text={`${d.verdicts.tail} Tail · ${d.verdicts.fade} Fade`} how={`Per-wallet verdicts of proven wallets\n${srcLine(d)}`} /></div>
                      <div><Calc text={`${d.verdicts.no_edge} no edge · ${d.verdicts.insufficient} not enough`} how={`No edge after costs · not enough evidence (too few trades or stocks)\n${srcLine(d)}`} /></div>
                    </div>
                  ) : (
                    <span className="na whitespace-nowrap" title="Snapshots before 12 Dec 2026 did not store closed trades, so wallets could not be scored one by one">n/a: trades not stored</span>
                  )}
                </td>
                <td className="whitespace-nowrap text-xs">
                  {d.top_buy ? <Calc className="text-buy" text={`${d.top_buy.ticker} ${fmtUsd(d.top_buy.net7d, { signed: true })}`} how={`Largest net buying by proven wallets, 7 days, all wrappers\n${srcLine(d)}`} /> : <span className="na">n/a</span>}
                  {' / '}
                  {d.top_sell ? <Calc className="text-sell" text={`${d.top_sell.ticker} ${fmtUsd(d.top_sell.net7d, { signed: true })}`} how={`Largest net selling by proven wallets, 7 days, all wrappers\n${srcLine(d)}`} /> : <span className="na">n/a</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="max-w-3xl text-sm leading-relaxed text-mute">
        <h2 className="mb-2 text-base font-semibold text-ink">Reading this</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Follow results are marked to each day&rsquo;s price, so they move with the market as well as with the wallets.</li>
          <li>The follow window was 7 days in the first snapshot and 30 days after; hover a figure to see which.</li>
          <li>A new row is added by the daily refresh (<code>npm run history</code>); older rows come from the snapshots committed to git.</li>
        </ul>
      </section>
    </div>
  );
}
