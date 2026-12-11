/**
 * CAN SLIM (William J. O'Neil, How to Make Money in Stocks): the reader's growth lens and sell discipline.
 * It does not change the equal-thirds signal. It adds:
 *   - a rating per stock: the letters it passes out of those that could be checked;
 *   - the market gate (M): no new Buy on a growth name unless the market is in a confirmed uptrend;
 *   - the base and pivot (buy point), and a 7–8% stop shown next to the Elliott invalidation.
 * Inputs come from mv_canslim (daily bars and SEC filings, supabase/migrations/0046_canslim.sql).
 * A figure that isn't on file leaves its letter unchecked; it never counts as a pass.
 */

/** One row of mv_canslim. */
export interface CanslimInputs {
  symbol: string; bars: number | null; close: number | null; high_52w: number | null; from_high: number | null;
  sma50: number | null; sma200: number | null; sma200_rising: boolean | null; adv50: number | null;
  up_vol_ratio_5d: number | null; ud_ratio_50: number | null;
  rs_rating: number | null; rs_line_50: number | null; rs_line_high: boolean | null;
  pivot: number | null; pivot_days_ago: number | null; base_low: number | null; base_depth: number | null; base_weeks: number | null;
  base_upper_half: boolean | null; breakout_days_ago: number | null; breakout_vol_ratio: number | null;
  eps_q: number | null; eps_q_ya: number | null; eps_q_period: string | null;
  eps_q2: number | null; eps_q2_ya: number | null; eps_q2_period: string | null;
  rev_q: number | null; rev_q_ya: number | null; rev_q2: number | null; rev_q2_ya: number | null;
  eps_annual: Record<string, number> | null; eps_split_checked?: boolean | null; shares: number | null; computed_at?: string | null;
}

export type Letter = "C" | "A" | "N" | "S" | "L" | "I" | "M";
export interface LetterCheck { letter: Letter; name: string; ok: boolean | null; detail: string }

export type MarketState = "Confirmed uptrend" | "Uptrend under pressure" | "Market in correction";
export interface IndexRead { symbol: string; state: MarketState; distributionDays: number; followThrough: string | null; drawdown: number; asOf: string | null }
export interface MarketDirection { state: MarketState; ok: boolean; indexes: IndexRead[]; detail: string }

export type BaseStatus = "breakout" | "extended" | "forming" | "lower half" | "too deep" | "too short" | "below 200-day" | "none";
export interface BaseRead { status: BaseStatus; type: string | null; pivot: number | null; buyZoneTop: number | null; depth: number | null; weeks: number | null; detail: string }

export interface CanslimRating {
  letters: LetterCheck[]; passed: number; checked: number;
  /** "5 of 6": letters passed out of letters that could be checked. */
  rating: string;
  /** Passes C and A: the earnings profile CAN SLIM is built for. */
  growthName: boolean;
  base: BaseRead | null;
}

export const RULES = {
  quarterlyEps: 0.25, quarterlyEpsMin: 0.2, quarterlySales: 0.25, annualEps: 0.25,
  rsBuy: 80, rsAvoid: 70, breakoutVolume: 1.5, buyZone: 0.05, stop: 0.08,
  distributionDrop: 0.002, distributionWindow: 25, distributionExpiry: 0.05, underPressure: 5,
  correction: 0.08, followThroughGain: 0.0125, followThroughDay: 4,
  baseMinWeeks: 5, cupMinWeeks: 7, baseMaxDepth: 0.35, baseFaultyDepth: 0.5,
} as const;

const pct = (x: number, d = 0) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%`;
const money = (x: number) => `$${x >= 100 ? x.toFixed(0) : x.toFixed(2)}`;
/** Growth needs a positive base: growth from a loss isn't a percentage. */
export const growth = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null && b > 0 ? a / b - 1 : null);
const quarter = (p: string | null) => (p ? p.replace(/^CY(\d{4})Q(\d)$/, "Q$2 $1") : "latest quarter");

/** C: current quarterly EPS up 25%+ on a year earlier (20% if accelerating), with sales confirming. */
export function checkC(f: CanslimInputs): LetterCheck {
  const name = "Current quarterly earnings";
  const g1 = growth(f.eps_q, f.eps_q_ya), g2 = growth(f.eps_q2, f.eps_q2_ya);
  const s1 = growth(f.rev_q, f.rev_q_ya), s2 = growth(f.rev_q2, f.rev_q2_ya);
  if (g1 == null) {
    if (f.eps_q != null && f.eps_q_ya != null && f.eps_q_ya <= 0)
      return { letter: "C", name, ok: f.eps_q > 0 ? null : false, detail: f.eps_q > 0 ? `Turned profitable in ${quarter(f.eps_q_period)}; growth from a loss isn't a percentage.` : `Still losing money in ${quarter(f.eps_q_period)}.` };
    return { letter: "C", name, ok: null, detail: "No quarterly EPS with a year-earlier quarter on file." };
  }
  const accel = g2 != null ? g1 > g2 : null;
  const slowing = g2 != null && g2 > 0 && g1 < g2 * 0.67;
  const salesOk = s1 == null ? null : s1 >= RULES.quarterlySales || (s2 != null && s1 > s2 && s1 > 0);
  const epsOk = g1 >= RULES.quarterlyEps || (g1 >= RULES.quarterlyEpsMin && accel === true);
  const ok = epsOk && salesOk !== false;
  const parts = [`EPS ${pct(g1)} in ${quarter(f.eps_q_period)} vs a year earlier`];
  if (g2 != null) parts.push(`${accel ? "accelerating from" : "after"} ${pct(g2)} the quarter before`);
  if (s1 != null) parts.push(`sales ${pct(s1)}${s2 != null ? ` (${pct(s2)} before)` : ""}`);
  else parts.push("sales not on file");
  let detail = parts.join("; ") + ".";
  if (slowing) detail += " Earnings growth is slowing markedly.";
  if (epsOk && salesOk === false) detail += " Sales aren't confirming the earnings.";
  return { letter: "C", name, ok, detail };
}

