/**
 * Ask Viridia: plain-language answers built only from what the engine calculated for this security
 * (the ranked counts, their evidence, levels, Fibonacci targets, zones and setups) plus the wave
 * descriptions in the source material. Nothing is generated beyond that: when the engine has no
 * answer, the answer says so.
 */
import { fmtPrice } from "@/lib/market-data/bars";
import { fmtDate } from "@/lib/format";
import { pct } from "@/lib/market-data/snapshot";
import { DEGREE_LABEL, type Degree } from "./pivots";
import {
  PATTERN_LABEL, SETUP_LABEL,
  type ClientCandidate, type ClientCandidates, type ConfluenceZone, type Glance, type Glances, type Setups,
} from "./candidates";
import { SETUP_STORY, entryText } from "./setups";

export type Block =
  | { kind: "p"; text: string }
  | { kind: "list"; items: { text: string; tone?: "pos" | "neg" }[] }
  | { kind: "levels"; rows: { name: string; value: string; note: string; tone?: "pos" | "neg" | "fib" }[] };

export interface Answer { title: string; blocks: Block[]; sources: string[] }

/** Timeframe-level context: the page's daily analysis, and optionally the weekly one and yesterday's summary. */
export interface ExplainContext {
  symbol: string;
  degree: Degree;
  close: number | null;
  glances: Glances | null;
  candidates: ClientCandidates | null;
  zones: ConfluenceZone[];
  setups: Setups | null;
  /** Why there is no setup at a degree. */
  setupReasons?: Record<string, string | null> | null;
  weekly?: Glance | null;
  history?: HistoryPoint[] | null;
}

/** One stored day of the preferred daily count (Phase 4 history). */
export interface HistoryPoint {
  day: string; degree: string | null; pattern: string | null; complete: boolean | null; wave: string | null;
  wave_dir: string | null; score: number | null; hold: number | null; setup_side: string | null; setup_kind: string | null;
}

export const QUESTIONS = [
  { id: "why", q: "Why is this the preferred count?", keys: ["why", "preferred", "reason", "evidence", "confidence"] },
  { id: "invalidate", q: "What invalidates this count?", keys: ["invalid", "stop", "break", "wrong", "risk", "level"] },
  { id: "targets", q: "Explain the Fibonacci targets.", keys: ["target", "fib", "zone", "confluence", "where"] },
  { id: "alternate", q: "Show the alternate count.", keys: ["alternate", "other", "else", "second"] },
  { id: "setup", q: "Is there a bullish or bearish setup?", keys: ["setup", "buy", "sell", "signal", "trade", "entry"] },
  { id: "wave", q: "What is the wave in progress usually like?", keys: ["like", "personality", "wave 1", "wave 2", "wave 3", "wave 4", "wave 5", "wave a", "wave b", "wave c", "learn", "teach", "explain wave"] },
  { id: "weekly", q: "Compare the weekly and daily structures.", keys: ["weekly", "week", "daily", "timeframe", "compare", "align"] },
  { id: "changed", q: "What changed since yesterday?", keys: ["change", "yesterday", "new", "different", "since"] },
] as const;
export type QuestionId = (typeof QUESTIONS)[number]["id"];

/** Route a typed question to the closest built-in one, or null when nothing matches. */
export function route(text: string): QuestionId | null {
  const t = ` ${text.toLowerCase()} `;
  let best: { id: QuestionId; n: number } | null = null;
  for (const q of QUESTIONS) {
    const n = q.keys.filter((k) => t.includes(k)).length;
    if (n && (!best || n > best.n)) best = { id: q.id, n };
  }
  return best?.id ?? null;
}

// ------------------------------------------------------------------------------------------ helpers

const p = (text: string): Block => ({ kind: "p", text });
const dist = (price: number | null, close: number | null) => (price != null && close ? ` (${pct(price / close - 1, 1)} from the close)` : "");

function countName(c: { pattern: ClientCandidate["pattern"]; direction: "up" | "down"; complete: boolean; next: { label: string; direction: "up" | "down" } } ): string {
  const name = `${PATTERN_LABEL[c.pattern].toLowerCase()} ${c.direction}`;
  return c.complete ? `a complete ${name}, next move ${c.next.direction}` : `${/^[aeiou]/.test(name) ? "an" : "a"} ${name} with wave ${c.next.label} in progress (${c.next.direction})`;
}

