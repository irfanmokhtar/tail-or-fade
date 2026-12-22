# Progress

Working deadline: **15 Dec 2026** (listing gives no cut-off). Analyst form closes **12 Dec 2026 23:59 UTC**.

## Done
- 2026-12-11 — Listing read: requirements confirmed, no submission deadline stated; winners by 22 Dec.
- 2026-12-11 — Phase 0: prereqs OK; CoinGecko skill already installed; `coingecko` + `coingecko-docs` MCP added at project scope (pending `/mcp` approval); repo scaffolded.

- 2026-12-11 — Phase 1 (partial, keyless): `scripts/spike.ts` written. Universe, wrapper mapping (`/rwas/{id}?tokens=true`) and Meteora DLMM pool/search confirmed working. 23 calls, 0 failures.

- 2026-12-11 — Phase 1 full run (Analyst key): 106 calls, 1 expected failure. Report in `docs/spike-report.md`. Recommendation: **GO** with reframe (matched PnL vs CoinGecko realized PnL) and scope cuts.

- 2026-12-11 — User approved GO + cuts + 5 CoinGecko additions (transfers as evidence, CoinGecko reference price, all trader sorts + holders, `/rwas/{id}` tokenized market header, endpoint attribution everywhere).
- 2026-12-11 — Phase 2: Next.js 16 + Tailwind 4 + Vitest scaffolded. Engine (`lib/engine/*`) built test-first: 69 tests green. `scripts/build-snapshot.ts` and `/api/wallet/[address]` written; typecheck clean.

- 2026-12-11 — Snapshot built (35 min, 2,711 CoinGecko + 441 Meteora + 20 RPC calls, 0 errors, 7.7 MB). 21 underlyings / 58 wrappers; 1,200 of 2,490 seed wallets scored: 45 qualified, 210 unproven, 225 unprofitable, 916 flagged. Reported realized (CoinGecko) $454M vs matched $6.4M across scored wallets. Follow @30 min: median hit-rate 50%, followers −1.74% vs leaders −1.53% avg.
- Fixed during review: LP stance compared SOL-quoted ranges to USD price (now same-unit + USD conversion); slippage sized on one pool (now total reserve); duplicate/wrapper-pair LP pools.

- 2026-12-11 — Follow-cost fix: one tx filling across several pools was counted as several trades. `mergeFills` (VWAP) now in builder; current snapshot corrected with `scripts/recompute-follow.ts` (no API calls): 320 fills -> 291 trades. @30 min, trade-weighted: leaders -0.35%, followers -0.49%.
- 2026-12-11 — Phase 3 UI: Flows home, Stock (tokenized market header, proven-wallet trades, Meteora LP range ladder, wrappers), Wallet (reported vs matched, flags/score breakdown, follow-cost by delay, holdings, transfers-in, LP, live CoinGecko refresh), Wallets list, Method. Every number has a hover/focus source.
- 2026-12-11 — Follow action: `/api/quote` (CoinGecko onchain price + Jupiter `/swap/v2/order` + `evaluateGuard`; transaction withheld server-side unless all blocking checks pass), `/api/execute` relays the user-signed tx. Wallet Standard (Phantom/Solflare/Backpack), no wallet = demo mode (live quote + guard). Verified in browser: NVDAx $100 quote 0.01% off CoinGecko, impact 0.20%, all checks pass. No real swap executed (needs the user's wallet).
- 2026-12-11 — `next build` clean; client bundle 648 KB, no keys or snapshot data. 95 tests.

- 2026-12-12 — LP leaderboard (user request): `scoreLp` (tested; thresholds `LP_SCORE`), `npm run snapshot:lp` (RPC owners + Meteora `status=all` history, 620 Meteora + 20 RPC calls, 0 errors, 126 s). 376 LP wallets: 14 proven, 121 unprofitable, 241 unproven. Pages `/lps`, `/lp/[address]`; proven LPs outlined on stock LP ladders. Meteora PnL includes fees (checked against a real position).
- 2026-12-12 — Phase 4: README (method, thresholds, sources, limits), `docs/demo-script.md`, git-history secret scan clean (9 commits: no key-shaped strings, no .env files).

- 2026-12-12 — Deploy prep: per-IP rate limits (tested `lib/rateLimit.ts`) on `/api/wallet`, `/api/quote`, `/api/execute`; instance-wide cap of 120 CoinGecko-backed requests/min; live calls 8 s timeout + 1 retry, Jupiter fetch aborts at 10/15 s, `maxDuration = 30`. Snapshot confirmed in every route's file trace. Production build checked locally (429 after 10 execute calls; quote 1.4 s, wallet 1.1 s).

- 2026-12-12 — Daily data refresh: `.github/workflows/snapshot.yml` runs at 00:00 UTC (and on demand): tests → `snapshot` → `snapshot:lp` → `snapshot:clmm` if present → sanity gate (fresh, ≥10 stocks, ≥500 wallets, ≥1 proven, errors ≤ max(50, 5% of calls)) → commits `latest.json` only → Vercel redeploys. Needs repo secret `COINGECKO_PRO_API_KEY`; optional `SNAPSHOT_RPC_URL`. ~2.7k CoinGecko calls/run (~81k/month).

- 2026-12-12 — Multi-venue LPs (user request: "as detailed as possible"). Research `docs/lp-venues-research.md`: Raydium CLMM holds ~2.6× Meteora's stock LP liquidity, Orca ~0.6×; neither has a per-wallet position API. Built `lib/engine/clmm.ts` (account + Anchor event decoders, tick/liquidity maths, position PnL and vs-hold; 20 tests on real mainnet accounts/txs), `lib/engine/lpMerge.ts` (one LP score across venues), `lib/engine/lpCheck.ts`; scripts `snapshot:clmm` (RPC positions → NFT owner → per-position event history; closed positions via CoinGecko transfers with the pool as counterparty; USD at CoinGecko hourly price) and `validate:lp` (transfer method vs Meteora's own accounting). UI: stock LP ladders per venue, coverage line on home, venues on `/lps`, per-position history on `/lp/[address]`, method + README. Not counted: Raydium reward emissions, Orca reward claims.