/** A: annual EPS up about 25% a year over five years, rising, with the latest year up. */
export function checkA(f: CanslimInputs): LetterCheck {
  const name = "Annual earnings growth";
  const years = Object.entries(f.eps_annual ?? {}).map(([y, v]) => [Number(y), v] as const).filter(([, v]) => v != null).sort((a, b) => a[0] - b[0]);
  if (years.length < 3) return { letter: "A", name, ok: null, detail: "Fewer than three years of annual EPS on file." };
  const [y0, e0] = years[0], [yn, en] = years[years.length - 1], [yp, ep] = years[years.length - 2];
  let dips = 0;
  for (let i = 1; i < years.length; i++) if (years[i][1] < years[i - 1][1]) dips++;
  const latestUp = en > ep;
  const span = yn - y0;
  const cagr = e0 > 0 && en > 0 && span > 0 ? Math.pow(en / e0, 1 / span) - 1 : null;
  const list = years.map(([y, v]) => `${y} $${v.toFixed(2)}`).join(", ");
  if (cagr == null) return { letter: "A", name, ok: false, detail: `EPS ${list}: no positive base year to grow from.` };
  const ok = cagr >= RULES.annualEps && latestUp && dips <= 1;
  const why = [`EPS grew ${pct(cagr)} a year from ${y0} to ${yn} (${list})`];
  if (!latestUp) why.push(`fell in ${yn} from ${yp}`);
  if (dips > 1) why.push(`${dips} down years`);
  const note = f.eps_split_checked === false ? " Not yet checked for stock splits across every year (older net income still loading), so a split could distort this." : "";
  return { letter: "A", name, ok, detail: why.join("; ") + "." + note };
}

/** Base, pivot (buy point) and where price sits against them. */
export function readBase(f: CanslimInputs): BaseRead | null {
  if (f.pivot == null || f.close == null || f.base_depth == null || f.base_weeks == null) return null;
  const pivot = f.pivot, buyZoneTop = pivot * (1 + RULES.buyZone), depth = f.base_depth, weeks = f.base_weeks;
  const base = (status: BaseStatus, type: string | null, detail: string): BaseRead => ({ status, type, pivot, buyZoneTop, depth, weeks, detail });
  const shape = depth <= 0.15 && weeks >= RULES.baseMinWeeks ? "flat base" : depth > 0.15 && depth <= RULES.baseMaxDepth && weeks >= RULES.cupMinWeeks ? "cup-shaped base" : "base";
  const size = `${weeks.toFixed(0)}-week ${shape}, ${(depth * 100).toFixed(0)}% deep, pivot ${money(pivot)}`;
  if (f.close > pivot) {
    if (f.close > buyZoneTop) return base("extended", shape, `Extended ${pct(f.close / pivot - 1)} past the ${money(pivot)} pivot; O'Neil says don't chase more than 5% above it.`);
    const vol = f.breakout_vol_ratio != null ? `, volume ${f.breakout_vol_ratio.toFixed(1)}× average` : "";
    return base("breakout", shape, `Broke out of a ${size}${f.breakout_days_ago != null ? ` ${f.breakout_days_ago === 0 ? "today" : `${f.breakout_days_ago} session${f.breakout_days_ago === 1 ? "" : "s"} ago`}` : ""}${vol}; buy zone ${money(pivot)}–${money(buyZoneTop)}.`);
  }
  if (f.sma200 != null && f.close < f.sma200) return base("below 200-day", null, `Below its 200-day average; a sound base forms above it. ${(depth * 100).toFixed(0)}% off the ${money(pivot)} high.`);
  if (depth > RULES.baseFaultyDepth) return base("too deep", null, `${(depth * 100).toFixed(0)}% below its ${money(pivot)} high: corrections over 50% are suspect.`);
  if (weeks < RULES.baseMinWeeks) return base("too short", null, `Only ${weeks.toFixed(0)} weeks since its ${money(pivot)} high; a base needs about 5–7 weeks or more.`);
  if (!f.base_upper_half) return base("lower half", shape, `${size}; price is in the lower half of the base, so no handle or buy point yet.`);
  const deep = depth > RULES.baseMaxDepth ? " Deeper than the usual 12–33% for a cup." : "";
  return base("forming", shape, `${size}; ${pct(f.close / pivot - 1, 1)} from the buy point.${deep}`);
}