function pointsList(c: ClientCandidate): Block {
  return {
    kind: "list",
    items: c.points.map((x, i) => ({
      text: i === 0 ? `Start: ${fmtPrice(x.price)} on ${fmtDate(x.ts)}` : `Wave ${x.label} ended at ${fmtPrice(x.price)} on ${fmtDate(x.ts)}`,
    })),
  };
}

function pick(ctx: ExplainContext): { g: Glance | null; pref: ClientCandidate | null; alt: ClientCandidate | null; set: ClientCandidates[Degree] | null } {
  const g = ctx.glances?.[ctx.degree] ?? null;
  const set = ctx.candidates?.[ctx.degree] ?? null;
  const pref = g && set ? set.candidates.find((c) => c.id === g.preferred.id) ?? null : null;
  const alt = g?.alternate && set ? set.candidates.find((c) => c.id === g.alternate!.id) ?? null : null;
  return { g, pref, alt, set };
}

const noCount = (ctx: ExplainContext, title: string): Answer => ({
  title,
  blocks: [p(`There is no rule-valid wave count for ${ctx.symbol} at ${DEGREE_LABEL[ctx.degree].toLowerCase()} degree, so there is nothing to explain here. Try another degree on the page; Viridia shows no label rather than a guess.`)],
  sources: ["Viridia rulebook"],
});

// ------------------------------------------------------------------------------------------ answers

export function answer(id: QuestionId, ctx: ExplainContext): Answer {
  switch (id) {
    case "why": return why(ctx);
    case "invalidate": return invalidate(ctx);
    case "targets": return targets(ctx);
    case "alternate": return alternate(ctx);
    case "setup": return setup(ctx);
    case "wave": return wave(ctx);
    case "weekly": return weekly(ctx);
    case "changed": return changed(ctx);
  }
}

function why(ctx: ExplainContext): Answer {
  const title = "Why this is the preferred count";
  const { g, pref, alt, set } = pick(ctx);
  if (!g || !pref || !set) return noCount(ctx, title);
  const blocks: Block[] = [
    p(`At ${DEGREE_LABEL[ctx.degree].toLowerCase()} degree the engine reads ${ctx.symbol} as ${countName(pref)}. The labeled points:`),
    pointsList(pref),
    p(`Every count shown passes every hard rule. At this degree ${set.examined.toLocaleString("en-US")} labelings of the recent swings were tested and ${set.eliminated.toLocaleString("en-US")} broke a rule. Of the ${g.valid}${set.truncated ? "+" : ""} that remain, this one satisfies the largest share of guidelines, which is how the sources say to choose the preferred interpretation.`),
  ];
  const f = pref.confidence?.factors;
  if (f?.length) {
    blocks.push(p(`Pattern Confidence ${g.preferred.score}: ${pref.confidence!.passed} of ${pref.confidence!.evaluated} guideline checks met.`));
    blocks.push({ kind: "list", items: [...f.filter((x) => x.pass), ...f.filter((x) => !x.pass)].map((x) => ({ text: `${x.pass ? "Met" : "Not met"}: ${x.text}`, tone: x.pass ? "pos" : "neg" })) });
  }
  if (g.alternate) {
    blocks.push(p(g.closeCall
      ? `It is a close call: the alternate, ${alt ? countName(alt) : "a different reading"}, scores ${g.alternate.score}. Treat the structure as unresolved until price rules one out.`
      : `The best competing reading, ${alt ? countName(alt) : "the alternate"}, scores ${g.alternate.score}.`));
  } else if (g.valid > 1) {
    blocks.push(p(`All ${g.valid} remaining counts tell the same story from different starting points, so there is no competing reading at this degree yet.`));
  }
  blocks.push(p("Pattern Confidence ranks counts against each other. It is not a probability that price will do anything."));
  return { title, blocks, sources: ["Viridia rulebook", "Prechter, Essentials (choosing the preferred count)"] };
}

