import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import { isCrawler, isCrawlerBlocked } from "@/lib/crawlers";

describe("crawler protection", () => {
  it("recognizes declared crawlers", () => {
    for (const ua of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      "meta-externalagent/1.1", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/140.0.0.0 Safari/537.36",
    ]) expect(isCrawler(ua), ua).toBe(true);
  });
  it("leaves browsers and the database's own scheduled calls alone", () => {
    for (const ua of [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36",
      "pg_net/0.19.5", null,
    ]) expect(isCrawler(ua), String(ua)).toBe(false);
  });
  it("blocks research pages, not the landing or Learn pages", () => {
    for (const p of ["/terminal", "/terminal/NVDA", "/signup", "/api/ask", "/scanner"]) expect(isCrawlerBlocked(p), p).toBe(true);
    for (const p of ["/", "/robots.txt", "/analysis/learn", "/analysis/rulebook", "/briefing"]) expect(isCrawlerBlocked(p), p).toBe(false);
  });
  it("robots.txt disallows the security pages", () => {
    expect(JSON.stringify(robots())).toContain('"/terminal"');
  });
});