/** N: buying new highs off a sound base, not cheap stocks near their lows. New products or management aren't machine-checked. */
export function checkN(f: CanslimInputs, b: BaseRead | null): LetterCheck {
  const name = "New highs (new products and management not checked)";
  if (f.from_high == null) return { letter: "N", name, ok: null, detail: "Less than a year of prices on file." };
  const near = f.from_high >= -0.1;
  const sound = b != null && (b.status === "breakout" || b.status === "forming");
  const ok = near && (sound || f.from_high >= -0.02);
  return { letter: "N", name, ok, detail: `${f.from_high >= -0.005 ? "At a 52-week high" : `${pct(f.from_high)} from its 52-week high`}${b ? `. ${b.detail}` : "."}` };
}

/** S: demand shows in volume: heavy volume on the breakout, or more volume on up days than down days. */
export function checkS(f: CanslimInputs, b: BaseRead | null): LetterCheck {
  const name = "Supply and demand";
  const shares = f.shares != null ? ` ${(f.shares / 1e6).toFixed(0)}M shares outstanding.` : "";
  if (b?.status === "breakout" && f.breakout_vol_ratio != null) {
    const ok = f.breakout_vol_ratio >= RULES.breakoutVolume;
    return { letter: "S", name, ok, detail: `Breakout volume ${f.breakout_vol_ratio.toFixed(1)}× the 50-day average (O'Neil wants 1.5× or more).${shares}` };
  }
  if (f.ud_ratio_50 == null) return { letter: "S", name, ok: null, detail: `No volume history to judge.${shares}` };
  const ok = f.ud_ratio_50 >= 1;
  return { letter: "S", name, ok, detail: `Up-day volume is ${f.ud_ratio_50.toFixed(2)}× down-day volume over 50 sessions (${ok ? "accumulation" : "distribution"}).${shares}` };
}

/** L: a leader, with a relative-strength rating of 80 or more and an RS line that isn't falling. */
export function checkL(f: CanslimInputs): LetterCheck {
  const name = "Leader or laggard";
  if (f.rs_rating == null) return { letter: "L", name, ok: null, detail: "Needs a year of prices for a relative-strength rating." };
  const falling = f.rs_line_50 != null && f.rs_line_50 < -0.05;
  const ok = f.rs_rating >= RULES.rsBuy && !falling;
  const line = f.rs_line_high ? "; RS line at a new high" : f.rs_line_50 != null ? `; RS line ${pct(f.rs_line_50)} vs SPY over 50 sessions` : "";
  const tag = f.rs_rating >= RULES.rsBuy ? "leader" : f.rs_rating < RULES.rsAvoid ? "laggard: avoid under 70" : "not yet a leader";
  return { letter: "L", name, ok, detail: `Relative strength ${f.rs_rating} of 99 (${tag})${line}.` };
}

/** I: institutional sponsorship. Not in Viridia's data yet, so never checked. */
export function checkI(): LetterCheck {
  return { letter: "I", name: "Institutional sponsorship", ok: null, detail: "Not checked: Viridia has no institutional-ownership (13F) data yet." };
}

export function checkM(m: MarketDirection | null): LetterCheck {
  const name = "Market direction";
  if (!m) return { letter: "M", name, ok: null, detail: "No index data to judge the market." };
  return { letter: "M", name, ok: m.ok, detail: `${m.state}. ${m.detail}` };
}

export function canslimRating(f: CanslimInputs, market: MarketDirection | null): CanslimRating {
  const base = readBase(f);
  const letters = [checkC(f), checkA(f), checkN(f, base), checkS(f, base), checkL(f), checkI(), checkM(market)];
  const checked = letters.filter((l) => l.ok != null).length;
  const passed = letters.filter((l) => l.ok === true).length;
  return { letters, passed, checked, rating: `${passed} of ${checked}`, growthName: letters[0].ok === true && letters[1].ok === true, base };
}

/** Daily bar for the market read. */
export interface Bar { ts: string; high: number; low: number; close: number; volume: number }