function invalidate(ctx: ExplainContext): Answer {
  const title = "What invalidates the preferred count";
  const { g, pref, alt } = pick(ctx);
  if (!g || !pref) return noCount(ctx, title);
  const blocks: Block[] = [];
  const pg = g.preferred;
  if (pg.hold != null) {
    blocks.push({ kind: "levels", rows: [{
      name: "Invalidation", value: fmtPrice(pg.hold), tone: "neg",
      note: `Price ${pg.holdSide} this level${dist(pg.hold, ctx.close)} breaks the count${pref.next.holdReason ? `: ${pref.next.holdReason}` : ""}.`,
    }] });
    blocks.push(p("This is a hard rule from the rulebook, not a judgment call. Rules are what always hold in a valid count, which is why the sources treat these levels as objective risk points."));
  } else if (pg.reassess != null) {
    blocks.push(p(`The count is a finished pattern, and the rules set no invalidation level for a finished pattern. The level to watch is where it ended:`));
    blocks.push({ kind: "levels", rows: [{
      name: "Reassess", value: fmtPrice(pg.reassess), tone: "neg",
      note: `A move ${pg.reassessSide} it${dist(pg.reassess, ctx.close)} means the last wave is still extending, so the pattern isn't complete after all.`,
    }] });
  } else {
    blocks.push(p("The rules set no level for the count in this state. It stays valid until its next wave completes and can be checked."));
  }
  if (pref.invalidation != null && pref.invalidation !== pg.hold) {
    blocks.push(p(`Further out, ${fmtPrice(pref.invalidation)}${dist(pref.invalidation, ctx.close)} is the nearest level at which any rule for this labeling fails.`));
  }
  if (g.alternate && alt) blocks.push(p(`If the preferred count fails, the alternate (${countName(alt)}) would lead.`));
  return { title, blocks, sources: ["Viridia rulebook", "EWI, Basics (rule levels as risk points)"] };
}

function targets(ctx: ExplainContext): Answer {
  const title = "The Fibonacci targets";
  const { g, pref } = pick(ctx);
  if (!g || !pref) return noCount(ctx, title);
  const blocks: Block[] = [];
  const what = pref.complete ? "the move after the finished pattern" : `wave ${pref.next.label}`;
  if (pref.targets.length) {
    blocks.push(p(`Targets for ${what}, from the relationships the sources describe for that wave. Only levels price hasn't reached yet are listed:`));
    blocks.push({ kind: "levels", rows: pref.targets.map((t) => ({
      name: t.primary ? "Primary relationship" : "Secondary", value: fmtPrice(t.price), note: `${t.label}${dist(t.price, ctx.close)}`, tone: "fib",
    })) });
  } else {
    blocks.push(p(`The preferred count has no unreached Fibonacci target for ${what}.`));
  }
  const near = [...ctx.zones].sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct)).slice(0, 3);
  if (near.length) {
    blocks.push(p("Where relationships from different counts and degrees cluster (confluence zones), nearest first:"));
    blocks.push({ kind: "levels", rows: near.map((z) => ({
      name: `${z.count} relationships`, value: `${fmtPrice(z.low)}–${fmtPrice(z.high)}`, tone: "fib",
      note: `${pct(z.distancePct, 1)} from the close. ${z.levels.slice(0, 3).map((l) => l.label).join("; ")}${z.levels.length > 3 ? "; …" : ""}`,
    })) });
  }
  blocks.push(p("Viridia measures Fibonacci levels only from rule-valid counts. The sources warn that ratios between unrelated moves mean nothing, and a zone's strength is a weighted count of relationships, not a probability."));
  return { title, blocks, sources: ["EWI, Basics (Fibonacci needs a valid count)", "Prechter, Essentials (ratio analysis)", "EWF"] };
}

