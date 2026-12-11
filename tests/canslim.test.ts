import { describe, expect, it } from "vitest";
import { canslimRating, checkA, checkC, checkL, checkS, marketDirection, marketGate, readBase, readIndex, stopLevel, type Bar, type CanslimInputs, type MarketDirection } from "../src/lib/brain/canslim";
import { buildDailyList, formatDailyEmail } from "../src/lib/brain/portfolio";
import type { BrainSignal, MarketRow } from "../src/lib/brain/signal";

const inputs = (o: Partial<CanslimInputs> = {}): CanslimInputs => ({
  symbol: "LEAD", bars: 260, close: 104, high_52w: 105, from_high: -0.01, sma50: 98, sma200: 85, sma200_rising: true, adv50: 2e6,
  up_vol_ratio_5d: 1.8, ud_ratio_50: 1.4, rs_rating: 92, rs_line_50: 0.06, rs_line_high: true,
  pivot: 100, pivot_days_ago: 45, base_low: 80, base_depth: 0.2, base_weeks: 9, base_upper_half: true, breakout_days_ago: 1, breakout_vol_ratio: 2.1,
  eps_q: 1.5, eps_q_ya: 1.0, eps_q_period: "CY2026Q3", eps_q2: 1.3, eps_q2_ya: 1.0, eps_q2_period: "CY2026Q2",
  rev_q: 130, rev_q_ya: 100, rev_q2: 120, rev_q2_ya: 100, eps_annual: { "2020": 1, "2021": 1.4, "2024": 2.4, "2025": 3.2 }, shares: 80e6,
  ...o,
});

const up: MarketDirection = { state: "Confirmed uptrend", ok: true, indexes: [], detail: "SPY: confirmed uptrend." };
const down: MarketDirection = { state: "Market in correction", ok: false, indexes: [], detail: "SPY: market in correction." };

describe("C and A", () => {
  it("passes strong, accelerating quarterly earnings with sales confirming", () => {
    const c = checkC(inputs());
    expect(c.ok).toBe(true);
    expect(c.detail).toMatch(/EPS \+50% in Q3 2026.*accelerating from \+30%/);
  });
  it("fails below 20%, and when sales don't confirm", () => {
    expect(checkC(inputs({ eps_q: 1.1 })).ok).toBe(false);
    expect(checkC(inputs({ rev_q: 101, rev_q2: 110 })).ok).toBe(false);
  });
  it("accepts 20–25% only while accelerating", () => {
    expect(checkC(inputs({ eps_q: 1.22, eps_q2: 1.1 })).ok).toBe(true);
    expect(checkC(inputs({ eps_q: 1.22, eps_q2: 1.4 })).ok).toBe(false);
  });
  it("leaves C unchecked when growth comes from a loss or isn't on file", () => {
    expect(checkC(inputs({ eps_q_ya: -0.2 })).ok).toBeNull();
    expect(checkC(inputs({ eps_q: null, eps_q_ya: null })).ok).toBeNull();
  });
  it("A wants about 25% a year with the latest year up", () => {
    expect(checkA(inputs()).ok).toBe(true);
    expect(checkA(inputs({ eps_annual: { "2020": 1, "2021": 1.1, "2024": 1.3, "2025": 1.4 } })).ok).toBe(false);
    expect(checkA(inputs({ eps_annual: { "2020": 1, "2021": 1.4, "2024": 3.4, "2025": 3.2 } })).ok).toBe(false);
    expect(checkA(inputs({ eps_annual: { "2020": -1, "2021": 1, "2025": 2 } })).ok).toBe(false);
    expect(checkA(inputs({ eps_annual: { "2025": 2 } })).ok).toBeNull();
  });
});

describe("base, S and L", () => {
  it("reads a breakout inside the 5% buy zone, and extended past it", () => {
    expect(readBase(inputs())!.status).toBe("breakout");
    expect(readBase(inputs({ close: 107 }))!.status).toBe("extended");
  });
  it("reads a base forming below the pivot, and rejects deep, short or sub-200-day ones", () => {
    expect(readBase(inputs({ close: 96, breakout_days_ago: null }))!.status).toBe("forming");
    expect(readBase(inputs({ close: 70, base_depth: 0.55, base_low: 45, sma200: 60 }))!.status).toBe("too deep");
    expect(readBase(inputs({ close: 96, base_weeks: 3 }))!.status).toBe("too short");
    expect(readBase(inputs({ close: 80, sma200: 85 }))!.status).toBe("below 200-day");
    expect(readBase(inputs({ close: 88, base_upper_half: false }))!.status).toBe("lower half");
  });
  it("S wants 1.5× volume on a breakout, otherwise accumulation", () => {
    const b = readBase(inputs());
    expect(checkS(inputs(), b).ok).toBe(true);
    expect(checkS(inputs({ breakout_vol_ratio: 1.1 }), b).ok).toBe(false);
    const forming = inputs({ close: 96, breakout_days_ago: null, ud_ratio_50: 0.8 });
    expect(checkS(forming, readBase(forming)).ok).toBe(false);
  });
  it("L needs RS 80+ and an RS line that isn't falling", () => {
    expect(checkL(inputs()).ok).toBe(true);
    expect(checkL(inputs({ rs_rating: 75 })).ok).toBe(false);
    expect(checkL(inputs({ rs_line_50: -0.1, rs_line_high: false })).ok).toBe(false);
    expect(checkL(inputs({ rs_rating: null })).ok).toBeNull();
  });
});

