import { getSnapshot } from '@/lib/server/snapshot';
import { EVIDENCE, FILTERS, FOLLOW, GUARD, LP_SCORE, SCORE } from '@/config/filters';
import { fmtDuration, fmtNum, fmtTime } from '@/lib/format';
import { minStocksForVerdict } from '@/lib/engine/evidence';

const ENDPOINTS: [string, string][] = [
  ['/rwas/list, /rwas/issuers/{id}, /rwas/{id}', 'Which tokenized stocks exist, their issuers, and the tokenized market price, cap, volume and 7-day chart'],
  ['/onchain/networks/solana/tokens/multi/{addresses}', 'Solana price, 24h volume and liquidity for every wrapper token'],
  ['/onchain/networks/solana/tokens/{mint}/top_traders', 'Seed wallets, sorted three ways: realized PnL, buy volume, unrealized PnL'],
  ['/onchain/networks/solana/tokens/{mint}/top_holders', 'More seed wallets, plus CoinGecko’s LP labels to exclude pool vaults'],
  ['/onchain/wallets/{address}/pnl', 'Per-token buys, sells, average prices and reported realized PnL'],
  ['/onchain/networks/solana/wallets/{address}/trades', 'Each stock trade (90 days) for holding time, win rate, flows and follow-cost'],
  ['/onchain/wallets/{address}/balances', 'Current stock holdings'],
  ['/onchain/networks/solana/wallets/{address}/transfers', 'Stock tokens received without a buy (evidence for low cost basis); LP deposits and withdrawals with the pool as counterparty (finds closed Raydium/Orca positions)'],
  ['/onchain/networks/solana/tokens/{mint}/pools', 'Meteora, Raydium CLMM and Orca pools to inspect for LP ranges; stock LP liquidity by venue'],
  ['/onchain/networks/solana/tokens/{mint}/ohlcv/hour', 'USD value of each LP deposit, withdrawal and fee claim at the time it happened'],
  ['/onchain/simple/networks/solana/token_price/{addresses}', 'Current prices to value open LP positions'],
  ['/onchain/networks/solana/tokens/{mint}/ohlcv/minute', 'Price 5, 30 and 60 minutes after each leader trade'],
  ['/onchain/networks/solana/tokens/{address}', 'Live reference price and decimals for the swap guard'],
];