function alternate(ctx: ExplainContext): Answer {
  const title = "The alternate count";
  const { g, pref, alt } = pick(ctx);
  if (!g || !pref) return noCount(ctx, title);
  if (!g.alternate || !alt) {
    return { title, blocks: [p(g.valid > 1
      ? `All ${g.valid} rule-valid counts at this degree tell the same story as the preferred count (${countName(pref)}), from different starting points. There is no competing reading yet.`
      : "Only one labeling passes the rules at this degree, so there is no alternate.")], sources: ["Viridia rulebook"] };
  }
  const blocks: Block[] = [
    p(`The alternate reads ${ctx.symbol} as ${countName(alt)}, scoring ${g.alternate.score} against the preferred count's ${g.preferred.score}.`),
    pointsList(alt),
    p(`It tells a different story from the preferred count (${countName(pref)}): ${alt.next.direction === pref.next.direction
      ? `both expect the current move to be ${alt.next.direction}, but they disagree about where it sits in the pattern, which changes what follows.`
      : `it expects the current move to be ${alt.next.direction}, the preferred count ${pref.next.direction}.`}`),
  ];
  const lvl = g.preferred.hold ?? g.preferred.reassess;
  if (lvl != null) blocks.push(p(`What would promote it: price crossing the preferred count's level at ${fmtPrice(lvl)}${dist(lvl, ctx.close)}.`));
  blocks.push(p("The sources say two or more valid interpretations are usually acceptable, so the alternate is the backup plan, not a discarded idea."));
  return { title, blocks, sources: ["Prechter, Essentials (alternate counts)"] };
}

function setup(ctx: ExplainContext): Answer {
  const title = "The setup";
  const s = ctx.setups?.[ctx.degree] ?? null;
  if (!s) {
    const why = ctx.setupReasons?.[ctx.degree] ?? "A setup needs an invalidation and a structural target on opposite sides of the reference level, with at least as much reward as risk.";
    return { title, blocks: [p(`The preferred ${DEGREE_LABEL[ctx.degree].toLowerCase()} count doesn't define a setup right now. ${why} Viridia shows nothing rather than a guess.`)], sources: ["Viridia setup method"] };
  }
  return {
    title: `${s.side === "buy" ? "Bullish" : "Bearish"} setup: ${SETUP_LABEL[s.kind]}`,
    blocks: [
      p(SETUP_STORY[s.kind]),
      { kind: "levels", rows: [
        { name: s.status === "active" ? "Reference level (now)" : "Reference level (waiting)", value: entryText(s), note: s.entry.basis },
        { name: "Invalidation", value: fmtPrice(s.stop.price), note: `${s.stop.basis}${dist(s.stop.price, ctx.close)}`, tone: "neg" },
        { name: "Structural target", value: fmtPrice(s.target.price), note: `${s.target.basis}${dist(s.target.price, ctx.close)}`, tone: "pos" },
        { name: "Reward : risk", value: `${s.rr.toFixed(1)} : 1`, note: `The invalidation is ${pct(s.riskPct, 1).replace("+", "")} from the reference level.` },
      ] },
      ...(s.cautions.length ? [{ kind: "list", items: s.cautions.map((c) => ({ text: c })) } as Block] : []),
      p("This restates the wave count as a trade. It is research output, not a recommendation; position size and whether to act are yours."),
    ],
    sources: ["Viridia setup method", "EWI, Basics", "Prechter, Essentials"],
  };
}

