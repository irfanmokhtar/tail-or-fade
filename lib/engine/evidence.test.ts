import { describe, expect, it } from 'vitest';
import { bootstrapShareNonPositive, followReturns, lotPnlUsd, oosSummary, minStocksForVerdict, seededRandom, signFlipPValue, splitOos, topShare, verdict, type LotTuple } from './evidence';

const lot = (pnl: number, sell_ts = 100): LotTuple => [1, 0, sell_ts, 10, 10 + pnl];

describe('evidence', () => {
  it('lotPnlUsd is qty × (sell − buy)', () => expect(lotPnlUsd([2, 0, 1, 10, 12.5])).toBe(5));

  it('bootstrap is deterministic for a seed', () => {
    const v = [5, -4, 3, -2, 1, 8, -6];
    expect(bootstrapShareNonPositive(v, 2000, 1)).toBe(bootstrapShareNonPositive(v, 2000, 1));
  });

  it('bootstrap: all positive → 0, all negative → 1, empty → null', () => {
    expect(bootstrapShareNonPositive([1, 2, 3], 500, 1)).toBe(0);
    expect(bootstrapShareNonPositive([-1, -2], 500, 1)).toBe(1);
    expect(bootstrapShareNonPositive([], 500, 1)).toBeNull();
  });

  it('bootstrap: one big winner among losers is fragile', () => {
    const v = [100, ...Array(9).fill(-10)]; // sum +10
    expect(bootstrapShareNonPositive(v, 2000, 7)!).toBeGreaterThan(0.3);
  });

  it('topShare: best value over total, null when total ≤ 0', () => {
    expect(topShare([5, 5])).toBe(0.5);
    expect(topShare([5, -10])).toBeNull();
    expect(topShare([])).toBeNull();
  });

  it('splitOos splits on sell_ts and enforces minLots', () => {
    const lots = [...Array(5).fill(lot(1, 50)), ...Array(5).fill(lot(-2, 150))];
    expect(splitOos(lots, 100, 5)).toEqual({ first: { pnl: 5, lots: 5 }, last: { pnl: -10, lots: 5 } });
    expect(splitOos(lots.slice(0, 7), 100, 5)).toEqual({ na: 'Only 2 closed trades in the later period (minimum 5).' });
    expect(splitOos(lots.slice(3), 100, 5)).toEqual({ na: 'Only 2 closed trades in the earlier period (minimum 5).' });
  });

  it('followReturns skips null entries and mirrors fade', () => {
    const t = { mint: 'A', side: 'buy' as const, leader_price: 100, now_price: 110, reserve_usd: 1e12 };
    const r = followReturns([{ ...t, entries: { '30': 100 } }, { ...t, entries: { '30': null } }], 30, 1000);
    expect(r).toHaveLength(1);
    expect(r[0].mint).toBe('A');
    expect(r[0].follow).toBeCloseTo(10);
    expect(r[0].fade).toBeCloseTo(-10); // selling $1 instead of holding through +10% gives up $0.10
  });

  it('followReturns leaves out a near-empty pool (would swamp every mean)', () => {
    const t = { mint: 'A', side: 'sell' as const, leader_price: 100, now_price: 110, entries: { '30': 100 } };
    expect(followReturns([{ ...t, reserve_usd: 0.117 }, { ...t, reserve_usd: 1e6 }], 30, 1000)).toHaveLength(1);
  });

  it('followReturns skips trades with no liquidity figure (costs unknown)', () => {
    const t = { mint: 'A', side: 'buy' as const, leader_price: 100, now_price: 110, entries: { '30': 100 } };
    expect(followReturns([{ ...t, reserve_usd: null }], 30, 1000)).toHaveLength(0);
  });

  it('followReturns charges slippage on both follow and fade', () => {
    const t = { mint: 'A', side: 'buy' as const, leader_price: 100, now_price: 100, reserve_usd: 100_000, entries: { '30': 100 } };
    const [r] = followReturns([t], 30, 1000); // 2% slippage each way
    expect(r.follow).toBeLessThan(0);
    expect(r.fade).toBeLessThan(0);
  });

  it('signFlipPValue: exact for small k, null when empty', () => {
    expect(signFlipPValue([1, 1, 1, 1, 1, 1], 1, 1000)).toBeCloseTo(1 / 64);
    expect(signFlipPValue([1, -1], 1, 1000)).toBeCloseTo(3 / 4);
    expect(signFlipPValue([], 1, 1000)).toBeNull();
  });

  it('signFlipPValue: Monte Carlo above 16 stocks is seeded and close to exact', () => {
    const v = Array.from({ length: 20 }, (_, i) => (i % 3 === 0 ? -1 : 1));
    const p = signFlipPValue(v, 3, 20000)!;
    expect(p).toBe(signFlipPValue(v, 3, 20000));
    expect(p).toBeGreaterThan(0.01);
    expect(p).toBeLessThan(0.2);
  });

  const rows = (k: number, perStock: number, follow: number, fade: number) =>
    Array.from({ length: k * perStock }, (_, i) => ({ mint: `m${i % k}`, follow, fade }));

  it('verdict: tail across enough stocks', () => {
    const v = verdict(rows(8, 2, 1, -1.2));
    expect(v).toMatchObject({ label: 'tail', n: 16, stocks: 8, follower_mean_pct: 1 });
    expect(v.p_value).toBeCloseTo(1 / 256);
  });

  it('verdict: fade across enough stocks', () => {
    expect(verdict(rows(8, 2, -2, 1.5))).toMatchObject({ label: 'fade', fade_mean_pct: 1.5 });
  });

  it('verdict: too few trades', () => {
    const v = verdict(rows(5, 1, 3, -3));
    expect(v).toMatchObject({ label: 'insufficient', n: 5, p_value: null });
    expect(v.reason).toBe('Only 5 followed trades in 5 stocks; a verdict needs 10+ trades in 6+ stocks.');
  });

  it('verdict: enough data but could be luck → no edge, bar shown as 2.5%', () => {
    const v = verdict(Array.from({ length: 16 }, (_, i) => ({ mint: `m${i % 8}`, follow: i % 3 === 0 ? -1.5 : 1.2, fade: i % 3 === 0 ? 1.3 : -1.5 })));
    expect(v.label).toBe('no_edge');
    expect(v.reason).toMatch(/could be luck/);
    expect(v.reason).toMatch(/\(bar: 2\.5%\)/);
  });

  it('verdict: all positive but in too few stocks to rule out luck', () => {
    const v = verdict(rows(3, 5, 2, -2));
    expect(v.label).toBe('insufficient');
    expect(v.reason).toMatch(/could be luck/);
    expect(v.reason).toMatch(/3 stocks/);
    expect(v.reason).toMatch(/6\+ stocks are needed/);
  });

  it('minStocksForVerdict: fewest stocks whose best case can pass the bar', () => {
    expect(minStocksForVerdict(0.025)).toBe(6);
    expect(minStocksForVerdict(0.05)).toBe(5);
  });

  it('verdict: neither side gains after costs, with enough data → no edge', () => {
    const v = verdict(rows(10, 1, -1, -1));
    expect(v).toMatchObject({ label: 'no_edge', p_value: null });
    expect(v.reason).toBe('Neither following nor fading gained after costs.');
  });

  it('verdict: a wallet with no edge rarely gets a verdict (≤ 5% of 500)', () => {
    const rnd = seededRandom(99);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    let verdicts = 0;
    for (let w = 0; w < 500; w++) {
      const k = 1 + Math.floor(rnd() * 8);
      const now = Array.from({ length: k }, () => 100 * Math.exp(0.03 * gauss())); // same-stock trades share one mark
      const n = 10 + Math.floor(rnd() * 20);
      const trades = Array.from({ length: n }, () => {
        const m = Math.floor(rnd() * k);
        const leader = 100 * Math.exp(0.01 * gauss());
        return { mint: `m${m}`, side: (rnd() < 0.5 ? 'buy' : 'sell') as 'buy' | 'sell', leader_price: leader, entries: { '30': leader * Math.exp(0.002 * gauss()) }, now_price: now[m], reserve_usd: 1e12 };
      });
      const label = verdict(followReturns(trades, 30, 1000)).label;
      if (label === 'tail' || label === 'fade') verdicts++;
    }
    expect(verdicts / 500).toBeLessThanOrEqual(0.05);
  });

  it('oosSummary counts wallets that stayed profitable', () => {
    expect(oosSummary([{ first_pnl: 5, last_pnl: 1 }, { first_pnl: 5, last_pnl: -1 }, { first_pnl: -5, last_pnl: 9 }])).toEqual({ wallets: 3, profitable_first: 2, stayed_profitable: 1 });
  });
});