describe("rating", () => {
  it("counts passes over checkable letters, never counting I", () => {
    const r = canslimRating(inputs(), up);
    expect(r.rating).toBe("6 of 6");
    expect(r.letters.find((l) => l.letter === "I")!.ok).toBeNull();
    expect(r.growthName).toBe(true);
    expect(canslimRating(inputs(), down).rating).toBe("5 of 6");
    expect(canslimRating(inputs(), null).rating).toBe("5 of 5");
  });
});

// A synthetic index: a rise, an 8%+ drop, a low, then a rally with a follow-through day
function series(): Bar[] {
  const out: Bar[] = [];
  let p = 100;
  const push = (chg: number, vol: number) => { p *= 1 + chg; out.push({ ts: `2026-01-${String(out.length + 1).padStart(3, "0")}`, high: p * 1.005, low: p * 0.995, close: p, volume: vol }); };
  for (let i = 0; i < 60; i++) push(0.002, 100);
  for (let i = 0; i < 10; i++) push(-0.012, 100 + i * 10);
  push(0.004, 90); push(0.003, 85); push(0.002, 80);
  push(0.02, 150);
  return out;
}

describe("market direction", () => {
  it("moves to a correction 8% off the high, then confirms on a follow-through day", () => {
    const bars = series();
    expect(readIndex("SPY", bars.slice(0, 72)).state).toBe("Market in correction");
    const r = readIndex("SPY", bars);
    expect(r.state).toBe("Confirmed uptrend");
    expect(r.followThrough).toBe(bars[bars.length - 1].ts);
  });
  it("counts distribution days, and five or more put the uptrend under pressure", () => {
    const bars: Bar[] = [];
    let p = 100;
    for (let i = 0; i < 70; i++) { p *= 1.003; bars.push({ ts: `d${i}`, high: p, low: p, close: p, volume: 100 }); }
    for (let i = 0; i < 5; i++) {
      p *= 0.996; bars.push({ ts: `x${i}`, high: p, low: p, close: p, volume: 200 + i * 20 });
      p *= 1.001; bars.push({ ts: `y${i}`, high: p, low: p, close: p, volume: 100 });
    }
    const r = readIndex("SPY", bars);
    expect(r.distributionDays).toBe(5);
    expect(r.state).toBe("Uptrend under pressure");
  });
  it("takes the weaker of SPY and QQQ, and the gate holds a growth Buy outside an uptrend", () => {
    const flat: Bar[] = Array.from({ length: 80 }, (_, i) => ({ ts: `d${i}`, high: 100 + i * 0.1, low: 100 + i * 0.1, close: 100 + i * 0.1, volume: 100 }));
    const m = marketDirection({ SPY: flat, QQQ: series().slice(0, 72) })!;
    expect(m.state).toBe("Market in correction");
    expect(marketGate("Buy", true, m)).toMatch(/Held at Accumulate/);
    expect(marketGate("Buy", false, m)).toBeNull();
    expect(marketGate("Accumulate", true, m)).toBeNull();
    expect(marketGate("Buy", true, up)).toBeNull();
  });
});

describe("stop", () => {
  it("uses the tighter of 8% and the Elliott invalidation below price", () => {
    expect(stopLevel(100, null)).toEqual({ level: 92, rule: "canslim" });
    expect(stopLevel(100, 95)).toEqual({ level: 95, rule: "elliott" });
    expect(stopLevel(100, 85)).toEqual({ level: 92, rule: "canslim" });
    expect(stopLevel(100, 110)).toEqual({ level: 92, rule: "canslim" });
  });
});

describe("daily list", () => {
  it("carries the CAN SLIM rating, stop, gate and market state into the email", () => {
    const row: MarketRow = {
      symbol: "LEAD", name: "Leader Co", asset_subtype: "cs", sector: "Industrials", close: 104, last_ts: null, trend: "uptrend",
      vs_sma50: 0.05, vs_sma200: 0.2, from_high: -0.01, dollar_volume: 5e7, glance_pattern: "impulse", glance_complete: false,
      glance_wave: "3", glance_wave_dir: "up", glance_score: 70, glance_hold: 97,
    };
    const sig: BrainSignal & { row: MarketRow } = {
      symbol: "LEAD", label: "Accumulate", score: 0.5, components: 3,
      thesis: { score: 0.5, reasons: ["Bullish: industrials"] }, value: { score: 0.4, reasons: ["P/E"] }, technical: { score: 0.6, reasons: ["uptrend"] },
      theses: [], conflict: false, canslim: canslimRating(inputs(), down), gate: marketGate("Buy", true, down), row,
    };
    const d = buildDailyList([sig], { date: "2026-12-11", valueLive: true, market: down });
    expect(d.stocks[0].stop).toBe(97);
    expect(d.stocks[0].stopRule).toBe("elliott");
    expect(d.stocks[0].canslim).toBe("5 of 6");
    const email = formatDailyEmail(d, "https://x");
    expect(email).toMatch(/Market \(CAN SLIM M\): Market in correction — no new Buys on growth names today/);
    expect(email).toMatch(/Stop \$97\.00 \(Elliott invalidation, tighter than 8%\); CAN SLIM 5 of 6/);
    expect(email).toMatch(/Held at Accumulate/);
  });
});