- 2026-12-12 — Full multi-venue LP run (Helius RPC): 64 Raydium/Orca pools, 7,824 positions (6,793 closed found via CoinGecko transfers, 5,618 complete histories, 5,466 with PnL), 0 errors; ~8k CoinGecko + ~8.6k RPC calls with warm tx cache (cold: ~53k RPC). LP wallets 964 (127 proven: 18 Meteora-only, 107 Raydium/Orca, 2 mixed). Cross-check vs Meteora: open found 184/233, close 213/233, token amounts median 0% (80% within 1%), USD median 0.9%. Fixes found on the way: USDC token OHLCV follows a thin USDC/XLM pool → quote tokens priced from the top SOL/USDC pool; Orca fee claims without an event attributed via tx account keys (unattributed 3,202 → 238); Helius plain-text 429 retried; run refuses to write >3% errors; RPC URL/key redacted from all logged errors. Position detail moved to `data/snapshot/lp-detail.json` (24 MB, read only by /lp/[address]); latest.json 10 MB. Daily workflow: tx cache via actions/cache, timeout 180 min, commits both files. CoinGecko budget: ~10.7k calls/day with snapshot:clmm (~320k/month of 500k).

- 2026-12-12 — Evidence (spec/plan `docs/superpowers/*/2026-12-12-evidence-verdict*`): per-wallet verdict Tail / Fade / No edge after costs / Not enough evidence, plus one verdict over all proven wallets pooled; exact sign-flip test on per-stock totals, 2.5% per side (a simulation test holds the no-edge Tail/Fade rate ≤ 5%; the first per-trade bootstrap gave ~23–29%, caught in review). Luck test (bootstrap) and earlier vs last-30-days check on each wallet's 90-day closed lots, now stored in the snapshot; `npm run evidence` recomputes without API calls. Follow window 7 → 30 days (flows stay 7 days). Rebuild 12 Dec 09:24 UTC: 41 proven; group: following −0.95% per trade after costs over 2,077 trades in 28 stocks, no edge (p 0.37); 0 Tail, 0 Fade, 10 no edge, 26 not enough evidence; 2 of 4 wallets profitable earlier stayed profitable. ~17.5k CoinGecko calls (LP step ran cold after the cache-window change).

