import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { pivotsForClient } from "@/lib/analysis/pivots";
import { technicalFor } from "@/lib/analysis/technical";

const SRC = join(__dirname, "../src");
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []);

// Pages that may use engine version constants: the admin page, and lookups that never print them.
const ALLOWED = ["app/(app)/system/page.tsx", "app/(app)/scanner/page.tsx", "app/(app)/setups/page.tsx", "app/api/health/engine/route.ts", "app/api/backtest/[symbol]/route.ts"];

describe("internal details stay internal", () => {
  it("no other page or component uses an engine version constant", () => {
    const bad = [...files(join(SRC, "app")), ...files(join(SRC, "components"))]
      .filter((f) => /\b(ANALYSIS|BACKTEST|RULES|RANK|FIB|SETUP|CANDIDATES|MOMENTUM|CONFLUENCE|PIVOT_ALGORITHM)_VERSION\b/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f)).filter((f) => !ALLOWED.includes(f));
    expect(bad).toEqual([]);
  });
  it("the engine health check and operating statistics ask for an admin", () => {
    expect(readFileSync(join(SRC, "app/api/health/engine/route.ts"), "utf8")).toContain("isAdmin()");
    expect(readFileSync(join(SRC, "app/(app)/data-sources/page.tsx"), "utf8")).toMatch(/own \? own\.rpc\("market_data_status"\)/);
  });
  it("chart data sent to the browser carries no version", () => {
    const bars = Array.from({ length: 200 }, (_, i) => {
      const c = 100 + 10 * Math.sin(i / 9) + i / 10;
      return { ts: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), open: c, high: c + 1, low: c - 1, close: c, volume: 1000 };
    });
    expect(pivotsForClient(bars, "1d")).not.toHaveProperty("version");
    expect(JSON.stringify(technicalFor(bars, "1d"))).not.toMatch(/"version"|-\d+\.\d+\.\d+/);
  });
});
