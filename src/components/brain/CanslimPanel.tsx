import type { CanslimRating } from "@/lib/brain/canslim";
import { stopLevel } from "@/lib/brain/canslim";

const mark = (ok: boolean | null) =>
  ok === true ? <span className="text-pos" aria-label="passes">✓</span> : ok === false ? <span className="text-neg" aria-label="fails">✗</span> : <span className="text-fg-3" aria-label="not checked">–</span>;
const px = (x: number) => `$${x >= 100 ? x.toFixed(0) : x.toFixed(2)}`;

/** CAN SLIM letters for one stock: pass, fail or unchecked, with the figures behind each, plus base, pivot and stop. */
export function CanslimPanel({ rating, close, invalidation, gate }: { rating: CanslimRating; close: number | null; invalidation: number | null; gate?: string | null }) {
  const stop = stopLevel(close, invalidation);
  const b = rating.base;
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-2">
      <div className="flex items-baseline gap-2">
        <span className="text-[12.5px] font-medium text-fg">CAN SLIM</span>
        <span className="num text-[12.5px] text-fg-2">{rating.rating}</span>
        {rating.growthName && <span className="text-[11.5px] text-fg-3">growth name</span>}
        <span className="ml-auto font-mono text-[12.5px] tracking-[0.18em]" aria-hidden>
          {rating.letters.map((l) => (
            <span key={l.letter} className={l.ok === true ? "text-pos" : l.ok === false ? "text-neg" : "text-fg-3"}>{l.letter}</span>
          ))}
        </span>
      </div>
      {gate && <p className="text-[12px] leading-snug" style={{ color: "var(--warn)" }}>{gate}</p>}
      <ul className="flex flex-col gap-1">
        {rating.letters.map((l) => (
          <li key={l.letter} className="flex gap-2 text-[12px] leading-snug">
            <span className="w-3 shrink-0 text-center">{mark(l.ok)}</span>
            <span className="min-w-0"><span className="font-medium text-fg">{l.letter}</span> <span className="text-fg-3">{l.name}.</span> <span className="text-fg-2">{l.detail}</span></span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-2">
        {b?.pivot != null && <span>Pivot <span className="num text-fg">{px(b.pivot)}</span>{b.buyZoneTop != null && <> · buy zone to <span className="num text-fg">{px(b.buyZoneTop)}</span></>}</span>}
        {stop && <span>Stop for a buy today <span className="num text-fg">{px(stop.level)}</span> ({stop.rule === "elliott" ? "Elliott invalidation, tighter than 8%" : "8% below price"})</span>}
      </div>
    </div>
  );
}