/**
 * Market direction for one index, O'Neil-style: distribution days (a 0.2%+ drop on higher volume than
 * the day before) over the last 25 sessions, dropping off once the index rallies 5% above them; a
 * correction once the index is 8% below its high; a follow-through day (a 1.25%+ gain on higher volume,
 * on day 4 or later of a rally attempt) confirms a new uptrend. ETF volume stands in for index volume.
 */
export function readIndex(symbol: string, bars: Bar[]): IndexRead {
  let state: MarketState = "Confirmed uptrend";
  let peak = bars[0]?.close ?? 0;
  let rallyLow: number | null = null, rallyStart = -1;
  /** The low a follow-through day rallied from: undercutting it means the new uptrend failed. */
  let ftdLow: number | null = null;
  let ftd: string | null = null;
  let dist: { i: number; close: number }[] = [];
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], prev = bars[i - 1];
    const chg = b.close / prev.close - 1;
    // Distribution days: count, then expire by age or a 5% rally above that day's close
    if (chg <= -RULES.distributionDrop && b.volume > prev.volume) dist.push({ i, close: b.close });
    dist = dist.filter((d) => i - d.i < RULES.distributionWindow && b.close < d.close * (1 + RULES.distributionExpiry));
    if (state !== "Market in correction") {
      peak = Math.max(peak, b.close);
      if (b.close <= peak * (1 - RULES.correction) || (ftdLow != null && b.close < ftdLow)) {
        state = "Market in correction"; rallyLow = b.low; rallyStart = -1; ftd = null; ftdLow = null;
        continue;
      }
      state = dist.length >= RULES.underPressure ? "Uptrend under pressure" : "Confirmed uptrend";
      continue;
    }
    // In a correction: a new low resets the rally attempt; day 1 is the first up close after the low
    if (rallyLow == null || b.low < rallyLow) { rallyLow = b.low; rallyStart = -1; continue; }
    if (rallyStart < 0 && b.close > prev.close) rallyStart = i;
    const day = rallyStart < 0 ? 0 : i - rallyStart + 1;
    if (day >= RULES.followThroughDay && chg >= RULES.followThroughGain && b.volume > prev.volume) {
      state = "Confirmed uptrend"; ftd = b.ts; ftdLow = rallyLow; peak = b.close; dist = []; rallyLow = null;
    }
  }
  const last = bars[bars.length - 1];
  return { symbol, state, distributionDays: dist.length, followThrough: ftd, drawdown: last && peak ? last.close / peak - 1 : 0, asOf: last?.ts ?? null };
}

const RANK: Record<MarketState, number> = { "Confirmed uptrend": 0, "Uptrend under pressure": 1, "Market in correction": 2 };

/** The market read: the weaker of the S&P 500 (SPY) and Nasdaq 100 (QQQ); the Dow (DIA) is shown for context. */
export function marketDirection(bySymbol: Record<string, Bar[]>): MarketDirection | null {
  const reads = ["SPY", "QQQ", "DIA"].filter((s) => (bySymbol[s]?.length ?? 0) > 60).map((s) => readIndex(s, bySymbol[s]));
  const core = reads.filter((r) => r.symbol !== "DIA");
  if (!core.length) return null;
  const worst = core.reduce((a, b) => (RANK[b.state] > RANK[a.state] ? b : a));
  const detail = reads.map((r) => `${r.symbol}: ${r.state.toLowerCase()}, ${r.distributionDays} distribution day${r.distributionDays === 1 ? "" : "s"}, ${pct(r.drawdown, 1)} from its high${r.followThrough ? `, follow-through ${r.followThrough.slice(0, 10)}` : ""}`).join("; ");
  return { state: worst.state, ok: worst.state === "Confirmed uptrend", indexes: reads, detail: `${detail}.` };
}

/**
 * The market gate: a Buy on a growth name needs a confirmed uptrend. Growth name means it passes C and
 * A, or the reader's growth screen (O'Neil Growth). Returns the reason when the gate holds a Buy back.
 */
export function marketGate(label: string, growthName: boolean, market: MarketDirection | null): string | null {
  if (label !== "Buy" || !growthName || !market || market.ok) return null;
  return `CAN SLIM market gate: ${market.state.toLowerCase()}, so no new growth buys. Held at Accumulate.`;
}

/**
 * Stop for a buy at today's price: O'Neil's 8% below cost, or the Elliott invalidation when that is
 * tighter (closer below the price). Returns the level and which rule set it.
 */
export function stopLevel(close: number | null, invalidation: number | null): { level: number; rule: "canslim" | "elliott" } | null {
  if (close == null || close <= 0) return null;
  const pctStop = close * (1 - RULES.stop);
  if (invalidation != null && invalidation < close && invalidation > pctStop) return { level: invalidation, rule: "elliott" };
  return { level: pctStop, rule: "canslim" };
}
