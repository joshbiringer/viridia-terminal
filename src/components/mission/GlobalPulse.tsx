"use client";

import { useState } from "react";
import { Sparkline } from "@/components/Sparkline";
import { fmtPrice } from "@/lib/market-data/bars";
import { TREND_LABEL } from "@/lib/market-data/snapshot";
import { GLOBAL_GAUGES, PULSE_GROUPS, fmtPct, returns, type PulseRow } from "@/lib/analysis/mission";
import type { Freshness } from "@/lib/data-freshness";
import { useDrawer } from "./SecurityDrawer";

const PERIODS = [["d1", "1D"], ["w1", "1W"], ["m1", "1M"]] as const;
type Period = (typeof PERIODS)[number][0];
const TREND_DOT = { uptrend: "var(--pos-chart)", mixed: "var(--neutral)", downtrend: "var(--neg)", insufficient: "var(--border-2)" } as const;

const tone = (v: number | null) => (v == null ? "text-fg-3" : v >= 0 ? "text-pos" : "text-neg");

/**
 * Global Market Pulse: the major U.S. indices and international, credit and macro gauges.
 * Index and futures data aren't in the plan, so each market is read through a liquid ETF, and every price is a close labelled with its session. No canvas, no continuous animation.
 */
export function GlobalPulse({ rows, freshness }: { rows: PulseRow[]; freshness: Freshness }) {
  const [period, setPeriod] = useState<Period>("d1");
  const { open } = useDrawer();

  const by = new Map(rows.map((r) => [r.symbol, r]));
  const ch = (sym: string) => { const r = by.get(sym); return r ? returns(r)[period] : null; };
  const digits = period === "d1" ? 2 : 1;
  const indices = PULSE_GROUPS.find((g) => g.id === "equities")!.items;
  const tape = [...GLOBAL_GAUGES, ...PULSE_GROUPS.filter((g) => g.id !== "equities").flatMap((g) => g.items)];

  return (
    <section className="card overflow-hidden" aria-labelledby="gp-t">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2">
        <h2 id="gp-t" className="card-t">Global market pulse</h2>
        <span className="text-[12px] text-fg-3">{freshness.label} · ETF proxies · {PERIODS.find(([k]) => k === period)![1]} change</span>
        <div className="seg ml-auto" role="tablist" aria-label="Change period">
          {PERIODS.map(([k, l]) => <button key={k} role="tab" aria-selected={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
      </header>

      {/* indices */}
      <ul className="grid grid-cols-2 gap-px bg-line lg:grid-cols-4" aria-label="U.S. indices">
        {indices.map((it) => {
          const r = by.get(it.symbol);
          const v = ch(it.symbol);
          return (
            <li key={it.symbol} className="bg-panel">
              <button onClick={() => open(it.symbol)} disabled={!r} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 text-left transition-colors hover:bg-hover">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[12.5px] text-fg-2">
                    {r?.trend && <span className="dot" style={{ background: TREND_DOT[r.trend] }} title={TREND_LABEL[r.trend]} />}
                    <span className="min-w-0 truncate">{it.label}</span> <span className="tk text-[11px] text-fg-3">{it.symbol}</span>
                  </span>
                  <span className="num mt-0.5 block text-[16px] font-[560] leading-tight tracking-[-0.02em]">{r ? fmtPrice(r.close) : "—"}</span>
                  <span className={`num text-[12.5px] font-medium ${tone(v)}`}>{fmtPct(v, digits)}</span>
                </span>
                {r && r.spark.length > 1 ? <Sparkline values={r.spark} width={72} height={28} className="hidden md:block" /> : <span className="hidden w-[72px] md:block" />}
              </button>
            </li>
          );
        })}
      </ul>

      {/* international, credit, rates and macro gauges */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line bg-panel-2 px-4 py-2" aria-label="Gauges">
        {tape.map((it) => {
          const v = ch(it.symbol);
          return (
            <button key={it.symbol} onClick={() => open(it.symbol)} className="inline-flex items-baseline gap-1.5 text-[12px] transition-colors hover:text-fg" title={it.hint ? `${it.hint} (${it.symbol})` : it.symbol}>
              <span className="text-fg-2">{it.label === it.symbol ? it.symbol : it.label}</span>
              <span className={`num font-medium ${tone(v)}`}>{fmtPct(v, digits)}</span>
            </button>
          );
        })}
        <span className="hidden text-[11px] text-fg-3 sm:ml-auto sm:inline" title="Treasury ETFs are prices, not yields: they fall when yields rise.">SHY, IEF, TLT are prices, not yields</span>
      </div>
    </section>
  );
}