/** Wave personality, from the sources (see viridia-wave-knowledge.md, section 3). */
const PERSONALITY: Record<string, { text: string; source: string }> = {
  "1": { text: "The first wave starts while the bad news is still flowing, so it is easily dismissed as another bounce. Many first waves grow out of a slow bottoming period and lose most of their gain in the pullback that follows. Others leave a long, quiet base or a very tight range, and those tend to move quickly.", source: "Frost & Prechter, Elliott Wave Principle; Article" },
  "2": { text: "This is the pullback that tests the new trend. It can hand back most of wave 1, and it often feels as if the old trend has returned. Shrinking volume and smaller daily ranges near its end suggest sellers are running out. It should form three waves, and the count fails if price passes the start of wave 1.", source: "Frost & Prechter, Elliott Wave Principle; Essentials (rule)" },
  "3": { text: "This is normally where the trend is clearest: the largest gains, the heaviest volume and the most stocks taking part. Its middle section is typically the fastest, and breakouts and price gaps cluster there. Because it stands out, it is a useful anchor for the rest of the count. It cannot be the smallest of waves 1, 3 and 5.", source: "Frost & Prechter, Elliott Wave Principle; Essentials (rule)" },
  "4": { text: "This is usually a pause. Price tends to drift sideways, particularly if wave 2 was steep, and the drift sets up the last push. A common stopping area is the fourth wave one size smaller, inside wave 3. In an impulse it must stay clear of the prices wave 1 covered.", source: "Frost & Prechter, Elliott Wave Principle; Essentials" },
  "5": { text: "This is the last push of the sequence. It usually has less behind it than wave 3: fewer stocks taking part, a slower pace and lighter volume, unless it is the stretched wave. Confidence is often high at the same time. That mismatch is a reason to tighten risk here, not to chase.", source: "Frost & Prechter, Elliott Wave Principle; Article" },
  A: { text: "The first leg against the trend is usually read as a routine dip. Its shape is the clue to what follows. Five waves points to a zigzag, so expect B to recover only part of A. Three waves points to a flat or triangle, where B can recover nearly all of A or more.", source: "Frost & Prechter, Elliott Wave Principle" },
  B: { text: "This leg looks like the old trend coming back, but it often rests on a small group of stocks and weak underlying readings. Wave C commonly erases it. In a zigzag it stops before A's starting price; in a flat it gets close to that price or passes it.", source: "Frost & Prechter, Elliott Wave Principle; Essentials" },
  C: { text: "This leg moves with force and takes most stocks with it, ending the hope that A was only a dip. It forms five waves. In a zigzag it is often the same size as A, or 61.8% or 161.8% of it. In an expanded flat, 161.8% of A is typical.", source: "Frost & Prechter, Elliott Wave Principle" },
  D: { text: "This is the fourth leg of a triangle. Volume may pick up, but it is still part of the correction, so a breakout here deserves suspicion. In a contracting triangle it stops before the end of wave B.", source: "Frost & Prechter, Elliott Wave Principle; Essentials" },
  E: { text: "This is the closing leg of a triangle. It can poke through the triangle's edge and look like a breakdown just before price leaves in the direction of the larger trend. A first estimate for that move is the triangle's height at its widest point.", source: "Frost & Prechter, Elliott Wave Principle" },
};

function wave(ctx: ExplainContext): Answer {
  const { g, pref } = pick(ctx);
  if (!g || !pref) return noCount(ctx, "The wave in progress");
  if (pref.complete) {
    const motive = pref.pattern === "impulse" || pref.pattern.endsWith("diagonal");
    return {
      title: "After a finished pattern",
      blocks: [p(motive
        ? "The preferred count is a finished five-wave move. What follows is a correction of it in three waves (or a combination), which often ends near the fourth wave inside the finished move. If wave 5 was the stretched wave, the pullback is often quick and reaches back to the second small wave inside it. If the next bounce has only three waves instead of five, that supports a change of trend."
        : "The preferred count is a finished correction, so the larger trend would normally resume with a new motive wave, starting with the wave 1 behaviour below."),
        ...(motive ? [] : [p(PERSONALITY["1"].text)])],
      sources: ["Prechter, Essentials", "Frost & Prechter, Elliott Wave Principle", "Article"],
    };
  }
  const k = pref.next.label.toUpperCase();
  const w = PERSONALITY[k];
  if (!w) return { title: `Wave ${pref.next.label}`, blocks: [p("The sources don't describe this wave's personality separately.")], sources: [] };
  return { title: `What wave ${pref.next.label} is usually like`, blocks: [p(w.text), p(`Here, the preferred count has wave ${pref.next.label} moving ${pref.next.direction} from ${fmtPrice(pref.points.at(-1)!.price)} (${fmtDate(pref.points.at(-1)!.ts)}).`)], sources: [w.source] };
}

function weekly(ctx: ExplainContext): Answer {
  const title = "Weekly versus daily";
  const d = ctx.glances?.[ctx.degree] ?? ctx.glances?.auto ?? null;
  const w = ctx.weekly ?? null;
  if (!d || !w) {
    return { title, blocks: [p(!w
      ? `There is no rule-valid weekly count for ${ctx.symbol} yet, so the timeframes can't be compared. Weekly counts need more history than daily ones.`
      : `There is no rule-valid daily count for ${ctx.symbol} yet.`)], sources: ["Viridia rulebook"] };
  }
  const say = (x: Glance) => `${PATTERN_LABEL[x.preferred.pattern].toLowerCase()} ${x.preferred.direction}, ${x.preferred.complete ? `complete, next move ${x.preferred.waveDirection}` : `wave ${x.preferred.wave} ${x.preferred.waveDirection}`} (Pattern Confidence ${x.preferred.score}, ${DEGREE_LABEL[x.degree].toLowerCase()} degree)`;
  const agree = d.preferred.waveDirection === w.preferred.waveDirection;
  return {
    title,
    blocks: [
      { kind: "levels", rows: [
        { name: "Weekly", value: w.preferred.waveDirection === "up" ? "Up ↑" : "Down ↓", note: say(w) },
        { name: "Daily", value: d.preferred.waveDirection === "up" ? "Up ↑" : "Down ↓", note: say(d) },
      ] },
      p(agree
        ? `Both timeframes expect the current move to be ${d.preferred.waveDirection}: the daily structure is moving with the larger one.`
        : `They disagree: the weekly count expects ${w.preferred.waveDirection}, the daily ${d.preferred.waveDirection}. That usually means the daily move is a correction inside the larger weekly trend, so daily setups against the weekly direction carry more risk.`),
      p("Each timeframe is counted separately from its own bars. Reconciling the two into one multi-degree count is a later engine phase."),
    ],
    sources: ["Viridia engine (daily and weekly analyses)"],
  };
}

