import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSnapshot } from '@/lib/server/snapshot';
import { fmtDuration, fmtNum, fmtPct, fmtTime, fmtUsd, shortAddr, tokenSymbol } from '@/lib/format';
import { FOLLOW_SKIP_REASON, followSkipNote, followSlippage } from '@/lib/engine/followCost';
import { Calc, Src } from '@/components/Src';
import { Sources, StatusBadge, VerdictBadge } from '@/components/bits';
import { LiveWallet } from '@/components/LiveWallet';
import { EVIDENCE, FOLLOW } from '@/config/filters';

/** Green/red for a figure; nothing for n/a, so missing data never reads as a gain. */
const pnlTone = (v: number | null) => (v === null ? '' : v >= 0 ? 'text-buy' : 'text-sell');

function seedLabel(src: string, sym: (s: string) => string) {
  const [kind, token, sort] = src.split(':');
  if (kind === 'top_traders') return `top traders of ${sym(token)} (${sort?.replace(/_usd_desc|_desc/, '').replace(/_/g, ' ')})`;
  if (kind === 'top_holders') return `top holders of ${sym(token)}`;
  return src;
}

export default async function WalletPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const snap = getSnapshot();
  const w = snap?.wallets[address];
  if (!snap || !w) notFound();

  const byMint = new Map(snap.stocks.flatMap((s) => s.wrappers.map((x) => [x.mint, { ticker: s.ticker, symbol: tokenSymbol(x.symbol, s.ticker) }] as const)));
  const bySymbol = new Map(snap.stocks.flatMap((s) => s.wrappers.map((x) => [x.symbol, tokenSymbol(x.symbol, s.ticker)] as const)));
  const sym = (m: string) => byMint.get(m)?.symbol ?? shortAddr(m);
  const m = w.metrics;
  const rep = w.cg_reported_realized_stocks.value;
  const mat = w.matched_pnl_stocks.value;
  const ev = snap.evidence_summary?.config ?? EVIDENCE;

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2"><Link href="/wallets">Wallets</Link> / {shortAddr(address)}</p>
          <h1 className="num break-all text-xl font-semibold sm:text-2xl">{address}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-mute">
            <StatusBadge status={w.status} />
            {w.evidence?.verdict && <VerdictBadge label={w.evidence.verdict.label} reason={w.evidence.verdict.reason} />}
            {w.labels.map((l) => <span key={l} className="rounded border border-rule px-1.5 text-xs">CoinGecko label: {l}</span>)}
            <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer">Solscan</a>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-mute">Score</p>
          <p className="font-display text-5xl font-bold leading-none">{w.score.total.toFixed(0)}<span className="text-xl text-mute">/100</span></p>
        </div>
      </section>

      {(w.flags.length > 0 || w.score.reasons.length > 0) && (
        <section className={`panel border-l-4 p-4 ${w.flags.length ? 'border-l-warn' : w.status === 'qualified' ? 'border-l-buy' : 'border-l-mute'}`}>
          <h2 className="font-semibold">
            {w.flags.length ? 'Why this wallet is flagged' : w.status === 'qualified' ? 'Why this wallet is proven' : w.status === 'unprofitable' ? 'Why this wallet is unprofitable' : 'Why this wallet is not proven yet'}
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {w.flags.map((f) => <li key={f.code}>{f.reason}</li>)}
            {!w.flags.length && w.score.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="panel p-5 lg:col-span-2">
          <h2 className="font-display text-xl font-bold">Profit on tokenized stocks</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-3">
            <div><dt className="text-xs text-mute">Reported by CoinGecko</dt><dd className="text-2xl"><Src s={w.cg_reported_realized_stocks} fmt={(v) => fmtUsd(v, { signed: true })} /></dd></div>
            <div><dt className="text-xs text-mute">Matched to on-chain buys</dt><dd className={`text-2xl ${(mat ?? 0) >= 0 ? 'text-buy' : 'text-sell'}`}><Src s={w.matched_pnl_stocks} fmt={(v) => fmtUsd(v, { signed: true })} /></dd></div>
            <div><dt className="text-xs text-mute">Sells covered by a buy</dt><dd className="text-2xl"><Src s={w.cost_basis_coverage} fmt={(v) => fmtPct(v * 100, { digits: 0 })} /></dd></div>
          </dl>
          <p className="mt-3 text-sm text-mute">
            {rep !== null && mat !== null && Math.abs(rep) > Math.abs(mat) * 1.5
              ? `CoinGecko counts tokens that arrived by transfer as bought at $0, so the reported figure is ${fmtUsd(rep - mat)} higher than what this wallet can be shown to have earned by trading.`
              : 'Reported and matched profit are close: most of what this wallet sold, it bought on-chain.'}
          </p>
          {w.stock_stats.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Token</th><th className="r">Bought</th><th className="r">Sold</th><th className="r">Reported</th><th className="r">Matched</th><th className="r">Covered</th></tr></thead>
                <tbody>
                  {[...w.stock_stats].sort((a, b) => Math.abs(b.matched_pnl_usd) - Math.abs(a.matched_pnl_usd)).map((t) => (
                    <tr key={t.mint}>
                      <td>{byMint.get(t.mint) ? <Link href={`/stock/${byMint.get(t.mint)!.ticker}`}>{sym(t.mint)}</Link> : t.symbol}</td>
                      <td className="r num">{fmtUsd(t.buy_usd)} <span className="text-xs text-mute">({t.buy_count})</span></td>
                      <td className="r num">{fmtUsd(t.sell_usd)} <span className="text-xs text-mute">({t.sell_count})</span></td>
                      <td className="r num">{fmtUsd(t.reported_realized_usd, { signed: true })}</td>
                      <td className={`r num ${t.matched_pnl_usd >= 0 ? 'text-buy' : 'text-sell'}`}>{fmtUsd(t.matched_pnl_usd, { signed: true })}</td>
                      <td className="r num">{t.coverage === null ? <span className="na">n/a</span> : fmtPct(t.coverage * 100, { digits: 0 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-mute">Per-token rows from /onchain/wallets/{'{address}'}/pnl. Matched = min(bought, sold) × (avg sell − avg buy).</p>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="panel p-5">
            <h2 className="font-display text-lg font-bold">Score breakdown</h2>
            <ul className="mt-3 space-y-3">
              {w.score.components.map((c) => (
                <li key={c.key}>
                  <div className="flex justify-between text-sm"><span>{c.label}</span><span className="num">{c.points.toFixed(1)} / {c.max}</span></div>
                  <div className="mt-1 h-1.5 rounded bg-paper"><div className="h-full rounded bg-engrave" style={{ width: `${(c.points / c.max) * 100}%` }} /></div>
                  <p className="mt-1 text-xs text-mute">{c.explain}</p>
                </li>
              ))}
            </ul>
          </div>
          <LiveWallet address={address} />
        </div>
      </section>

      {m && (
        <section className="panel grid gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
          <div><p className="text-xs text-mute">Closed trades</p><Src s={m.closed_lots} fmt={(v) => fmtNum(v)} /></div>
          <div><p className="text-xs text-mute">Win rate</p><Src s={m.consistency} fmt={(v) => fmtPct(v * 100, { digits: 0 })} /></div>
          <div><p className="text-xs text-mute">Median hold</p><Src s={m.median_hold_seconds} fmt={(v) => fmtDuration(v)} /></div>
          <div><p className="text-xs text-mute">Active span</p><Src s={m.active_span_days} fmt={(v) => `${fmtNum(v, 0)} days`} /></div>
          <div><p className="text-xs text-mute">Trades per active day</p><Src s={m.trades_per_active_day} fmt={(v) => fmtNum(v, 1)} /></div>
          <div><p className="text-xs text-mute">Wrapper-to-wrapper share</p><Src s={m.wrapper_arb_share} fmt={(v) => fmtPct(v * 100, { digits: 0 })} /></div>
          {m.trade_history_truncated && <p className="text-xs text-warn sm:col-span-3 lg:col-span-6">Trade history hit the page limit, so these metrics use the most recent trades only.</p>}
        </section>
      )}

      {w.evidence && (
        <section className="panel p-5" aria-labelledby="evidence">
          <h2 id="evidence" className="font-display text-xl font-bold">Tail or fade? What the evidence says</h2>
          {w.evidence.verdict ? (
            <div className="mt-3 flex flex-wrap items-start gap-3">
              <VerdictBadge label={w.evidence.verdict.label} reason={w.evidence.verdict.reason} />
              <p className="max-w-2xl text-sm">
                {w.evidence.verdict.reason}{' '}
                {w.evidence.verdict.follower_mean_pct !== null && (
                  <span className="text-mute">
                    At {w.evidence.verdict.delay_min} min: following <Calc className="num" text={fmtPct(w.evidence.verdict.follower_mean_pct, { signed: true })} how={`${w.evidence.verdict.source_endpoint}\nFetched: ${fmtTime(w.evidence.verdict.fetched_at)}`} />, doing the opposite <Calc className="num" text={fmtPct(w.evidence.verdict.fade_mean_pct, { signed: true })} how={`${w.evidence.verdict.source_endpoint}\nFetched: ${fmtTime(w.evidence.verdict.fetched_at)}`} /> per trade after costs.
                  </span>
                )}
              </p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-mute">No verdict: only proven wallets with trades in the last {FOLLOW.lookbackDays} days get one.</p>
          )}
          <p className="mt-2 text-xs text-mute">Fade means doing the opposite with a position you already hold; tokenized stocks can&rsquo;t be shorted on spot. <Link href="/method#evidence">How this is decided</Link>.</p>
          <dl className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-mute">Luck test ({fmtNum(ev.bootstrapDraws)} re-draws of its {fmtNum(w.evidence.luck.lots)} closed trades)</dt>
              <dd className="mt-1 text-sm">Profit ≤ 0 in <Src className="num font-semibold" s={w.evidence.luck.share_nonpositive} fmt={(v) => fmtPct(v * 100, { digits: 0 })} /> of re-draws; best trade = <Src className="num font-semibold" s={w.evidence.luck.top_lot_share} fmt={(v) => fmtPct(v * 100, { digits: 0 })} /> of profit</dd>
            </div>
            <div>
              <dt className="text-xs text-mute">Earlier period (closed before the last {ev.oosLastDays} days{w.evidence.oos.first_lots ? `, ${w.evidence.oos.first_lots} trades` : ''})</dt>
              <dd className={`mt-1 text-xl ${pnlTone(w.evidence.oos.first_pnl_usd.value)}`}><Src className="num" s={w.evidence.oos.first_pnl_usd} fmt={(v) => fmtUsd(v, { signed: true })} /></dd>
            </div>
            <div>
              <dt className="text-xs text-mute">Last {ev.oosLastDays} days{w.evidence.oos.last_lots ? ` (${w.evidence.oos.last_lots} trades)` : ''}</dt>
              <dd className={`mt-1 text-xl ${pnlTone(w.evidence.oos.last_pnl_usd.value)}`}><Src className="num" s={w.evidence.oos.last_pnl_usd} fmt={(v) => fmtUsd(v, { signed: true })} /></dd>
            </div>
          </dl>
          <Sources onchain />
        </section>
      )}

      {w.follow && (
        <section className="panel p-5">
          <h2 className="font-display text-xl font-bold">What following this wallet would have earned</h2>
          <p className="mt-1 text-sm text-mute">Each of its stock trades in the last {FOLLOW.lookbackDays} days, copied late at the CoinGecko minute price plus estimated slippage for a {fmtUsd(w.follow.default_size_usd)} trade, held to the current price.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Delay</th><th className="r">Trades</th><th className="r">Leader avg</th><th className="r">Follower avg</th><th className="r">Cost of delay + slippage</th><th className="r">Follower in profit</th></tr></thead>
              <tbody>
                {FOLLOW.delaysMin.map((d) => {
                  const st = w.follow!.stats_by_delay[String(d)];
                  const how = `computed: walletFollowStats(followOutcome(...)) over /onchain/networks/solana/tokens/{mint}/ohlcv/minute`;
                  return (
                    <tr key={d}>
                      <td className="num">{d} min</td>
                      <td className="r num">{st?.n ?? 0}</td>
                      {st && st.n ? (
                        <>
                          <td className={`r ${(st.avgLeaderReturnPct ?? 0) >= 0 ? 'text-buy' : 'text-sell'}`}><Calc text={fmtPct(st.avgLeaderReturnPct, { signed: true })} how={how} /></td>
                          <td className={`r ${(st.avgFollowerReturnPct ?? 0) >= 0 ? 'text-buy' : 'text-sell'}`}><Calc text={fmtPct(st.avgFollowerReturnPct, { signed: true })} how={how} /></td>
                          <td className="r"><Calc text={fmtPct(st.avgCostGapPct)} how={how} /></td>
                          <td className="r num">{fmtPct((st.hitRate ?? 0) * 100, { digits: 0 })}</td>
                        </>
                      ) : (
                        <td colSpan={4} className="na text-xs">n/a: no minute candle near these trades</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            const note = followSkipNote(w.follow.stats_by_delay[String(FOLLOW.delaysMin[1])]?.skipped);
            return note ? <p className="mt-2 text-xs text-mute">{note}</p> : null;
          })()}
          {w.follow.trades.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-engrave">Show {w.follow.trades.length > 40 ? `40 of the ${w.follow.trades.length}` : `the ${w.follow.trades.length}`} trades</summary>
              <div className="mt-2 overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>When</th><th>Side</th><th>Token</th><th className="r">Leader price</th>{FOLLOW.delaysMin.map((d) => <th key={d} className="r">+{d} min</th>)}<th className="r">Now</th><th className="r">Tx</th></tr></thead>
                  <tbody>
                    {w.follow.trades.slice(0, 40).map((t) => (
                      <tr key={t.tx + t.mint + t.side}>
                        <td className="num text-xs">{fmtTime(t.ts).slice(5)}</td>
                        <td className={`num text-xs font-semibold capitalize ${t.side === 'buy' ? 'text-buy' : 'text-sell'}`}>{t.side}</td>
                        <td className="text-xs">
                          {sym(t.mint)}
                          {(() => {
                            const s = followSlippage(w.follow!.default_size_usd, t.reserve_usd);
                            return 'skip' in s ? (
                              <div className="na whitespace-nowrap" title={`Left out of follow-cost and verdicts: ${FOLLOW_SKIP_REASON[s.skip]} (liquidity ${t.reserve_usd === null ? 'n/a' : fmtUsd(t.reserve_usd, { price: t.reserve_usd < 100 })})`}>
                                n/a: {s.skip === 'thin_pool' ? `pool ${fmtUsd(t.reserve_usd, { price: (t.reserve_usd ?? 0) < 100 })}` : 'no liquidity figure'}
                              </div>
                            ) : null;
                          })()}
                        </td>
                        <td className="r num">{fmtUsd(t.leader_price, { price: true })}</td>
                        {FOLLOW.delaysMin.map((d) => <td key={d} className="r num">{t.entries[String(d)] == null ? <span className="na">n/a</span> : fmtUsd(t.entries[String(d)], { price: true })}</td>)}
                        <td className="r num">{fmtUsd(t.now_price, { price: true })}</td>
                        <td className="r"><a className="text-xs" href={`https://solscan.io/tx/${t.tx}`} target="_blank" rel="noreferrer">view</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <Sources onchain />
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="panel p-5">
          <h2 className="font-display text-lg font-bold">Stock holdings (snapshot)</h2>
          {w.holdings?.value?.length ? (
            <ul className="mt-2 space-y-1 text-sm">
              {w.holdings.value.map((h) => <li key={h.mint} className="flex justify-between"><span>{sym(h.mint)}</span><Src s={{ ...w.holdings!, value: h.value_usd }} fmt={(v) => fmtUsd(v)} /></li>)}
            </ul>
          ) : (
            <p className="na mt-2 text-sm">{w.holdings ? 'No tracked stock tokens held.' : 'n/a: holdings fetched for the top 80 wallets only.'}</p>
          )}
        </div>
        <div className="panel p-5">
          <h2 className="font-display text-lg font-bold">Stock tokens received by transfer</h2>
          {w.transfers_in?.value?.length ? (
            <ul className="mt-2 space-y-1 text-sm">
              {w.transfers_in.value.map((t) => <li key={t.mint} className="flex justify-between"><span>{bySymbol.get(t.symbol) ?? t.symbol}</span><span className="num">{fmtNum(t.qty, 2)} in {t.count} transfers</span></li>)}
            </ul>
          ) : (
            <p className="na mt-2 text-sm">{w.transfers_in ? 'None found.' : 'n/a: transfers fetched for the top 80 wallets only.'}</p>
          )}
          <p className="mt-2 text-xs text-mute">Tokens that arrive without a buy have no cost basis, which is why CoinGecko&rsquo;s realized PnL can overstate trading profit.</p>
        </div>
        <div className="panel p-5">
          <h2 className="font-display text-lg font-bold">LP positions</h2>
          {w.lp_positions.length ? (
            <ul className="mt-2 space-y-2 text-sm">
              {w.lp_positions.map((p) => (
                <li key={p.position}>
                  <span className="mr-1 text-xs text-mute">{p.venue === 'raydium-clmm' ? 'Raydium' : p.venue === 'orca' ? 'Orca' : 'Meteora'}</span>
                  <span className="num">{fmtUsd(p.min_price_usd, { price: true })} – {fmtUsd(p.max_price_usd, { price: true })}</span>{' '}
                  <span className="text-xs text-mute">{p.stance} price{p.is_out_of_range ? ', out of range' : ''}{p.pnl_usd !== null ? `, PnL ${fmtUsd(p.pnl_usd, { signed: true })}` : ''}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="na mt-2 text-sm">No open positions in the pools we checked.</p>
          )}
        </div>
      </section>

      <p className="text-xs text-mute">Found via CoinGecko: {w.seed_sources.slice(0, 4).map((s) => seedLabel(s, (t) => bySymbol.get(t) ?? t.toUpperCase())).join('; ')}{w.seed_sources.length > 4 ? ` and ${w.seed_sources.length - 4} more` : ''}.</p>
    </div>
  );
}
