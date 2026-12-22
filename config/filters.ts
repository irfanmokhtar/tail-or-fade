/**
 * All thresholds for the bot / market-maker filter, skill score and follow-cost model.
 * Documented in README "Method". Change here only.
 */
export const FILTERS = {
  /** Cost-basis coverage = DEX-bought tokens / DEX-sold tokens. Below this, most sold tokens
   * arrived by transfer (mint, CEX withdrawal, bridge) so PnL can't be verified from DEX trades. */
  minCostBasisCoverage: 0.5,

  /** Two-sided market making: buy and sell USD within this fraction of each other... */
  mmBalanceTolerance: 0.1,
  /** ...AND at least this many trades on the token. */
  mmMinTrades: 500,

  /** Extreme activity: trades per active day above this = bot. */
  maxTradesPerDay: 100,

  /** Very short median holding time (FIFO-matched lots), in seconds. */
  minMedianHoldSeconds: 5 * 60,

  /** Share of trades that swap one wrapper of a stock into another wrapper of the same stock. */
  maxWrapperArbShare: 0.5,

  /** CoinGecko holder labels that mark non-trader addresses (pool vaults). */
  excludedLabels: ['LP'],
} as const;

export const SCORE = {
  /** Minimum FIFO-closed lots on tokenized stocks before a wallet can be "qualified". */
  minClosedTrades: 10,
  /** Minimum days between first and last observed stock trade. */
  minActiveSpanDays: 14,
  /** Lookback for wallet trades used for span, holding time and consistency. */
  tradeLookbackDays: 90,
  /** Weights (sum 100). */
  weights: { matchedPnl: 40, consistency: 30, sample: 15, span: 10, overall: 5 },
  /** Matched PnL that earns the full PnL component (log scale below it). */
  fullPnlUsd: 100_000,
  /** Closed lots that earn the full sample component. */
  fullSampleTrades: 50,
  /** Active span that earns the full span component. */
  fullSpanDays: 60,
} as const;

export const FOLLOW = {
  /** Follower delays after the leader's trade, minutes. */
  delaysMin: [5, 30, 60] as const,
  /** Leader trades considered for follow-cost and the verdict (30 days: 7 left most wallets too few trades to judge). */
  lookbackDays: 30,
  /** Recent trades kept per wallet for flows (24h / 7d) and the stock page. */
  recentDays: 7,
  /** Default follower sizes, USD. */
  sizesUsd: [100, 1_000, 10_000] as const,
  /**
   * Trades in pools with less liquidity (CoinGecko total reserve, USD) are left out of follow-cost
   * and verdicts: at $10k, a $1,000 follow already costs ~20% in estimated slippage, and a
   * near-empty pool ($0.12 for TTWOx on 2026-12-21) gives millions of percent, swamping every mean.
   * Same floor as the LP pool filter.
   */
  minReserveUsd: 10_000,
} as const;

export const EVIDENCE = {
  /** Bootstrap re-draws for the luck test (resample trades with replacement). */
  bootstrapDraws: 2000,
  /** Fixed seed so the same data always gives the same answer. */
  seed: 20261212,
  /** Verdict: Tail/Fade only if the sign-flip p-value on per-stock results is at most this, per side (2.5% each side, 5% overall). */
  maxPValue: 0.025,
  /** Sign-flip test: exact up to this many stocks, Monte Carlo with this many flips above. */
  exactSignFlipMaxStocks: 16,
  signFlipDraws: 20000,
  /** Followed trades needed before a verdict. */
  minFollowTrades: 10,
  /** Follower delay the verdict is judged on, minutes (one of FOLLOW.delaysMin). */
  verdictDelayMin: 30,
  /** Out-of-sample: the last this-many days of the 90-day window are the later period. */
  oosLastDays: 30,
  /** Closed trades needed in each period for the out-of-sample check. */
  minLotsPerHalf: 5,
} as const;

export const GUARD = {
  /** Block if Jupiter quote price deviates from CoinGecko onchain price by more than this. */
  maxPriceDeviationPct: 1.5,
  /** Block if estimated slippage exceeds this. */
  maxSlippagePct: 1.0,
  /** Block if the CoinGecko price is older than this. */
  maxPriceAgeSec: 300,
  /** Block if the snapshot is older than this. */
  maxSnapshotAgeSec: 24 * 3600,
} as const;

export const LP_SCORE = {
  /** Closed Meteora positions needed before an LP can be "proven" (realized results, not marks). */
  minClosedPositions: 3,
  /** Days between first position opened and last activity. */
  minSpanDays: 14,
  /** Weights (sum 100). */
  weights: { realizedPnl: 40, winRate: 30, sample: 15, span: 15 },
  /** Realized PnL that earns the full PnL component (log scale below it). */
  fullPnlUsd: 100_000,
  /** Closed positions that earn the full sample component. */
  fullClosedPositions: 20,
  /** Span that earns the full span component. */
  fullSpanDays: 60,
} as const;