function changed(ctx: ExplainContext): Answer {
  const title = "What changed since the last session";
  const h = ctx.history ?? [];
  if (h.length < 2) {
    return { title, blocks: [p("Viridia started keeping a daily record of each preferred count on September 28, 2026. There isn't a previous day to compare with yet for this security; check back after the next session.")], sources: ["Viridia analysis history"] };
  }
  const [now, prev] = h;
  const label = (x: HistoryPoint) => x.pattern ? `${PATTERN_LABEL[x.pattern as ClientCandidate["pattern"]] ?? x.pattern} ${x.complete ? "complete" : `wave ${x.wave}`} ${x.wave_dir === "up" ? "↑" : "↓"}` : "no count";
  const items: { text: string; tone?: "pos" | "neg" }[] = [];
  if (label(now) !== label(prev)) items.push({ text: `Preferred count: ${label(prev)} → ${label(now)}` });
  if (now.degree !== prev.degree) items.push({ text: `Degree summarized: ${prev.degree ?? "none"} → ${now.degree ?? "none"}` });
  if (now.score !== prev.score && now.score != null && prev.score != null) items.push({ text: `Pattern Confidence: ${prev.score} → ${now.score}`, tone: now.score > prev.score ? "pos" : "neg" });
  if (now.hold !== prev.hold) items.push({ text: `Invalidation level: ${prev.hold != null ? fmtPrice(prev.hold) : "none"} → ${now.hold != null ? fmtPrice(now.hold) : "none"}` });
  if (now.setup_side !== prev.setup_side || now.setup_kind !== prev.setup_kind) {
    const s = (x: HistoryPoint) => x.setup_side ? `${x.setup_side} (${SETUP_LABEL[x.setup_kind as keyof typeof SETUP_LABEL] ?? x.setup_kind})` : "none";
    items.push({ text: `Setup: ${s(prev)} → ${s(now)}` });
  }
  return {
    title,
    blocks: [
      p(`Comparing the analysis of ${fmtDate(now.day)} with ${fmtDate(prev.day)}:`),
      items.length ? { kind: "list", items } : p("Nothing material changed: same preferred count, confidence, invalidation level and setup."),
    ],
    sources: ["Viridia analysis history"],
  };
}

// ------------------------------------------------------------------------------------------ client version

export type Audience = "advisor" | "client";

const CLIENT_NOTE = "This describes a price pattern Viridia measures. It isn't a prediction or a recommendation, and patterns can fail.";

/** Plain-language move description: "rising", "pulling back" and so on, without Elliott terms. */
function plainState(g: Glance["preferred"]): string {
  const up = g.waveDirection === "up";
  const corrective = g.pattern === "zigzag" || g.pattern === "flat" || g.pattern === "triangle";
  if (g.complete) {
    return corrective
      ? `a pullback that looks finished, which usually means the earlier ${up ? "rise" : "decline"} can resume`
      : `a strong ${g.direction === "up" ? "advance" : "decline"} that looks complete, which is often followed by a ${up ? "rebound" : "pullback"}`;
  }
  if (g.pattern === "triangle") return "a sideways, narrowing range that usually resolves with a sharper move";
  if (corrective) return `a temporary ${up ? "bounce" : "pullback"} against the bigger trend`;
  if (g.wave === "3") return `the middle and usually strongest part of a ${up ? "rise" : "decline"}`;
  if (g.wave === "5") return `the late stage of a ${up ? "rise" : "decline"}, when moves often slow down`;
  if (g.wave === "2" || g.wave === "4") return `a pause within a larger ${g.direction === "up" ? "rise" : "decline"}`;
  return `an early stage of a new ${up ? "rise" : "decline"}`;
}

