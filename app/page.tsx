import Link from 'next/link';
import { getSnapshot } from '@/lib/server/snapshot';
import { followSummary } from '@/lib/engine/summary';
import { followSkipNote } from '@/lib/engine/followCost';
import { fmtNum, fmtPct, fmtTime, fmtUsd, shortAddr } from '@/lib/format';
import { Calc, Src } from '@/components/Src';
import { NetBar, Sources, Sparkline, StatusBadge, VerdictBadge } from '@/components/bits';
import { FOLLOW } from '@/config/filters';
import { VENUE_DEX_IDS, VENUE_SHORT } from '@/lib/venues';

export default function FlowsPage() {
  const snap = getSnapshot();
  if (!snap) return <p className="na">No snapshot yet. Run <code>npm run snapshot</code>.</p>;

  const wallets = Object.values(snap.wallets);
  const count = (s: string) => wallets.filter((w) => w.status === s).length;
  const proven = wallets.filter((w) => w.status === 'qualified').sort((a, b) => b.score.total - a.score.total);
  const provenLps = Object.values(snap.lp_wallets ?? {}).filter((w) => w.score.status === 'qualified').length;
  const lpVenues = (['meteora', 'raydium-clmm', 'orca'] as const).filter((v) => v === 'meteora' || snap.lp_wallets_meta?.venues?.[v]).map((v) => VENUE_SHORT[v]).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const cov = snap.lp_coverage;
  const covTotal = cov ? Object.values(cov.by_venue).reduce((a, x) => a + x.reserve_usd, 0) : 0;
  const covTracked = cov ? (['meteora', 'raydium-clmm', 'orca'] as const).filter((v) => v === 'meteora' || snap.lp_wallets_meta?.venues?.[v]).reduce((a, v) => a + VENUE_DEX_IDS[v].reduce((b, id) => b + (cov.by_venue[id]?.reserve_usd ?? 0), 0), 0) : 0;
  const reported = wallets.reduce((a, w) => a + (w.cg_reported_realized_stocks.value ?? 0), 0);
  const matched = wallets.reduce((a, w) => a + (w.matched_pnl_stocks.value ?? 0), 0);
  const delay = String(FOLLOW.delaysMin[1]);
  const fs = followSummary(proven.flatMap((w) => (w.follow?.stats_by_delay[delay] ? [w.follow.stats_by_delay[delay]] : [])));

  const skipNote = fs ? followSkipNote(fs.skipped) : null;
  const followHow = fs
    ? `${fs.trades} trades by ${fs.wallets} proven wallets, last ${FOLLOW.lookbackDays} days, marked to current price${skipNote ? `\n${skipNote}` : ''}\nSource: /onchain/networks/solana/wallets/{address}/trades + /onchain/networks/solana/tokens/{mint}/ohlcv/minute + /onchain/networks/solana/tokens/{mint} (total_reserve_in_usd)`
    : '';
  const stocks = [...snap.stocks].sort((a, b) => Math.abs(b.flows?.net7d ?? 0) - Math.abs(a.flows?.net7d ?? 0));
  const maxNet = Math.max(...stocks.map((s) => Math.abs(s.flows?.net7d ?? 0)));

  return (
    <div className="space-y-12">
      <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <div>
          <p className="eyebrow mb-3">Net flow from proven wallets, last 7 days</p>
          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
            Of {fmtNum(wallets.length)} wallets trading tokenized stocks, {proven.length} have a proven record. Here&rsquo;s where they&rsquo;re moving.
          </h1>
        </div>
        <div className="panel p-5 text-[15px] leading-relaxed">
          <p>
            CoinGecko reports{' '}
            <Calc className="font-semibold" text={fmtUsd(reported)} how={`Sum of realized_pnl_usd on stock tokens\nSource: /onchain/wallets/{address}/pnl\n${wallets.length} wallets`} /> realized profit on stock tokens across the{' '}
            {fmtNum(wallets.length)} wallets we checked. Only{' '}
            <Calc className="font-semibold text-buy" text={fmtUsd(matched)} how={'Matched PnL = min(bought, sold) × (avg sell − avg buy)\nSource: /onchain/wallets/{address}/pnl'} /> of it comes from tokens they actually bought on-chain and sold. The rest is mostly tokens transferred in, which count as zero cost.
          </p>
          <p className="mt-3 text-mute">
            {count('flagged')} flagged as bots, market makers, arbitrage or LP · {count('unprofitable')} unprofitable · {count('unproven')} too new to judge ·{' '}
            <span className="text-buy">{proven.length} proven</span>. {snap.lp_wallets_meta && <>Separately, <Link href="/lps">{provenLps} proven LPs</Link> on {lpVenues}. </>}<Link href="/method">How wallets are judged</Link>
          </p>
        </div>
      </section>

      <section aria-label="Headline numbers">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="panel p-4">
            <dt className="text-xs text-mute">Proven wallets</dt>
            <dd className="mt-1 whitespace-nowrap text-xl sm:text-2xl"><Calc className="num" text={`${proven.length} of ${fmtNum(wallets.length)}`} how={`Passed every filter in config/filters.ts\n${count('flagged')} flagged · ${count('unprofitable')} unprofitable · ${count('unproven')} unproven\nWallets from /onchain/networks/solana/tokens/{mint}/top_traders + /top_holders\nJudged on /onchain/networks/solana/wallets/{address}/trades, /onchain/wallets/{address}/pnl, /transfers and /balances`} /></dd>
          </div>
          {fs ? (
            <>
              <div className="panel p-4">
                <dt className="text-xs text-mute">Leaders made, per trade</dt>
                <dd className="mt-1 whitespace-nowrap text-xl sm:text-2xl"><Calc className={`num ${fs.leaderAvgPct >= 0 ? 'text-buy' : 'text-sell'}`} text={fmtPct(fs.leaderAvgPct, { signed: true })} how={`${followHow}\nLeader: own fill price → current price`} /></dd>
              </div>
              <div className="panel p-4">
                <dt className="text-xs text-mute">Followers made, {delay} min late</dt>
                <dd className="mt-1 whitespace-nowrap text-xl sm:text-2xl"><Calc className={`num ${fs.followerAvgPct >= 0 ? 'text-buy' : 'text-sell'}`} text={fmtPct(fs.followerAvgPct, { signed: true })} how={`${followHow}\nFollower: minute close ${delay} min later + slippage → current price`} /></dd>
              </div>
              <div className="panel p-4">
                <dt className="text-xs text-mute">Cost of being late</dt>
                <dd className="mt-1 whitespace-nowrap text-xl sm:text-2xl"><Calc className="num" text={fmtPct(fs.costGapAvgPct)} how={`Leader return − follower return, averaged\n${followHow}`} /></dd>
              </div>
            </>
          ) : (
            <div className="panel p-4 lg:col-span-3"><dt className="text-xs text-mute">Following them</dt><dd className="na mt-1">n/a: no followed trades in the window.</dd></div>
          )}
        </dl>
        {skipNote && <p className="mt-2 text-xs text-mute">{skipNote}</p>}
        {snap.evidence_summary && (() => {
          const ev = snap.evidence_summary;
          const c = ev.config;
          const how = `${ev.source_endpoint}\nFetched: ${fmtTime(ev.fetched_at)}`;
          const g = ev.group;
          const ghow = g ? `${g.source_endpoint}\nFetched: ${fmtTime(g.fetched_at)}` : '';
          const vhow = `Verdicts on proven wallets at ${c.verdictDelayMin} min delay: needs ${c.minFollowTrades}+ followed trades and a result that comes up by chance at most ${c.maxPValue * 100}% of the time (sign-flip test on per-stock totals)\n${how}`;
          return (
            <div className="panel mt-3 p-4">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">Is following proven wallets worth it?</span>
                {g ? <VerdictBadge label={g.label} reason={g.reason} /> : <span className="na">n/a: no followed trades in this snapshot</span>}
              </p>
              {g && (
                <p className="mt-1 text-sm">
                  {g.reason}{' '}
                  <span className="text-mute">
                    All <Calc className="num" text={fmtNum(g.n)} how={ghow} /> followed trades of {g.wallets} proven wallets pooled, at {g.delay_min} min delay: following <Calc className={`num ${(g.follower_mean_pct ?? 0) >= 0 ? 'text-buy' : 'text-sell'}`} text={fmtPct(g.follower_mean_pct, { signed: true })} how={ghow} />, doing the opposite <Calc className={`num ${(g.fade_mean_pct ?? 0) >= 0 ? 'text-buy' : 'text-sell'}`} text={fmtPct(g.fade_mean_pct, { signed: true })} how={ghow} /> per trade after costs.
                  </span>
                </p>
              )}
              <p className="mt-2 text-sm text-mute">
                One by one: <Calc className="num text-buy" text={`${ev.verdicts.tail} Tail`} how={vhow} /> · <Calc className="num text-sell" text={`${ev.verdicts.fade} Fade`} how={vhow} /> · <Calc className="num" text={`${ev.verdicts.no_edge ?? 0} no edge after costs`} how={vhow} /> · <Calc className="num" text={`${ev.verdicts.insufficient} not enough evidence`} how={vhow} />.{' '}
                Of <Calc className="num" text={fmtNum(ev.oos.profitable_first)} how={`Non-flagged wallets profitable on trades closed before the last ${c.oosLastDays} days (${ev.oos.wallets} with enough trades in both periods)\n${how}`} /> wallets profitable before the last {c.oosLastDays} days,{' '}
                <Calc className="num" text={fmtNum(ev.oos.stayed_profitable)} how={`Of those, profitable again on trades closed in the last ${c.oosLastDays} days\n${how}`} /> stayed profitable. <Link href="/method#evidence">How this is decided</Link>
              </p>
            </div>
          );
        })()}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold">Where proven wallets moved</h2>
          <p className="text-sm text-mute">Buys minus sells, all wrappers combined (Backpack, xStocks, Ondo). Wrapper-to-wrapper swaps excluded.</p>
        </div>
        <div className="panel overflow-x-auto">
          <table className="tbl tbl-sticky">
            <thead>
              <tr>
                <th>Stock</th>
                <th className="r">Tokenized price</th>
                <th>7d</th>
                <th className="r">Net 7d</th>
                <th className="w-48"><span className="sr-only">Net flow bar</span></th>
                <th className="r">Buyers / sellers</th>
                <th className="r">Net 24h</th>
                <th className="r" title="Distinct LP owners whose range (Meteora DLMM, Raydium CLMM, Orca) sits above / around / below price">LP above · around · below</th>
              </tr>
            </thead>
            <tbody>
              {stocks.map((s) => {
                const f = s.flows;
                const how = `${s.flows_source.source_endpoint}\nFetched: ${s.flows_source.fetched_at.slice(0, 16)} UTC`;
                const lp = s.lp.reduce((a, p) => ({ above: a.above + p.summary.above, around: a.around + p.summary.around, below: a.below + p.summary.below }), { above: 0, around: 0, below: 0 });
                return (
                  <tr key={s.rwa_id}>
                    <td>
                      <Link href={`/stock/${s.ticker}`} className="font-display text-base font-bold text-ink no-underline hover:text-engrave">{s.ticker}</Link>
                      <div className="max-w-44 truncate text-xs text-mute">{s.name}</div>
                    </td>
                    <td className="r">
                      <Src s={s.tokenized_market.price_usd} fmt={(v) => fmtUsd(v, { price: true })} />
                      <div className="text-xs"><Src s={s.tokenized_market.change24h_pct} fmt={(v) => fmtPct(v, { signed: true })} className={(s.tokenized_market.change24h_pct.value ?? 0) >= 0 ? 'text-buy' : 'text-sell'} /></div>
                    </td>
                    <td><Sparkline values={s.tokenized_market.sparkline7d.value ?? []} width={80} height={24} /></td>
                    {f ? (
                      <>
                        <td className={`r font-semibold ${f.net7d >= 0 ? 'text-buy' : 'text-sell'}`}><Calc text={fmtUsd(f.net7d, { signed: true })} how={`Bought ${fmtUsd(f.buy7d)} − sold ${fmtUsd(f.sell7d)}, ${f.trades7d} on-chain swaps\n${how}`} /></td>
                        <td><NetBar value={f.net7d} max={maxNet} /></td>
                        <td className="r num">{f.buyers7d} / {f.sellers7d}</td>
                        <td className="r"><Calc text={fmtUsd(f.net24h, { signed: true })} how={`${f.wallets24h} wallets in 24h\n${how}`} /></td>
                      </>
                    ) : (
                      <td colSpan={4} className="na text-xs">n/a: no proven-wallet trades in 7 days</td>
                    )}
                    <td className="r num text-xs">{s.lp.length ? `${lp.above} · ${lp.around} · ${lp.below}` : <span className="na">no LP pool ≥ $10k</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {cov && covTotal > 0 && (
          <p className="mt-2 text-xs text-mute">
            LP columns cover {lpVenues}: <Calc text={fmtUsd(covTracked)} how={`Sum of reserve_in_usd for ${lpVenues} pools of the tracked stock tokens\nOut of ${fmtUsd(covTotal)} across all ${Object.keys(cov.by_venue).length} DEXes (incl. prop AMMs and launchpads with no outside LPs)\nSource: ${cov.source_endpoint}\nFetched: ${cov.fetched_at.slice(0, 16)} UTC`} /> of {fmtUsd(covTotal)} stock-pool liquidity ({fmtPct((covTracked / covTotal) * 100, { digits: 0 })}). Largest positions per pool only; see each stock page.
          </p>
        )}
        <Sources cg onchain meteora rpc clmm />
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_1.6fr]">
        <div className="panel p-5">
          <p className="eyebrow mb-2">If you had copied them</p>
          <h2 className="font-display text-2xl font-bold">Following {delay} minutes late</h2>
          {fs ? (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-4">
                <div><dt className="text-xs text-mute">Followed trades in profit</dt><dd className="text-2xl"><Calc className="num" text={fmtPct(fs.hitRate * 100, { digits: 0 })} how={`Share of followed trades with follower return > 0\n${followHow}`} /></dd></div>
                <div><dt className="text-xs text-mute">Trades followed</dt><dd className="text-2xl"><Calc className="num" text={fmtNum(fs.trades)} how={`Proven-wallet trades with a minute candle at the follow time\n${followHow}`} /></dd></div>
              </dl>
              <p className="mt-4 text-xs text-mute">
                Average per trade over {fs.trades} trades by {fs.wallets} proven wallets in the last {FOLLOW.lookbackDays} days, marked to the current price.
                Follower enters at the CoinGecko minute price {delay} min after the leader, with slippage estimated for a {fmtUsd(proven[0]?.follow?.default_size_usd ?? 1000)} trade. Wallet pages show 5, 30 and 60 min.
              </p>
            </>
          ) : (
            <p className="na mt-3">n/a: no followed trades in the window.</p>
          )}
        </div>

        <div className="panel overflow-x-auto">
          <div className="flex items-baseline justify-between px-4 pt-4">
            <h2 className="font-display text-xl font-bold">Top proven traders</h2>
            <Link href="/wallets" className="text-sm">All {fmtNum(wallets.length)} traders</Link>
          </div>
          <table className="tbl mt-2">
            <thead>
              <tr><th>Wallet</th><th className="r">Score</th><th className="r">Matched PnL</th><th className="r">Closed trades</th><th className="r">Win rate</th><th className="r">Follower vs leader</th></tr>
            </thead>
            <tbody>
              {proven.slice(0, 8).map((w) => {
                const st = w.follow?.stats_by_delay[delay];
                return (
                  <tr key={w.address}>
                    <td><Link href={`/wallet/${w.address}`} className="num">{shortAddr(w.address)}</Link> <StatusBadge status={w.status} /></td>
                    <td className="r num font-semibold">{w.score.total.toFixed(0)}</td>
                    <td className="r"><Src s={w.matched_pnl_stocks} fmt={(v) => fmtUsd(v, { signed: true })} /></td>
                    <td className="r"><Src s={w.metrics?.closed_lots} fmt={(v) => fmtNum(v)} /></td>
                    <td className="r"><Src s={w.metrics?.consistency} fmt={(v) => fmtPct(v * 100, { digits: 0 })} /></td>
                    <td className="r num text-xs">{st && st.n ? `${fmtPct(st.avgFollowerReturnPct, { signed: true })} vs ${fmtPct(st.avgLeaderReturnPct, { signed: true })}` : <span className="na">no recent trades</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
