# Tail or Fade

**Proven wallets in tokenized US stocks on Solana: where they are positioned, and whether following them is worth it after costs.**

**Live app:** https://tailorfade.vercel.app · **Demo video:** [on X](https://x.com/WazaLP/status/2131732559013048524)

Entry for the CoinGecko × Superteam Earn "Long Tail" hackathon, Trading & Financial Markets track. New project: everything in this repo was built from scratch during the hackathon (first commit 11 Dec 2026).

The name: traders say *tailing* for copying someone's trade and *fading* for taking the other side. The app tells you which one a wallet deserves. (Geckos drop their tail when in danger, and the hackathon is Long Tail.)

Look: a light nod to the [CoinGecko brand kit](https://brand.coingecko.com) (Moon Night, Forest and Gecko Green, Inter and JetBrains Mono), with official CoinGecko and GeckoTerminal logos used unmodified for attribution. Not affiliated with or endorsed by CoinGecko.

Tokenized stocks (Backpack Securities, xStocks, Ondo) now trade on Solana DEXes, and "smart wallet" lists for them look impressive. Most of that is noise. CoinGecko's wallet PnL counts tokens that arrive by transfer at zero cost, so an address that receives stock tokens from an issuer or exchange and sells them looks like a genius. This app separates wallets that actually trade well from the rest, shows what they and the best LPs (Meteora, Raydium CLMM, Orca) are doing, and shows honestly what copying them would have earned.

## What it shows

| Page | What you get |
| --- | --- |
| **Flows** (`/`) | Net buying/selling by proven traders per stock, 24h and 7d, all wrappers combined; reported vs matched PnL; what following at 30 min delay would have earned |
| **Stock** (`/stock/NVDA`) | Tokenized-market header (CoinGecko RWA data), proven-trader trades, LP range ladders in USD for Meteora, Raydium CLMM and Orca pools, wrapper liquidity, and the guarded follow swap |
| **Traders** (`/wallets`) | Every seed wallet: proven, unproven, unprofitable, or flagged (with the reason in plain words) |
| **Trader** (`/wallet/{address}`) | Reported vs matched PnL per token, score breakdown, follow-cost at 5/30/60 min, holdings, tokens received by transfer, LP positions, live CoinGecko refresh |
| **LPs** (`/lps`, `/lp/{address}`) | LPs in the stock pools on Meteora, Raydium CLMM and Orca, scored across venues on their open and closed position history; per-position deposit/withdrawal/fee history with PnL and "vs holding" for Raydium and Orca |
| **History** (`/history`) | One row per daily snapshot: proven count and who joined or left, what leaders and followers made, the pooled verdict and per-wallet verdicts, biggest net buy and sell. Past days are re-scored with the current method, so the question "does the answer hold day after day?" has an answer |
| **Method** (`/method`) | Every threshold (read live from `config/filters.ts`), every endpoint, every limit |

Every number in the UI carries its source: hover or keyboard-focus it to see the endpoint and fetch time. Missing data shows "n/a" with the reason.

## Screenshots

| | |
| --- | --- |
| ![Flows: reported vs matched PnL, what following 30 min late would have earned, the pooled tail-or-fade verdict, and net flows per stock](docs/screenshots/1-flows.png) | ![Stock page for NVDA: tokenized market header, proven-wallet trades and the guarded follow-swap panel](docs/screenshots/2-stock.png) |
| **Flows:** cost of being late, the pooled verdict (no edge after costs), and where proven wallets moved | **Stock:** proven-wallet trades and the guarded follow swap |
| ![Trader page: proven wallet with its tail-or-fade verdict, CoinGecko reported PnL next to PnL matched to on-chain buys, and the score breakdown](docs/screenshots/3-wallet.png) | ![LP page: realized and open PnL, fees and positions across Raydium CLMM pools](docs/screenshots/4-lp.png) |
| **Trader:** verdict badge, reported vs matched PnL, and why the wallet is proven | **LP:** results across venues and where the LP is positioned now |

## Method

### 1. Find wallets
Seed wallets come from CoinGecko for every tokenized-stock wrapper with Solana volume: `top_traders` (sorted three ways: realized PnL, buy volume, unrealized PnL) and `top_holders`. Holders CoinGecko labels `LP` are pool vaults and are excluded.

### 2. Matched PnL, not leaderboard PnL
CoinGecko `realized_pnl_usd` treats transferred-in tokens as bought at $0. We use, per token,

```
matched PnL = min(tokens bought, tokens sold) × (avg sell price − avg buy price)
cost-basis coverage = tokens bought / tokens sold   (capped at 1)
```

Both numbers are shown side by side. Across the wallets scored in the 12 Dec 2026 snapshot, CoinGecko reports **$452.0M** realized on stock tokens; **$2.3M** of it matches on-chain buys.

### 3. Filters (all in [`config/filters.ts`](config/filters.ts))
| Flag | Rule |
| --- | --- |
| Low cost basis | under 50% of sold tokens covered by an on-chain buy |
| Market maker | buys and sells within 10% of each other over 500+ trades |
| Bot | more than 100 trades per active day |
| Flipper | median FIFO hold under 5 minutes |
| Wrapper arbitrage | over 50% of trades swap one wrapper of a stock into another |
| Vault | CoinGecko label `LP` |

### 4. Trader score (0–100)
Qualify: at least 10 FIFO-closed trades, at least 14 days active (90-day window), matched PnL above zero, no flags.

| Part | Points | Full credit |
| --- | --- | --- |
| Matched PnL (log scale; losses 0) | 40 | $100,000 |
| Win rate of closed trades | 30 | 100% |
| Closed trades | 15 | 50 |
| Days active | 10 | 60 |
| CoinGecko overall wallet PnL positive | 5 | yes |

No minimum PnL beyond "above zero": a proven wallet can be a small, careful trader.

### 5. LP score (0–100)
Owners of Meteora DLMM positions in each tracked pool come from Solana RPC (`getProgramAccounts`); each owner's open **and closed** positions come from Meteora `/positions/{pool}/pnl?status=all`. Proven: at least 3 closed positions over 14+ days, realized PnL above zero, open (marked) losses smaller than that. Score: realized PnL 40 (log, full at $100k), closed positions in profit 30, number closed 15 (full at 20), days active 15 (full at 60). Meteora PnL already includes fees (`withdrawals + fees + current value − deposits`), so an LP can earn large fees and still lose money to price moves. In the 12 Dec 2026 snapshot, 145 of 1,302 LP wallets (Meteora, Raydium and Orca) are proven; the MU LP with the most Meteora fees earned $747k in fees and is still down $836k on its closed positions.

LP ranges are quoted by Meteora in the pool's quote token (USDC or SOL). Stance (above / around / below price) is computed in those units; USD ranges are `range × CoinGecko price / pool active price`.

### 5b. Raydium CLMM and Orca LPs
Raydium CLMM holds about 2.6× Meteora's tokenized-stock liquidity, and neither Raydium nor Orca has a per-wallet position API (research: `docs/lp-venues-research.md`). So `npm run snapshot:clmm` reads the programs directly (decoders and maths in `lib/engine/clmm.ts`, tested on real mainnet accounts and transactions):

1. Pools: CoinGecko `/tokens/{mint}/pools`, Raydium CLMM / Orca, stock vs USDC/USDT/SOL, ≥ $10k, top 2 per stock and venue.
2. Open positions: RPC `getProgramAccounts` (Raydium `PersonalPositionState`, Orca `Position`) → tick range and liquidity. Range price = `1.0001^tick`; tokens held from liquidity and the pool's `sqrt_price`. The largest positions per pool by current value are read in detail; owner = holder of the position NFT.
3. History per position: `getSignaturesForAddress` + `getTransaction`, decoded from the programs' Anchor events: `CreatePersonalPositionEvent` / `IncreaseLiquidityEvent` / `DecreaseLiquidityEvent` (Raydium; fees ride on the decrease) and `PositionOpened` / `LiquidityIncreased` / `LiquidityDecreased` (Orca; fee claims emit no event, so the fee is what left the pool vaults beyond the principal, credited to the one known position of that owner whose account the transaction touched (ambiguous claims are left out and counted in the snapshot notes), and marked unusable if a swap hit the same pool in that transaction).
4. Closed positions: their accounts are gone, so we search each owner's CoinGecko `/wallets/{address}/transfers` (120 days, 30-day windows) for transfers with the pool as counterparty, then decode those transactions.
5. USD: each flow at the CoinGecko `/tokens/{mint}/ohlcv/hour` close of that hour; open positions at CoinGecko `token_price`.
6. A position counts only if its history is complete: opening deposit found and liquidity added − removed = on-chain liquidity (0 if closed). Otherwise PnL is n/a with the reason. PnL = withdrawals + fees + value − deposits (Meteora's definition), and "vs holding" = (value + withdrawn + fees) − deposited tokens, all at today's price.
7. LPs are scored once across Meteora, Raydium and Orca (`lib/engine/lpMerge.ts`).

`npm run validate:lp` checks the transfer search and the hourly valuation against Meteora's own per-position accounting (results on `/method`). Not counted: Raydium reward emissions and Orca reward claims; smaller venues (Byreal, Raydium AMM/CPMM, PumpSwap); prop AMMs such as ZeroFi have no outside LPs.

### 6. Flows
Buys minus sells by proven traders only, last 24h and 7d, wrappers combined. Swaps between wrappers of the same stock are excluded. One routed swap can fill across several pools; fills of the same transaction are merged at the volume-weighted price before follow-cost.

### 7. Follow-cost
For each stock trade a proven trader made in the last 30 days, the follower enters 5, 30 or 60 minutes later at the CoinGecko token minute close and pays estimated slippage on entry and exit: `2 × size / liquidity`, where liquidity is `2 × CoinGecko total_reserve_in_usd` across the token's pools (Jupiter routes across them). Both are marked to the current price. A buy scores the return on $1 bought; a sell scores the dollars kept versus holding, per $1 sold (`1 − now / sell price`), so buying and selling the same move cancel out before costs. Trades in pools with under $10,000 of liquidity (`FOLLOW.minReserveUsd`), or with no liquidity figure, are left out of follow-cost and verdicts and shown as n/a with the reason: below that, a $1,000 follow costs over 20% in estimated slippage, and on 21 Dec 2026 a TTWOx pool with $0.12 of liquidity turned one trade into −3.3M% and the whole average into −1,841%. It's an estimate from minute candles, not a fill-by-fill backtest, and fees are ignored.

### 7b. Tail, fade, or not enough evidence
Each proven wallet gets a verdict from its followed trades (last 30 days) at 30 min delay, after slippage (thresholds in `EVIDENCE`, `config/filters.ts`; trades with no liquidity figure to cost them are left out):

- **Tail**: at least 10 followed trades, mean follower return > 0, and a result that good comes up by chance at most 2.5% of the time.
- **Fade**: the same for doing the opposite. On spot that means selling a position you already hold when they buy (no shorting).
- **No edge after costs**: enough trades (10+) in enough stocks (6+) to test, and neither side beat costs beyond chance. A finding, not missing data.
- **Not enough evidence**: too few trades or stocks to test, with what is missing.

"By chance" is a sign-flip test on per-stock totals: trades in one stock are marked to the same current price and move together, so the test counts stocks, not trades. Under no edge each stock's total is as likely negative as positive; p = share of the 2^k sign patterns at least as good (exact up to 16 stocks, seeded Monte Carlo above). Both sides are tested at 2.5%, so a no-edge wallet gets a Tail or Fade at most ~5% of the time (checked by a simulation test on 500 no-edge wallets); fewer than 6 stocks can never pass.

**All proven wallets together**: the same test on every proven wallet's followed trades pooled, the app's headline answer to "is following them worth it?". The follow window is 30 days (7 left most wallets with too few trades to judge); the trader list shows what each wallet still lacks (e.g. "4 of 10 trades · 2 of 6 stocks").

**Luck test** on each wallet's own 90-day FIFO-closed trades (descriptive, not a verdict): share of 2,000 bootstrap redraws with total profit ≤ 0, and the share of profit from the single best trade. **Out of sample**: profit on trades closed before the last 30 days vs in the last 30 days (≥ 5 trades in each); the home page counts how many wallets profitable in the earlier period stayed profitable. The thresholds used are stored with the results in the snapshot, and closed trades are stored too, so `npm run evidence` recomputes all of this without API calls.

### 8. Swap guard
A follow swap goes through Jupiter (`/swap/v2/order`, then `/execute`) and is signed in the user's own wallet (Wallet Standard: Phantom, Solflare, Backpack). The server **withholds the transaction** unless:

- Jupiter's implied price is within **1.5%** of CoinGecko's live onchain price (`/onchain/networks/solana/tokens/{address}`),
- price impact is at most **1%** (also sent to Jupiter as max slippage), and
- the CoinGecko price is under **5 minutes** old.

Wallet data older than 24h shows a warning. Only stock tokens in the snapshot can be quoted. Without a wallet, the panel runs in demo mode: live quote and every check, no signing.

## How CoinGecko API is used

CoinGecko is the backbone of the app: the stock universe, every seed wallet, every trade and PnL figure, LP valuations, follower entry prices and the swap guard's reference price all come from it. Calls go through the official TypeScript SDK (`@coingecko/coingecko-typescript`, one shared client in `lib/coingecko.ts`), server-side only. The main snapshot makes ~2,700 calls (throttled to 4/s, under the plan's 500/min) and the Raydium/Orca LP pass ~8,000 more; visitors trigger live calls only on wallet refresh and swap quotes (capped at 120/min). Every stored number keeps its `source_endpoint` and `fetched_at`, shown on hover in the UI.

| Endpoint | Used for |
| --- | --- |
| `/rwas/list`, `/rwas/issuers/{id}`, `/rwas/{id}` | Universe, issuers, tokenized market price/cap/volume/sparkline |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Wrapper price, 24h volume, liquidity |
| `/onchain/networks/solana/tokens/{mint}/top_traders` | Seed wallets (3 sorts) |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Seed wallets, LP labels |
| `/onchain/wallets/{address}/pnl` | Per-token buys/sells, reported PnL (also live refresh) |
| `/onchain/networks/solana/wallets/{address}/trades` | Trades for FIFO metrics, flows, follow-cost |
| `/onchain/wallets/{address}/balances` | Holdings (also live refresh) |
| `/onchain/networks/solana/wallets/{address}/transfers` | Tokens received without a buy; LP deposits/withdrawals with a pool (closed Raydium/Orca positions) |
| `/onchain/networks/solana/tokens/{mint}/pools` | Meteora, Raydium CLMM and Orca pools to inspect; LP liquidity by venue |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/hour` | USD value of each LP flow at its time |
| `/onchain/simple/networks/solana/token_price/{addresses}` | Current value of open LP positions |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/minute` | Follower entry prices |
| `/onchain/networks/solana/tokens/{address}` | Live reference price for the swap guard |

Also: [Meteora DLMM API](https://dlmm.datapi.meteora.ag/swagger-ui/) (`/pools/{address}`, `/positions/{pool}/pnl`), Solana RPC (`getProgramAccounts`, `getAccountInfo`, `getMultipleAccounts`, `getSignaturesForAddress`, `getTransaction`), and [Jupiter Swap API](https://developers.jup.ag) (`/swap/v2/order`, `/swap/v2/execute`).

Data provided by [CoinGecko](https://www.coingecko.com). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com).

## How Solana is used

Everything the app measures happens on Solana mainnet, and a user can act on it from their own Solana wallet.

- **Tokenized stocks as SPL tokens.** The universe is the Solana mints of Backpack Securities, xStocks and Ondo wrappers (CoinGecko `/rwas/issuers/{id}`), and every trade, holder, pool and wallet comes from CoinGecko's onchain data for the `solana` network.
- **Reading programs directly over RPC.** No per-wallet LP API exists for these pools, so the snapshot scripts read the DEX programs themselves:
  - Meteora DLMM: `getProgramAccounts` with an `lb_pair` filter finds every position in a tracked pool and its owner.
  - Raydium CLMM and Orca Whirlpools: `getProgramAccounts` reads position accounts (tick range, liquidity); `getAccountInfo` / `getMultipleAccounts` read pool state and the holder of each position NFT.
  - Position history: `getSignaturesForAddress` + `getTransaction`, with the programs' Anchor events decoded in `lib/engine/clmm.ts` (tested on real mainnet accounts and transactions).
- **Signing in the user's wallet.** The follow panel connects Phantom, Solflare or Backpack through Wallet Standard. The server builds a Jupiter swap, checks it against CoinGecko's live price (swap guard above), and only then returns the unsigned transaction; the user signs it in their wallet and `/api/execute` relays the signed transaction. The private key never leaves the wallet. Without a wallet the panel runs in demo mode (live quote and every check, no signing).

## Setup

```bash
npm i
cp .env.example .env.local   # add COINGECKO_PRO_API_KEY (Analyst plan or higher)
npm run dev                  # http://localhost:3000, uses the committed snapshot
npm test                     # engine unit tests
```

Without a key, every page still renders from the committed snapshot; only the live wallet refresh and the swap quote need `COINGECKO_PRO_API_KEY`.

Rebuild the data (optional):

```bash
npm run snapshot      # ~35 min, ~2,700 CoinGecko calls, throttled to 4/s
npm run snapshot:lp   # Meteora LP leaderboard from Meteora + RPC, no CoinGecko calls
npm run snapshot:clmm # Raydium CLMM + Orca positions and histories (RPC + CoinGecko), then rescoring across venues
npm run validate:lp   # cross-check of the LP history method against Meteora
npm run evidence      # verdicts, luck test and out-of-sample check from the stored snapshot, no API calls
npm run history       # add today's row to data/snapshot/history.json (the daily refresh runs this)
```

Keys are read server-side only (route handlers and scripts) and never reach the browser. `JUPITER_API_KEY` is optional; keyless Jupiter works at a low rate. `HELIUS_API_KEY` (or a full `SNAPSHOT_RPC_URL`) is optional and used by the snapshot scripts only: the free Helius plan runs `snapshot:clmm` about 2× faster than the public RPC. RPC errors are redacted before they are logged or stored.

## Architecture

- `lib/engine/*`: pure, unit-tested calculations (PnL, FIFO, filters, scores, flows, LP stance and score, CLMM decoding and position PnL, follow-cost, swap guard). No I/O.
- `scripts/build-snapshot.ts`: builds `data/snapshot/latest.json`; every stored number is `{value, source_endpoint, fetched_at}`.
- `app/api/wallet/[address]`: live CoinGecko refresh (cached 2 min). `app/api/quote`, `app/api/execute`: guarded Jupiter swap.
- `config/filters.ts`: every threshold.
- Public API routes are rate-limited per IP (wallet 10/min, quote 30/min, execute 10/min) and visitor-triggered CoinGecko calls are capped at 120/min per server instance, well under the plan's 500/min. Live calls time out after 8 s with one retry; each route has a 30 s `maxDuration`.

### Deploy (Vercel)

Import the GitHub repo in Vercel (framework preset Next.js, no build settings to change), then add `COINGECKO_PRO_API_KEY` and `COINGECKO_ENVIRONMENT=pro` (and optionally `JUPITER_API_KEY`) under Project → Settings → Environment Variables. The committed snapshot ships with every server function (`outputFileTracingIncludes` in `next.config.ts`).

## Limits

- Wallets come from CoinGecko's top traders/holders lists, so smaller skilled wallets can be missed; 1,200 of 2,355 seed wallets were scored to stay within the call budget.
- Trade history is paged up to a cap per wallet; wallets that hit it are marked.
- LPs are found through open position accounts, so LPs who have fully exited a pool are not found.
- Follow-cost uses minute closes and ignores fees.
- Verdicts rest on 30 days of followed trades; wallets that trade rarely get "not enough evidence", by design.
- Wallets are shown by address and CoinGecko's own labels only. No attempt is made to identify the people behind them.
- Not financial advice.

## Future work

- Perps (Phoenix, Jupiter Perps) on tokenized stocks
- Raydium reward emissions and Orca reward claims in LP PnL; smaller venues (Byreal, Raydium AMM/CPMM, PumpSwap)
- Alerts when proven wallets move