/** A client-ready version of an answer: short, no jargon, framed as a description, easy to copy. */
export function clientAnswer(id: QuestionId, ctx: ExplainContext): Answer {
  const { g } = pick(ctx);
  const sym = ctx.symbol;
  const title = "For a client";
  if (!g) return { title, blocks: [p(`We don't have a clear pattern to describe for ${sym} right now, so there's nothing to add beyond the price itself.`)], sources: [] };
  const pg = g.preferred;
  const level = pg.hold ?? pg.reassess;
  const levelSide = pg.hold != null ? pg.holdSide : pg.reassessSide;
  const levelLine = level != null
    ? `The level we're watching is ${fmtPrice(level)}${dist(level, ctx.close)}: if the price moves ${levelSide} it, this reading no longer holds and we'd reassess.`
    : "There isn't a specific price level that would rule this reading out yet.";
  switch (id) {
    case "why":
    case "wave":
      return { title, blocks: [
        p(`Looking at how ${sym}'s price has moved over recent months, the pattern looks like ${plainState(pg)}.`),
        p(g.closeCall ? "That said, another reading fits almost as well, so we treat this as unsettled." : "Several measurements support this reading over the alternatives, though no pattern is certain."),
        p(levelLine), p(CLIENT_NOTE),
      ], sources: [] };
    case "invalidate":
      return { title, blocks: [p(levelLine), p("Having a level like this defined in advance is how we keep an analysis honest: it tells us when to change our minds."), p(CLIENT_NOTE)], sources: [] };
    case "targets": {
      const t = pg.target;
      return { title, blocks: [
        p(t ? `If the pattern plays out, the next area where the price has historically tended to pause is around ${fmtPrice(t.price)}${dist(t.price, ctx.close)}.` : "The pattern doesn't point to a specific next level right now."),
        p("These areas come from common proportions between past price swings. They are reference points, not forecasts."), p(CLIENT_NOTE),
      ], sources: [] };
    }
    case "alternate":
      return { title, blocks: [
        p(g.alternate ? `There is a second way to read the pattern: ${plainState(g.alternate)}. We keep it in view in case the price moves against the main reading.` : "Right now the readings all point the same way, so there isn't a meaningful second scenario."),
        p(CLIENT_NOTE),
      ], sources: [] };
    case "setup": {
      const s = ctx.setups?.[ctx.degree] ?? null;
      return { title, blocks: [
        p(s ? `The pattern defines a level where this view would be wrong, ${fmtPrice(s.stop.price)}, and a structural target, ${fmtPrice(s.target.price)}. The distance to the target is about ${s.rr.toFixed(1)} times the distance to that level.` : "The pattern doesn't define a clear invalidation level and target right now."),
        p("Whether that matters depends on your goals, time horizon and the role this holding plays in your plan."), p(CLIENT_NOTE),
      ], sources: [] };
    }
    case "weekly": {
      const w = ctx.weekly ?? null;
      return { title, blocks: [
        p(w ? (w.preferred.waveDirection === pg.waveDirection
          ? "The longer-term picture and the shorter-term picture point the same way."
          : "The shorter-term move is going against the longer-term picture, which often means it's a temporary swing inside the bigger trend.")
          : "There isn't enough longer-term history to compare the two views yet."),
        p(CLIENT_NOTE),
      ], sources: [] };
    }
    case "changed":
      return { title, blocks: [p("We compare each day's reading with the one before and flag anything meaningful. Your advisor can walk you through anything that changed."), p(CLIENT_NOTE)], sources: [] };
  }
}

/** Plain text of an answer, for copying into an email or notes. */
export function answerText(a: Answer): string {
  return a.blocks.map((b) => b.kind === "p" ? b.text : b.kind === "list" ? b.items.map((x) => `• ${x.text}`).join("\n") : b.rows.map((r) => `${r.name}: ${r.value} (${r.note})`).join("\n")).join("\n\n");
}