- 2026-12-15 — Fix: a followed sell was scored `entry/now − 1` (units regained) while a buy was `now/entry − 1`, so follow + fade = `x + 1/x − 2 ≥ 0` and both sides looked better than chance. The 13 Dec refresh showed a false group "Fade" (p 0.019) and one false "Tail". Sells now score the USD kept vs holding, `1 − now/entry`; buy and sell of the same move cancel before costs (tests pin this). `npm run evidence` now also rebuilds per-delay follow stats from stored entries. 14 Dec snapshot: group no edge after costs (fade +1.48%, chance 10%), 0 Tail, 0 Fade, 12 no edge, 26 not enough evidence.

- 2026-12-15 — History page (`/history`): one row per daily snapshot from `data/snapshot/history.json` (~3 KB/day, `lib/history.ts`). Backfilled from every committed `latest.json` in git, re-scored with the current method (`scripts/backfill-history.ts`); the daily refresh appends a row (`npm run history`). The group verdict is now pooled even for snapshots without stored lots, so 11 Dec has one. Result: no edge after costs on all 4 days (11–14 Dec); proven list 45 → 41 → 48 → 43.

- 2026-12-22 — Fix: follow-cost outlier. The 21 Dec snapshot had a followed TTWOx sell in a pool with $0.12 of liquidity; estimated slippage ≈ 1.7M%, so the 30-min follower mean showed −1841.25%. Trades in pools under `FOLLOW.minReserveUsd` ($10,000) or with no liquidity figure are now left out of follow-cost (`followSlippage`, `followStatsFromEntries`) and verdicts (`followReturns`), counted in `stats_by_delay[].skipped` and shown as n/a with the reason (home, wallet page, method). Before, the stats path also costed unknown-liquidity trades at 0% slippage. Re-scored all History rows from git: no edge after costs on all 11 days; 21 Dec followers +4.38% over 1,792 trades (4 left out), chance 17%.

## Next
- Vercel deploy (ask first): user adds `COINGECKO_PRO_API_KEY` (+ optional `JUPITER_API_KEY`) in Vercel env.
- Record demo video; add live link + screenshots to README; submit.

## Decisions
- No minimum matched PnL (user, 2026-12-11): low-PnL qualified wallets stay; they may simply not be making much.

## Open questions
- Only 1,200 of 2,490 seed wallets scored (call/time budget). Documented as a limitation.

## Early findings to carry into Phase 2
- Universe via `/rwas/issuers/{id}` (backpack-securities-ecosystem, xstocks-ecosystem, ondo-tokenized-assets) gives Solana mints directly; no per-coin `/coins/{id}` needed.
- `/rwas/list` has `asset_type` (stock 1585 / etf 316 / commodity 12) → filter the universe to stocks + ETFs, drop commodities.
- `/coins/markets` `total_volume` is all-venue, not Solana-only. Rank the universe by Solana onchain volume instead (check `/onchain/networks/solana/tokens/multi`).
- `liquidity_events` docs: Solana support only for PumpSwap and Meteora DAMM v2, not DLMM. Expect 400 on DLMM pools.
- Meteora has cross-wrapper pools (e.g. MU-MUon) → arbitrage signal for the bot filter.

## Cut / changed scope (approved 2026-12-11)
- Skill score on our matched PnL, not CoinGecko realized PnL (which counts transferred-in tokens at zero cost). Show both.
- CoinGecko `liquidity_events` dropped for LP (no DLMM support) → Solana RPC getProgramAccounts + Meteora position PnL.
- Universe ranked by Solana onchain volume; commodities dropped.
- No CoinGecko MM labels exist → behavioural filter only.
- Follow-cost limited to qualified trades in last 7 days.

## Reskin + rename (2026-12-12)
- Renamed to **Tail or Fade** (tailing = copying a trade, fading = taking the other side; ties to Long Tail).
- Light nod to the CoinGecko brand kit: Moon Night / Forest Green / Gecko Green (decoration only), Inter + JetBrains Mono, sentence case. Buy/sell colours stay our own; contrast checked by `lib/contrast.test.ts`, including status-badge tints.
- Official CoinGecko and GeckoTerminal logos (unmodified, `public/brand/`) next to the data they cover and in the footer.
- Flows page: headline numbers row (each with its source tooltip). Wide tables keep the first column in view on phones. Source tooltips stay on screen (`components/TipAlign.tsx`).
- Design: `docs/superpowers/specs/2026-12-12-coingecko-light-reskin-design.md`.
