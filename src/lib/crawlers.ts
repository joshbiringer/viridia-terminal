/**
 * Automated crawlers versus the research pages.
 *
 * Every security page is rendered on request and makes over a dozen database calls, and there are
 * thousands of them. Crawlers walking those pages use up the hosting quota and slow the database for
 * real readers, so they get the landing page and Learn pages only.
 *
 * Matching is on the declared user agent. A crawler that pretends to be a browser is not caught
 * here; that needs a firewall rule at the host.
 */
export const CRAWLER_DISALLOW = [
  "/terminal", "/research", "/scanner", "/setups", "/markets", "/brief", "/ask", "/portfolio", "/brain",
  "/watchlist", "/account", "/onboarding", "/system", "/data-sources", "/analysis/fibonacci",
  "/signin", "/signup", "/api/",
];

const CRAWLER = /(?<!cu)bot\b|(?<!cu)bot[/;_-]|crawl|spider|slurp|headless|phantomjs|puppeteer|playwright|selenium|scrapy|python-requests|python-httpx|aiohttp|go-http-client|facebookexternalhit|meta-externalagent|bytespider|ia_archiver|lighthouse/i;

export function isCrawler(userAgent: string | null): boolean {
  return !!userAgent && CRAWLER.test(userAgent);
}

export function isCrawlerBlocked(path: string): boolean {
  return CRAWLER_DISALLOW.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p || path.startsWith(p + "/")));
}