export default function MethodPage() {
  const snap = getSnapshot();
  // Thresholds the stored verdicts were computed with; the live config only before the first evidence run.
  const ev = snap?.evidence_summary?.config ?? EVIDENCE;
  return (
    <article className="mx-auto max-w-3xl space-y-10 leading-relaxed">
      <header>
        <p className="eyebrow mb-2">Method</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">How a wallet earns &ldquo;proven&rdquo;</h1>
        <p className="mt-3 text-mute">
          Every threshold below is read from <code>config/filters.ts</code>, the same file the snapshot builder uses. Snapshot built {snap ? fmtTime(snap.generated_at) : 'n/a'}
          {snap && <> with {fmtNum(snap.calls.coingecko)} CoinGecko, {fmtNum(snap.calls.meteora)} Meteora and {fmtNum(snap.calls.rpc)} Solana RPC calls ({snap.errors.length} errors).</>}
        </p>
      </header>

      <section>
        <h2 className="font-display text-2xl font-bold">1. Profit that comes from trading</h2>
        <p className="mt-2">
          CoinGecko&rsquo;s realized PnL treats tokens that arrive by transfer as bought at $0. A wallet that receives stock tokens from an issuer or exchange and sells them looks hugely profitable. We use <strong>matched PnL</strong> instead: for each token, min(tokens bought, tokens sold) × (average sell price − average buy price). Only volume with an on-chain buy behind it counts.
        </p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">2. Not a bot, market maker or vault</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Under {FILTERS.minCostBasisCoverage * 100}% of sold tokens covered by a buy: flagged (profit can&rsquo;t be verified).</li>
          <li>Buys and sells within {FILTERS.mmBalanceTolerance * 100}% of each other over {fmtNum(FILTERS.mmMinTrades)}+ trades: market maker.</li>
          <li>More than {FILTERS.maxTradesPerDay} trades per active day: bot.</li>
          <li>Median hold under {fmtDuration(FILTERS.minMedianHoldSeconds)}: flipper.</li>
          <li>Over {FILTERS.maxWrapperArbShare * 100}% of trades swap one wrapper of a stock into another (xStocks ↔ Ondo ↔ Backpack): arbitrage.</li>
          <li>CoinGecko label {FILTERS.excludedLabels.map((l) => `“${l}”`).join(', ')}: pool vault, excluded.</li>
        </ul>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">3. Enough history, then a score</h2>
        <p className="mt-2">
          A wallet needs at least {SCORE.minClosedTrades} closed trades (buys matched to later sells, first in first out) over at least {SCORE.minActiveSpanDays} days, in the last {SCORE.tradeLookbackDays} days, and positive matched PnL. Then it is scored out of 100:
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
          <thead><tr><th>Part</th><th className="r">Points</th><th>Full credit at</th></tr></thead>
          <tbody>
            <tr><td>Matched PnL (log scale, losses score 0)</td><td className="r num">{SCORE.weights.matchedPnl}</td><td className="num">${fmtNum(SCORE.fullPnlUsd)}</td></tr>
            <tr><td>Win rate of closed trades</td><td className="r num">{SCORE.weights.consistency}</td><td>100%</td></tr>
            <tr><td>Number of closed trades</td><td className="r num">{SCORE.weights.sample}</td><td className="num">{SCORE.fullSampleTrades}</td></tr>
            <tr><td>Days active</td><td className="r num">{SCORE.weights.span}</td><td className="num">{SCORE.fullSpanDays} days</td></tr>
            <tr><td>Overall wallet PnL positive (CoinGecko, as reported)</td><td className="r num">{SCORE.weights.overall}</td><td>yes/no</td></tr>
          </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">4. Flows and LP positions</h2>
        <p className="mt-2">
          Net flow is buys minus sells by proven wallets only, all wrappers of a stock combined; swaps between wrappers of the same stock are left out. LP ranges come from three venues:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><b>Meteora DLMM</b>: we find position owners with Solana RPC, then read each owner&rsquo;s positions from Meteora&rsquo;s API. Meteora quotes ranges in the pool&rsquo;s quote token (USDC or SOL); we convert to USD using the CoinGecko price.</li>
          <li><b>Raydium CLMM and Orca Whirlpool</b>: these have no position API, so we read the programs directly. RPC <code>getProgramAccounts</code> returns every open position in a pool (tick range and liquidity); the range price is 1.0001<sup>tick</sup> and the tokens held follow from the liquidity and the pool&rsquo;s current price. Positions are NFTs, so the owner is whoever holds the NFT. We read the largest positions per pool by current value.</li>
        </ul>
        <p className="mt-2">        </p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">4b. Proven liquidity providers</h2>
        <p className="mt-2">
          LPs are judged separately from traders, on their whole position history in the tracked stock pools across all three venues (an LP on Meteora and Raydium is judged on both). Closed positions give realized PnL; open ones are marked to today&rsquo;s price. PnL is the same everywhere: withdrawals + fees + current value − deposits, each valued at the time.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><b>Meteora</b>: open and closed positions from <code>/positions/&#123;pool&#125;/pnl?status=all</code>.</li>
          <li><b>Raydium and Orca</b>: every transaction that touched the position (<code>getSignaturesForAddress</code>), decoded from the programs&rsquo; own events: opening deposit, added and removed liquidity, and fees (Raydium pays them in the remove event; Orca fee claims have no event, so the fee is what left the pool vaults beyond the principal, credited to the one known position whose account the transaction touched; if that is ambiguous the claim is left out). Closed positions no longer have an account, so we find them from the owner&rsquo;s CoinGecko transfers in the last 120 days where the pool is the counterparty, then decode those transactions. Each flow is valued at the CoinGecko hourly price of that hour.</li>
          <li>A Raydium/Orca position counts only if its history is complete: the opening deposit was found and the liquidity added minus removed equals the liquidity on-chain (zero if closed). Otherwise its PnL is n/a with the reason, not estimated. Raydium reward emissions (e.g. RAY incentives) and Orca reward claims are not counted, so those PnLs are slightly understated.</li>
          {snap?.lp_method_check && (() => {
            const c = snap.lp_method_check;
            const pct = (n: number | null, d = 1) => (n === null ? 'n/a' : `${(n * 100).toFixed(d)}%`);
            return (
              <li>
                <b>Checked against Meteora</b> ({fmtTime(c.generated_at)}): Meteora publishes its own per-position deposits, withdrawals and fees, so we ran the same transfer-based search on {c.pairs} Meteora LPs. It found the opening deposit for {c.open_found} of {c.positions} closed positions and the closing withdrawal for {c.close_found}. On the {c.compared} positions that did not overlap another of the owner&rsquo;s positions, token amounts differ from Meteora&rsquo;s by a median {pct(c.amount_median_diff, 2)} (90th percentile {pct(c.amount_p90_diff)}, {pct(c.amount_within_1pct, 0)} within 1%), and USD values at the CoinGecko hourly price by a median {pct(c.usd_median_diff)} (90th percentile {pct(c.usd_p90_diff)}). The large differences are on the quote side: part of a USDC or SOL deposit that did not show as a wallet transfer (for example SOL wrapped in a temporary account). Raydium and Orca amounts come from the programs&rsquo; own events, not from transfers, so this affects only how many closed positions are found, not their amounts.
              </li>
            );
          })()}
          <li>&ldquo;vs holding&rdquo; compares what came out of a position plus what is still in it with simply keeping the deposited tokens, both at today&rsquo;s price. It separates fees earned from impermanent loss.</li>
        </ul>
        <p className="mt-2">
          Proven needs at least {LP_SCORE.minClosedPositions} closed positions over {LP_SCORE.minSpanDays}+ days, realized PnL above zero, and open losses smaller than that. Score: realized PnL {LP_SCORE.weights.realizedPnl} (log scale, full at ${fmtNum(LP_SCORE.fullPnlUsd)}), closed positions in profit {LP_SCORE.weights.winRate}, number closed {LP_SCORE.weights.sample} (full at {LP_SCORE.fullClosedPositions}), days active {LP_SCORE.weights.span} (full at {LP_SCORE.fullSpanDays}).        </p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">5. The cost of following</h2>
        <p className="mt-2">
          For each stock trade a proven wallet made in the last {FOLLOW.lookbackDays} days, the follower enters {FOLLOW.delaysMin.join(', ')} minutes later at the CoinGecko minute close, paying slippage estimated as 2 × trade size ÷ liquidity (liquidity = 2 × CoinGecko total reserve across the token&rsquo;s pools, since Jupiter routes across them). A buy scores the return on $1 bought; a sell scores the dollars kept versus holding, per $1 sold (1 − now ÷ sell price), so buying and selling the same move cancel out before costs. Both are marked to the current price. Trades in pools with under ${fmtNum(FOLLOW.minReserveUsd)} of liquidity, or with no liquidity figure, are left out and shown as n/a: below that, a $1,000 follow costs over 20% in estimated slippage, and a near-empty pool would swamp every average. This is an estimate, not a backtest of fills.
        </p>
      </section>

      <section id="evidence">
        <h2 className="font-display text-2xl font-bold">5b. Tail, fade, or not enough evidence</h2>
        <p className="mt-2">
          Each proven wallet gets a verdict from its followed trades at {ev.verdictDelayMin} minutes delay, after slippage (trades with no liquidity figure or in pools under ${fmtNum(FOLLOW.minReserveUsd)} are left out, as in section 5):
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><strong>Tail</strong>: at least {ev.minFollowTrades} followed trades, followers gained on average, and a result that good would come up by chance at most {ev.maxPValue * 100}% of the time.</li>
          <li><strong>Fade</strong>: the same, for doing the opposite. On spot that means selling a position you already hold when they buy, or buying when they sell; tokenized stocks can&rsquo;t be shorted here.</li>
          <li><strong>No edge after costs</strong>: enough trades ({ev.minFollowTrades}+) in enough stocks ({minStocksForVerdict(ev.maxPValue)}+) to test, and neither side beat costs beyond chance. This is a finding, not missing data.</li>
          <li><strong>Not enough evidence</strong>: too few trades or stocks to test; the trader list shows what is missing.</li>
        </ul>
        <p className="mt-2">
          <strong>How &ldquo;by chance&rdquo; is measured.</strong> Trades in the same stock are marked to the same current price, so they rise and fall together; the test therefore counts stocks, not trades. If the wallet had no edge, each stock&rsquo;s total would be as likely to be a loss as a gain. We flip the sign of each stock&rsquo;s total in every possible way (a sign-flip test, exact up to {ev.exactSignFlipMaxStocks} stocks) and count how often the total comes out at least as good. Both sides are tested at {ev.maxPValue * 100}% each, so a wallet with no edge gets a Tail or Fade about {ev.maxPValue * 200}% of the time at most. With fewer than 6 stocks no result can pass, by design.
        </p>
        <p className="mt-2">
          <strong>All proven wallets together.</strong> The same test runs once on every proven wallet&rsquo;s followed trades pooled, which answers the app&rsquo;s main question: is following proven wallets, as a group, worth it after costs? Busy wallets weigh more, because every trade counts once.
        </p>
        <p className="mt-2">
          <strong>Luck test on its own trades.</strong> Each wallet&rsquo;s closed trades from the {SCORE.tradeLookbackDays}-day window are redrawn at random, with replacement, {fmtNum(ev.bootstrapDraws)} times (fixed seed {ev.seed}). The share of redraws with total profit at zero or below, and the share of profit from its single best trade, show whether the profit rests on a few trades. This is a description, not a verdict.
        </p>
        <p className="mt-2">
          <strong>Out of sample.</strong> The same closed trades are split into those closed before the last {ev.oosLastDays} days and those closed in it (at least {ev.minLotsPerHalf} in each). The home page counts how many wallets profitable in the earlier period stayed profitable in the later one (flagged wallets and wallets whose history hit the page cap are left out).
        </p>
        <p className="mt-2 text-mute">
          Limits: stocks also move together with the market, so the test can still overstate confidence; and {FOLLOW.lookbackDays} days of follow data is still short for wallets that trade rarely, so many get &ldquo;not enough evidence&rdquo;; the <a href="/wallets">trader list</a> shows what each one lacks.
        </p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">6. The swap guard</h2>
        <p className="mt-2">A follow swap runs through Jupiter and is signed in your own wallet. The server withholds the transaction unless:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Jupiter&rsquo;s price is within {GUARD.maxPriceDeviationPct}% of CoinGecko&rsquo;s live onchain price,</li>
          <li>price impact is at most {GUARD.maxSlippagePct}% (also the slippage limit sent to Jupiter), and</li>
          <li>the CoinGecko price is under {fmtDuration(GUARD.maxPriceAgeSec)} old.</li>
        </ul>
        <p className="mt-2 text-mute">If the wallet data is over {fmtDuration(GUARD.maxSnapshotAgeSec)} old you get a warning, not a block.</p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">Limits</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-mute">
          <li>Wallets come from CoinGecko&rsquo;s top traders and holders lists, so smaller skilled wallets can be missed. Not every seed wallet is scored, to stay within the call budget.</li>
          <li>Trade history is paged up to a cap per wallet; wallets that hit it are marked.</li>
          <li>Follow-cost uses minute closes, not order-book fills, and ignores fees.</li>
          <li>Verdicts rest on {FOLLOW.lookbackDays} days of followed trades, which move together; most wallets get &ldquo;not enough evidence&rdquo;, by design.</li>
          <li>LP venues: Meteora DLMM, Raydium CLMM and Orca. Smaller venues (Byreal, Raydium AMM/CPMM, PumpSwap) are not read; prop AMMs such as ZeroFi have no outside LPs. Raydium/Orca: the largest positions per pool only, and closed positions only from owners who still have one open.</li>
          <li>Wallets are shown by address only. We do not try to identify the people behind them.</li>
          <li>Perpetuals and other derivatives are out of scope.</li>
        </ul>
      </section>

      <section>
        <h2 className="font-display text-2xl font-bold">Data sources</h2>
        <p className="mt-2">Powered by <a href="https://www.coingecko.com/en/api/" target="_blank" rel="noreferrer">CoinGecko API</a>. Endpoints used:</p>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
          <tbody>
            {ENDPOINTS.map(([e, why]) => (
              <tr key={e}><td className="num text-xs">{e}</td><td className="text-sm">{why}</td></tr>
            ))}
            <tr><td className="num text-xs">dlmm.datapi.meteora.ag /pools, /positions/&#123;pool&#125;/pnl</td><td className="text-sm">Meteora DLMM pools and open position ranges</td></tr>
            <tr><td className="num text-xs">Solana RPC getProgramAccounts</td><td className="text-sm">Owners of DLMM positions; every Raydium CLMM / Orca position in a pool; holder of each position NFT</td></tr>
            <tr><td className="num text-xs">Solana RPC getAccountInfo, getSignaturesForAddress, getTransaction</td><td className="text-sm">Pool price; each Raydium/Orca position&rsquo;s transactions and program events (deposits, withdrawals, fees)</td></tr>
            <tr><td className="num text-xs">api.jup.ag /swap/v2/order, /execute</td><td className="text-sm">Swap quotes and sending your signed swap</td></tr>
          </tbody>
          </table>
        </div>
      </section>
    </article>
  );
}
