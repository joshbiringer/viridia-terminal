# Viridia Terminal: Product Rollout Log

Each development cycle ships exactly five phases, in order, and records here what changed, what was verified, what broke, and what comes next. Read this file before starting a cycle.

---

## Cycle 1

**Dates:** 2026-09-25 to 2026-09-28
**Commits:** `116d21a` (Phase 1), `477e797` (Phase 2), `84e7417` (Phases 3–4), `a24a616` (Phase 5)
**Deployed:** production (Vercel, from `main`)

### Starting point (audit)

Viridia already had a disciplined visual base: consistent color tokens, tabular numbers, restrained accents. The research engine was real: security master, daily bars, pivots, rule-validated wave counts, Fibonacci zones. The product around it was not finished:

- **No accounts at all.**
  - The avatar was a hard-coded "V".
  - "Sign in" on the landing page was unclickable text.
  - Watch and Alert buttons were permanently disabled.
- **No retention loop.** There were no watchlists, saved preferences, onboarding or first-run state.
- **No funnel.** Every landing CTA went to `/terminal`, so nothing converted a visitor into an account and nothing was measured.
- **The shell repeated itself.** The top nav duplicated the sidebar. The collapsed sidebar was a blank strip. Eight "Soon" links opened placeholder pages. Symbol pages had four dead tabs and three disabled buttons.
- **App pages used marketing-size headings** (44px display type).
- **Radii drifted:** 9, 10, 12, 14, 16 and 18px were all in use.

### Phase 1: Design system

- **Problem:** Radii and heading scales drifted; controls lacked focus and loading states; recurring patterns such as page headers, empty states and settings rows were rebuilt ad hoc.
- **Objective:** One coherent system that every surface draws from.
- **Implementation:**
  - Tokens:
    - three radii (`--r-sm/md/lg`);
    - one easing curve and two durations (120 and 180ms);
    - an app type scale (`page-title`, `page-desc`, `section-title`, `caption`) alongside the marketing scale.
  - Buttons:
    - focus rings;
    - an `aria-busy` loading spinner that keeps the button's width;
    - a `danger` variant.
  - Inputs: invalid and disabled states.
  - New primitives: `.switch` and `.menu`.
  - Components: `PageHeader`, `EmptyState`, `SettingsRow`/`SettingsSection`.
  - One named icon set (`<Icon name="…">`).
  - Marketing gradient band replaced with a solid brand surface.
  - Every hard-coded radius replaced with a token.
- **Validation:** Typecheck, 20 unit tests, production build; visual check on production.
- **Result:** Every app page now opens with the same compact header, and there are no marketing-size headings inside the Terminal.

### Phase 2: Navigation and terminal shell

- **Problem:** Duplicate navigation, dead-end links, a useless collapsed state, and search that handled tickers only.
- **Objective:** Understand Viridia in seconds; move anywhere from the keyboard.
- **Implementation:**
  - **Sidebar** grouped as Home / Markets / Structure / Research / Personal, with Account, Data Sources and Help at the bottom.
    - Icons on every item, and a real 56px icon rail when collapsed (the `[` key toggles it).
    - Unbuilt sections removed from navigation. Their pages remain reachable from the roadmap.
  - **Top bar:** brand, a wide command search, theme toggle, and account menu.
  - **Account menu:** name and email, then Account, Preferences, Shortcuts, Help and Sign out.
  - **⌘K palette:**
    - lists pages and actions alongside securities: theme, sidebar, sign in and out, and on security pages Ask Viridia, Watch and chart timeframe;
    - results are grouped, with ARIA combobox semantics;
    - a ticker-shaped query ranks securities first.
  - **Theme:** light, dark or system, following the OS, applied before first paint.
  - **Help page** with keyboard shortcuts.
  - **Skeleton loading** for app pages and security pages.
- **Validation:** Build and tests. Live keyboard test of ⌘K found a bug where keystrokes were dropped (fixed in Phase 5).
- **Result:** One navigation model with no dead ends. The palette reaches every page and the common actions.

### Phase 3: Accounts and Account Center

- **Problem:** No authentication or per-user state.
- **Objective:** Real accounts that feel like a real software company's, without inventing billing or limits.
- **Implementation:**
  - **Supabase Auth** with email and password, via `@supabase/ssr`:
    - pages: `/signin`, `/signup`, `/forgot-password`, `/reset-password`;
    - `/auth/callback` handles both PKCE `code` and `token_hash` links;
    - `?next=` redirects are same-site only;
    - Supabase errors are shown in plain language.
  - **`proxy.ts`** (Next 16's replacement for middleware) refreshes sessions and guards `/account`, `/onboarding` and `/watchlist`. Research pages stay public.
  - **Schema** (`0013_accounts.sql`), with row-level security on every table:
    - `profiles` and `user_preferences`, created by a trigger on signup;
    - `watchlists` and `watchlist_items`;
    - `product_events`: anyone can insert, no one can read, event names are a fixed list, no PII;
    - `my_watchlist()` RPC;
    - self-service `delete_my_account()`.
  - **`/account`** sections:
    - **Overview.**
    - **Profile:** name autosaves with "Saved ✓"; email change goes through confirmation.
    - **Plan & Billing:** free beta; no card, invoices or renewal, because none exist.
    - **Usage:** real counts, no invented limits.
    - **Notifications:** choices are stored and clearly marked "not delivered yet".
    - **Security:** change password, sign out other devices; two-factor marked not available.
    - **Preferences:** theme, default timeframe, default wave degree, chart density and landing page. All five are applied in the app.
    - **Data & Privacy:** JSON export and account deletion.
  - `src/lib/plan.ts` is the single source for plan copy. It names no prices or limits.
- **Validation:**
  - Build and 5 new auth tests (open-redirect protection, error mapping).
  - Live: protected routes redirect to sign-in with `next` preserved.
  - The Supabase security advisor flagged the signup trigger function as callable over the API; fixed with `0014`.
- **Result:** Accounts, preferences and the Account Center are live. The only thing left is Supabase's URL setting (see Unresolved).

### Phase 4: Onboarding and activation

- **Problem:** Nothing turned a visitor into an account or a first-time user into a returning one.
- **Objective:** Visitor → account → first analysis → watchlist, in as few steps as possible.
- **Implementation:**
  - **Onboarding** in 3 steps, each changing something real:
    1. Market focus. This drives the suggestions in step 3. An optional first name is asked here too.
    2. Analysis style. This sets the default chart timeframe and wave degree, and the page states the result.
    3. First watchlist. Suggestions are the day's most actively traded names, not a fixed list.

    It ends on the user's first analysis, with a one-time orientation guide.
  - **Watchlist** (`/watchlist`): trend, intermediate swing structure, zone count, 52-week position and dollar volume. Add with inline search, remove in one click, and an empty state that explains what the list is for.
  - **Watch button** on security pages. The toggle is optimistic. Signed-out visitors go to signup and are returned to the same security afterwards.
  - **Home first-run panel** for visitors and signed-in users with no watchlist.
  - **Security pages:** four dead tabs and the disabled Alert and Compare buttons removed.
  - **Landing page:** working Sign in; "Start free" is the primary CTA, with "Explore the Terminal" (no account needed) as secondary; pricing copy is honest about the beta.
  - **Funnel events:** `landing_view`, `signup_started`, `signup_completed`, `signin_completed`, `onboarding_started`, `onboarding_completed`, `ticker_searched`, `analysis_viewed`, `watchlist_created`, `watchlist_item_added`.
- **Validation:** Build and tests. Live: signed-out Watch leads to `/signup?next=/terminal/NVDA`; signup and onboarding routes render.
- **Result:** The whole activation path exists end to end. The signed-in flow has not been run on production (see Unresolved).

### Phase 5: Polish, QA, conversion review

**QA performed on production** (built-in browser; 1440, 1280 and 375px; light and dark):
- Home, security page (NVDA), Fibonacci, signup, and protected-route redirects.
- ⌘K driven from the keyboard.
- Console errors: none. Horizontal overflow at 375px: none.
- Funnel events verified in `product_events` after live visits: `landing_view`, `signup_started`, `ticker_searched`, `analysis_viewed`. All were recorded anonymously, as designed.
- After the fixes deployed: ⌘K → "nvda" → Enter opens `/terminal/NVDA` from the keyboard alone.

**Bugs found and fixed (`a24a616`):**
- The palette dropped keystrokes typed right after ⌘K, because the input took focus 10ms late.
- The mobile top bar squeezed the search box into an unusable sliver. Below 640px it is now an icon.
- Home showed three search entry points at once. The header button was removed.
- The chart kept two disabled "planned" overlay toggles. Removed.
- Fibonacci zone ranges wrapped onto two lines. Fixed.
- Menus faded in from fully transparent, so a stalled animation could hide them. They now start at 60% opacity.

**Vibe-code check:**

| Item | Status |
|---|---|
| Hard-coded avatar | Removed |
| Dead tabs and buttons | Removed |
| Marketing-size headings in the app | Removed |
| Gradient band | Removed |
| Inconsistent radii | Removed |
| Fake plans, prices, usage limits, notifications | None exist |
| Emoji icons, glassmorphism, purple AI gradients | Not present |

### Files modified

**App routes**
- `src/app/(app)/`: `layout.tsx`, `loading.tsx`, `help/`, `watchlist/`, `account/*` (9 files).
- Updated pages: `terminal/page.tsx`, `terminal/[symbol]/page.tsx` + `loading.tsx`, `markets/*`, `research`, `scanner`, `data-sources`, `analysis/fibonacci`, `analysis/rulebook`, `[...slug]`.
- `src/app/(auth)/*`, `src/app/(onboarding)/*`, `src/app/auth/callback/route.ts`.
- `src/app/(marketing)/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/proxy.ts`.

**Components**
- New: `AccountMenu`, `FirstRun`, `SecuritySearch`, `TrackEvent`, `ViewerProvider`, `WatchButton`, `WatchlistView`, `WelcomeGuide`.
- New folders: `account/*` (6 files), `auth/AuthForm`, `onboarding/Onboarding`, `ui/*` (3 files).
- Updated: `CommandPalette`, `TerminalSidebar`, `TopNav`, `Icon`, `PriceChart`, `WaveCounts`, `AskViridiaPanel`, `MarketStrip`, `marketing/HeroTerminalMock`.

**Libraries**
- New: `auth.ts`, `plan.ts`, `theme.ts`, `track.ts`, `watchlist.ts`, `supabase/client.ts`, `supabase/server.ts`.
- Updated: `nav.ts`.

**Database:** `supabase/migrations/0013_accounts.sql` (includes the `0014` revoke).

**Tests and config:** `tests/auth.test.ts`, `vitest.config.ts`, `package.json` (`@supabase/ssr`, `vite`).

### Tests

- **TypeScript:** clean.
- **Unit tests:** 25 passing (engine 20, auth 5).
- **Production build:** clean.
- **Lint:** no ESLint config exists in the repo (see tech debt).
- **Integration and E2E:** none exist yet.
- **Browser QA:** listed under Phase 5.
- **Supabase security advisor:** run after the migration. One real finding, fixed.

### Unresolved

1. **Signup confirmation emails and password-reset links point to the wrong address.** Supabase's Site URL and redirect allow-list haven't been set to the production domain yet, so those email links fall back to the default address. It needs a dashboard change, and the browser was not signed in to Supabase.
   - Set Site URL: `https://viridia-terminal-ten.vercel.app`
   - Add redirect URL: `https://viridia-terminal-ten.vercel.app/**`
2. **Public signups need custom SMTP.** Supabase's built-in email service only delivers to the project's own team members. Either:
   - configure custom SMTP (for example Resend or Postmark), or
   - turn off "Confirm email" (a security and product decision for Josh).
3. **The signed-in flow was not exercised on production.** Onboarding, the Account Center, Watchlist, preference saving and account deletion are type-checked and built. Creating an account on a production site is outside what the QA agent may do, so the first real signup should be Josh's own.
4. **Google sign-in** needs OAuth credentials created in Google Cloud and added to Supabase.
5. **Two-factor authentication** is marked "Not available yet". Supabase supports TOTP, so it is a straightforward next step.
6. **Alerts don't exist.** Notification preferences are stored, but nothing is sent.

### UX observations

- The Terminal is useful signed-out, which is right for credibility. The account's value (watchlists, defaults) is now visible at the moment of need: the Watch button and the first-run panel.
- The sidebar at 1440px is calm and scannable. With 11 items, there's room to add Alerts and Portfolio when they ship without crowding.
- The security page is the strongest surface, but its right column is long. A condensed "Structure at a glance" header (preferred count, invalidation, nearest zone) would deliver the core insight above the fold. That requires Phase 7 ranking.
- Tables on Fibonacci and Scanner wrap long names and degrees at 1280px. Column priorities need tuning.

### Conversion observations

- **Hypothesis:** letting visitors use the Terminal without an account, while asking for signup at the moment of intent (Watch), converts better than a gate.
  - Metric: `analysis_viewed` → `signup_started` rate, and `signup_completed` / `landing_view`.
  - The events are now recorded. No baseline exists yet.
- The landing page leads with "Start free" and says "No card required" twice. There are no paid plans to upsell, so no upgrade prompts were added. Adding them now would advertise features that don't exist.
- The biggest remaining conversion risk is unresolved item 1: a visitor who signs up today may never get a working confirmation email.

### Technical debt

- **No ESLint config or CI.** GitHub → Vercel builds are the only gate. Add `eslint.config.mjs` (next/core-web-vitals) and a GitHub Action running typecheck, tests and build.
- **No E2E tests.** Add Playwright tests for sign-in → onboarding → watchlist against a Supabase branch database.
- **The repo doesn't hold the whole backend.** Only migrations 0011–0013 are in it. Earlier migrations and the `sync-security-master` and `market-data-worker` function sources live only in Supabase. Pull them into the repo.
- **Deploying Edge Functions means re-sending every engine file by hand.** A GitHub Action with a Supabase access token would automate it, at the cost of one secret entered once.
- **Many public `SECURITY DEFINER` market-data RPCs.** Intentional public reads, but they should be reviewed and documented.
- **Database size:** about 366 MB of the 500 MB free tier, mostly price bars. Needs a retention or plan decision.
- **The app layout reads cookies**, which makes every app page dynamic. That is acceptable today but blocks static caching of public research pages.

### Recommended Cycle 2 phases

1. **Wave ranking and "Structure at a glance".** Engine Phase 7:
   - rank rule-valid counts by guideline evidence, including volume personality (see the private wave-knowledge notes);
   - show the preferred count, the alternate, the invalidation level and the nearest zone at the top of every security page.

   This is the product's core insight and its biggest remaining gap.
2. **Alerts.** Zone reached, invalidation triggered and target reached, for watchlist securities, delivered by email. The notification preferences already exist, so this closes the retention loop.
3. **Auth hardening and trust.** Custom SMTP, Google sign-in, two-factor authentication, and E2E tests of the whole signed-in path. It needs Josh's credentials for SMTP and Google.
4. **Scanner 2.0.** Structure filters (potential wave 3 or 5, ABC completion, near a zone, near invalidation), built on the cached candidates and zones, with saved scans for signed-in users.
5. **Engineering foundation.** ESLint and CI, Playwright, all migrations and Edge Functions in the repo, automated function deploys, and a database size plan.

---

## Cycle 2

**Date:** 2026-09-28
**Commits:** `e075f77` (Phases 1–2), `0e0b7f3` (Phase 3), `c27769e` (Phases 4–5)
**Deployed:** production. Migrations 0014, 0015 (+0015b, 0015c).

Recorded after the fact at the start of Cycle 3; the commit messages are the primary record.

1. **Pattern Confidence ranking (rank-1.0.0).** Rule-valid counts ranked by guideline evidence plus wave-personality checks (wave 3 speed and volume, wave 5 volume, alternation in time, start at the prior extreme). The worker sends volume and stores a preferred/alternate summary as scanner columns.
2. **Structure at a glance.** The preferred and alternate counts, invalidation, target and nearest zone at the top of every security page. Also: a shared degree state, the count overlay with its invalidation line on the daily chart, and an engine parity health check (`/api/health/engine`).
3. **Scanner 2.0.** Structure presets (wave 3, 5 or C in progress; correction or five waves complete; near a zone; near invalidation), direction and confidence filters, and a Wave structure column view. `scan_securities` became dynamic SQL (1.8 s down to 0.1 s).
4. **Structure-first home.** Wave structure today, and the highest-confidence structures.
5. **ESLint and CI.** A GitHub Actions workflow for typecheck, lint, tests and build.

Alerts and auth hardening were deferred: Josh asked to focus on the research terminal and leave accounts as they are.

---

## Cycle 3

**Date:** 2026-09-28
**Focus:** The research terminal, per Josh: "skip the account information part for now, focus on building the website." Accounts are left working as they are.
**Commits:**

| Commit | Phase |
|---|---|
| `38749c9` | 1 |
| `f864a4e` | 2 |
| `ef83ebe` | 3 |
| `3a8ce0b` | 4 |
| (this commit) | 5 |

**Deployed:**
- production (Vercel);
- analysis-worker v9;
- migrations 0016 and 0017.

### Audit at the start

- The AAPL page showed "Close call. The top two counts are within 0 points." Its preferred and alternate were the same story: a running flat down, complete, from two different starts. Many counts tied at 71.
- The glance ignored the move since the count's last pivot. For example, a "correction complete, next move up" had already rallied 15%.
- A finished pattern showed "Invalidation: None yet" with no level to watch.
- Ask Viridia was a stub that still said "ranking arrives in Phase 7" and had a disabled input.
- There were no buy or sell signals, even though this is the project's stated goal.
- Provider symbols repeated four times on the Details card.

### Phase 1: Sharper count ranking (rank-1.1.0)

Two new evidence checks, both from Essentials:
- **Alternate waves in Fibonacci ratio**, within 5%: wave 5 to wave 1, C to A, or triangle legs at 61.8%. Essentials calls these relationships more reliable than adjacent ones.
- **Running flats are rare**, so a running flat now counts against the count.

The alternate is now the best-ranked count that tells a different story, meaning a different pattern family, wave or direction. If every count tells the same story, the card says so.

The glance gained three things:
- a **Reassess** level for finished patterns: the pattern's end, beyond which its last wave is still extending;
- the move since the count's last pivot, and whether it is going the way the count expects;
- how many of the rule-valid counts agree on direction.

### Phase 2: Wave setups (buy and sell signals, setup-1.0.1)

A setup restates the preferred count as a trade.

**Kinds**
- **Active now:** wave 3, wave 5 or wave C under way; a correction complete; five waves complete. Entry is the close.
- **Waiting for entry:** a wave 2 pullback (entry at 61.8%), a wave 4 pullback (38.2%) or a zigzag wave B bounce (61.8%). Pullbacks are for impulses only. The entry widens to a confluence zone when one contains it.

**Levels**
- **Stop:** a hard-rule level, or the end of a finished pattern (labeled as not a rule).
- **Target:** the count's own Fibonacci relationship.

**Gates.** There is no setup when:
- the count defines no stop or target;
- the stop or target lies on the wrong side of the entry;
- price has already crossed the stop or reached the target;
- a waiting entry has already been passed;
- reward:risk is below 1:1.

The card says which of these applies in plain language.

**Cautions** appear for:
- wave 5 (late in the trend; the Article's "reduce risk");
- counter-trend trades;
- close calls.

**Where it shows**
- a Wave setup card on each security page;
- a new **Setups** screen (`/setups`) filtered by side, status, kind, R:R, confidence, liquidity and weekly alignment.

Everything is labeled as research output, not a recommendation.

**QA fix.** The first live data (setup-1.0.0) showed setups with 70–98% risk and R:R below 0.5, where wave C or 5 was nearly finished. It also showed a diagonal wave 4 "pullback" with R:R 22.9 that projected wave 5 = wave 1, which a contracting diagonal forbids. Both were fixed in setup-1.0.1.

### Phase 3: Ask Viridia answers from the engine

Deterministic answers, built only from the engine's results and the source material:
- why this count is preferred (points, rule tally, checks met and not met);
- what invalidates it;
- the Fibonacci targets and nearest zones;
- the alternate, and what would promote it;
- the setup;
- what the wave in progress is usually like (wave personality from the Article and Essentials, cited);
- weekly versus daily;
- what changed since the last session.

Typed questions route to these. Anything else gets a plain statement of what it can answer. Answers follow the page's degree.

### Phase 4: Weekly alignment and daily history

- `analysis_history` records one row per security per session: the preferred daily count, score, level and setup. It is written by a trigger, seeded today and pruned at 180 days.
- The glance card shows the weekly count and whether it points the same way.
- Setups can be filtered to those with or against the weekly count.

### Phase 5: QA, data fixes, roadmap

- Provider symbols are deduplicated.
- Roadmap statuses on Data Sources are updated (ranking, overlays, scanner and setups are live; backtesting is next).
- Stale "Phase 7" text is removed from the rulebook.
- The analysis worker now runs every 2 minutes instead of 5, so the full recompute takes hours rather than a day.

### Files

**New**
- `supabase/functions/_shared/engine/setup.ts`
- `src/lib/analysis/explain.ts`, `setups.ts`, `setup-scan.ts`
- `src/components/analysis/SetupCard.tsx`, `SideChip.tsx`
- `src/app/(app)/setups/page.tsx`
- `supabase/migrations/0016_setups.sql`, `0017_history_alignment.sql`
- `tests/setup.test.ts`, `tests/explain.test.ts`

**Changed**
- Engine: `rank.ts`, `glance.ts`, `candidates.ts`, `analyze.ts`, `version.ts`
- Worker: `analysis-worker/index.ts`
- Components: `AskViridiaPanel.tsx`, `StructureGlance.tsx`, `WaveCounts.tsx`
- `src/lib/analysis/{candidates,server}.ts`
- Symbol, data-sources and rulebook pages
- `src/lib/nav.ts`, `Icon.tsx`, `vitest.config.ts`, `package.json` (`bundle:worker`), `.gitignore`

### Tests

- **Automated:** 51 unit tests pass (35 before). TypeScript, lint (0 errors) and the production build pass.
- **Live on production**, checked on NVDA and `/setups`:
  - no console errors;
  - no horizontal overflow at 375px;
  - the glance shows the reassess level, the move since the pivot, agreement and the weekly direction;
  - the setup card reads SELL, correction complete, R:R 3.5, 4.3% risk;
  - Ask Viridia's weekly, invalidation and what-changed answers render;
  - `/setups` lists 222+ setups while the recompute runs.
- **Engine parity:** `/api/health/engine` shows the worker's stored result and the app's live computation match (candidates and zones) at `…+rank-1.1.0+setup-1.0.1`.

### Unresolved

- **Recompute in progress.** At the time of writing, about 975 of 4,031 daily analyses were on the new engine, most-traded first. Setups and structure filters fill in as it runs.
- **Worker deploys are manual.** The analysis worker is deployed as a bundle (`npm run bundle:worker`) through the Supabase connector. It needs a Supabase access token in GitHub secrets to deploy from CI.
- **Database size:** 425 MB of 500 MB. The history adds about 0.5 MB a day. `price_bars` (302 MB) needs a retention decision soon.
- **"What changed" has no previous day yet.** It starts working after the next session.
- **Weekly and daily are counted independently.** Multi-degree reconciliation is a later engine phase.
- **Setups are not backtested.** The R:R and confidence gates are geometric, not proven profitable.
- Carried over from Cycle 1: Supabase Site URL and SMTP, and the untested signed-in flow on production.

### Recommended Cycle 4 phases

1. **Backtesting framework.** Replay setups and the preferred count's calls historically, with no look-ahead, to measure hit rate by setup kind. This is needed before anyone trusts the signals.
2. **Setup chart overlay.** Draw the entry, stop and target on the price chart, with the alternate count's path.
3. **Multi-degree reconciliation.** Check that waves 2 and 4 subdivide into threes at the lower degree, and reconcile weekly and daily counts into one.
4. **Database plan.** Retention for price bars, and CI deploys for the worker.
5. **Alerts for watchlists,** when accounts come back into scope: setup triggered, stop hit, target reached.

---

## Cycle 4

**Date:** 2026-09-28
**Direction:** Josh's positioning directive, saved as `docs/viridia-positioning.md`. Viridia becomes the intelligence terminal for advisors, RIAs and asset managers: "from market signal to client conversation." Every cycle from here should read it.

**Commits**

| Phase | Commits |
|---|---|
| 1 | `16cca3e`, `02e76d0` |
| 2 | `7c259e3` |
| 3 | `a31fab0`, `cf8c0df` (QA fix) |
| 4 | `783a5b3` |
| 5 | `842fe88`, `aefa2da`, this commit |

**Migrations:** 0018, 0018b, 0019, 0019b, 0020.

### Choosing the phases

The directive describes six stages. This cycle took the parts that are buildable now with data Viridia actually has:
- **Stage 1**, the research terminal: made trustworthy with a backtest, and given context through Signals.
- **Stage 2**, portfolio intelligence: Portfolio X-Ray.
- **The four questions** ("What changed? Why does it matter? Where should I look? How do I communicate it?"): the Brief and "Explain to client".

Client households, meetings, CRM, IC workspace and model portfolios need data sources and integrations that don't exist yet. They are labeled "Planned" on the landing page, not mocked.

### Phase 1: Setup track record (backtest-1.0.0)

**Engine** (`backtest.ts`)
- At every fifth session after the first 250, the full engine runs on the bars up to that day only. The setup it would have shown is then followed for 60 sessions.
- The first of stop or target decides the outcome. When one bar touches both, it counts as a stop.
- Other outcomes:
  - **Expired:** marked to the close at the end of the window.
  - **Missed:** a waiting entry that never filled.
  - **Pending:** the window isn't over yet, so it's left out of the stats.
- Results are in R (multiples of the initial risk).
- A test proves there's no look-ahead: changing prices after the last signal doesn't change any signal.

**Where it runs.** `/api/backtest/[symbol]` runs on Vercel. Postgres calls it through pg_net once a minute, 15 securities in flight (`backtest_tick`), and stores the trials. Two reasons for this design:
- It keeps a heavy replay off the analysis worker's edge-function CPU budget.
- It deploys with every push, without a manual bundle.

**Where it shows**
- The Track Record page, by kind and side, with confidence and R:R filters.
- A track-record line on the setup card.
- A "history" tag beside every setup on the Brief and the Setups screen.

### Phase 2: Viridia Signals

A context row on each security page instead of a rating:
- **Structure:** preferred count direction, weekly agreement, close calls.
- **Trend:** 50/200-day.
- **Momentum:** 3-month return and its lead over SPY.
- **Risk:** volatility regime, 1-year drawdown, beta, nearness to the count's level.
- **Fundamentals and Valuation:** marked "Not available yet".

The row ends with that security's own replayed setup history. A shared `stats.ts` module holds returns, volatility, drawdown, beta and correlation.

### Phase 3: Portfolio X-Ray

**Input:** paste or upload holdings. It accepts CSV with headers, plain lines, quoted dollar amounts, total or per-share cost, and US or ISO dates. Duplicates are combined.

**Output**
- value, concentration (largest, top 5, effective holdings, flags over 10% and 20%) and asset mix;
- beta, volatility, drawdown and 3-month return, from today's weights applied to past returns;
- the most correlated pairs;
- unrealized gains and losses, with holding periods;
- each holding's wave structure, weekly agreement and setup.

Holdings are processed per request and never stored.

Not yet available, and stated on the page: sector, factor and geographic exposure, ETF look-through, and income. The security master has no sector data.

**QA fix.** The API's 1,000-row cap truncated daily closes for portfolios with more than a few holdings, so beta, volatility and correlations came back empty. `closes_for` now returns one row per symbol, fetched 8 symbols per call in parallel, inside the 3-second anonymous statement limit.

### Phase 4: Viridia Brief and Explain to client

**The Brief (home page)**
- a greeting by name;
- markets;
- **What changed**, comparing each security's last two recorded sessions, same engine version only:
  - count flips and a count moving on;
  - setups that are new or no longer apply;
  - confidence moves of 10 or more;
  - market-wide over $25M a day, plus your watchlist;
- biggest gains and declines;
- setups to review, each with its kind's history.

**Explain to client:** a toggle in Ask Viridia that rewrites each answer in plain language:
- no Elliott terms;
- the level that would change the view;
- a not-a-recommendation note;
- a Copy button.

### Phase 5: Positioning and QA

**Landing page**
- Hero: "From market signal to client conversation."
- Four outcomes, each linked to a live feature.
- The six modules with honest status: Research and Markets live; Portfolio and AI partly live; Advisor and Enterprise planned.
- The live scanner now shows wave structure.
- Disclosures now cover the track record.
- Roadmap updated.

**Kept on purpose.** The CTA stays "Start free", not the directive's "Request access". The beta is open, so "Request access" would imply a gate that doesn't exist. Switch it when access is actually gated.

### Tests

- **Automated:** 64 unit tests (51 before). New suites cover the backtest (including no look-ahead), stats and Signals, X-Ray parsing and measures, and Explain to client (no jargon, the disclaimer always present). TypeScript, lint (0 errors) and the build pass.
- **Live on production**
  - The backtest route: MSFT returns 6 trials in 1.4 s, and the pg_net pipeline is storing results.
  - X-Ray on a 7-holding example returns in 2.4 s:
    - beta 1.27;
    - QQQ and VGT correlated at 0.96 (this surfaces the fund overlap even without look-through);
    - tax lots computed.
  - The Brief, Track Record and landing page render.
  - No horizontal overflow at 375px.

### Findings to act on

- **Early track record (442 resolved, 120 of 4,000 securities replayed): 20% reached the target first, averaging −0.01R.**
- "Correction complete, sell" is the weakest kind so far: 4% hit, −0.44R across 68 cases. Several of the highest-confidence setups on the Brief today are that kind.
- The replay window is the past year (a rising market), so sell setups are disadvantaged. The sample is still small.
- **Do not tune on this yet.** Wait for the full universe, then consider gating or down-ranking kinds with a negative average result. The history tags already make this visible to users.

### Unresolved

- **The replay is running.** 120 of 4,000 securities were done at the time of writing; the rest takes about 4.5 hours.
- **What changed has no previous session yet.** It fills in from the next session.
- **Stored history is only about 500 daily bars,** so each security's replay window is about one year. A longer history would give a sturdier track record, but it needs database space: 425 MB of 500 MB.
- **No sector or fundamentals data,** which blocks the Signals fundamentals and valuation dimensions and X-Ray sector exposure. SEC data (SIC codes and XBRL company facts) is free and is the likely source.
- Carried over: manual worker deploys, Supabase auth URL and SMTP, database size.

### Recommended Cycle 5 phases

1. **Fundamentals from SEC data.** SIC sector and XBRL company facts (revenue, earnings, margins). This unlocks the Signals fundamentals dimension, X-Ray sector exposure and valuation context.
2. **Setup quality from the track record.** Once the full universe has replayed, rank setups by their kind's history and confidence together, and gate kinds with negative expectancy. Report out-of-sample by splitting by date.
3. **Saved portfolios and models.** Store X-Ray portfolios for signed-in users, set target weights, and flag drift (Stage 2).
4. **Meeting prep, first version.** For a saved portfolio: since last review, holdings with changes, concentration and tax items, talking points and a client version. Everything is built from X-Ray and the Brief, with no invented client data.
5. **Database plan.** Price-bar retention or a plan upgrade, so the history and replay window can grow.

## Mission Control (September 28–29, 2026)

`/terminal` was rebuilt from the Brief into **Mission Control**, following the "what happened, what matters to me, what should I investigate next" critique.

### What shipped

- **Header band.**
  - The globe is compacted into a header band: greeting, "what changed through Friday's close", world sessions and Prepare My Day.
- **Today strip.**
  - Four cells: Market, Research, Portfolio, Clients and calendar.
  - Portfolio, clients and calendars say "not connected" instead of showing placeholders.
- **Ask Viridia command line.**
  - Suggested prompts: explain today's market, find improving structures, compare two tickers, show watchlist changes.
  - A single ticker opens the drawer.
  - Routing is deterministic and every answer is built from stored data. It does not forecast.
- **Market Pulse.**
  - Equities (SPY, QQQ, IWM, DIA), Rates (SHY, IEF, TLT) and Macro (UUP, GLD, USO, IBIT).
  - A 1D / 1W / 1M switch, 30-session sparklines and trend dots.
  - The ETF-proxy disclosure sits in an info tooltip.
- **Market regime.**
  - Uptrend / mixed / downtrend bar, the share above the 50-day average, and 52-week highs versus lows.
  - A generated reading that flags narrow participation.
- **What Changed.** 5–8 developments across the index tape, rates, the largest macro move, breadth, watchlist and market structure changes, and the biggest liquid movers.
- **Market scanner tiles.** Strong structure, near a Fib zone, near a 52-week high, wave 3, correction complete and near invalidation. Each opens the scanner filtered.
- **Setups table.** A compact table of the highest-confidence setups.
- **Right rail.**
  - Watchlist, or the most traded names when signed out: price, day, trend, wave, setup and latest structure event.
  - A portfolio slot (Run X-Ray).
  - Calendar and alerts, marked not connected.
- **Security drawer.**
  - Opens from any ticker on the page and shows price, 1W/1M, trend, daily and weekly count, confidence, invalidation, nearest Fibonacci zone, setup and latest history.
  - Buttons: Open research, Ask Viridia (which opens the panel on the security page) and Watch.
- **Prepare My Day.** A compiled brief (markets, regime, what changed, watchlist, setups, world sessions, not-connected items) with Copy and Print.
- **Moves and navigation.**
  - Most active moved to Markets.
  - The sidebar is regrouped as Terminal, Research, Markets, Scanner, Portfolio and Workspace. There are no dead links.
- **Data layer.**
  - `market_pulse` and `security_preview` RPCs (migration 0021) and `/api/preview/[symbol]`.
  - Market-wide data cached for 5 minutes; the last good copy is kept if a reload fails.

### Incident: database throttled (September 29, morning)

- **Symptoms.**
  - From about 10:00 UTC, pg_cron logged "job startup timeout" on most runs.
  - Reads of cached pages took seconds; breadth took 32 s.
  - The site rendered empty or stalled.
- **Cause.** The backtest replay (15 requests every minute) on top of the morning data and analysis work exhausted the small instance's resources.
- **Action.**
  - The backtest was slowed, then paused (`viridia-backtest` is inactive). It had replayed 2,389 securities.
  - Mission Control now caches market-wide data and shows a notice instead of blank panels.
- **To do.**
  - Resume the backtest off-hours at a low rate: every 3 minutes, 6 requests.
  - Consider a larger Supabase compute size, which is a billing decision.

### Incident follow-up (September 29, 13:40–14:30 UTC)

- **State.** Even with the backtest paused, the database stayed throttled. The pulse query took 70 s (normally 0.3 s) and connections timed out. The market-data and analysis workers were failing with 500s and retrying.
- **Action.**
  - Paused `kestrel-market-data-worker`, `viridia-analysis-worker` and `viridia-snapshot-refresh`.
  - Snapshot refresh moved from every 15 minutes to hourly (`10 * * * *`).
  - A one-off job, `viridia-resume-workers`, re-enables all three at 20:30 UTC (4:30 p.m. ET) and then removes itself.
  - Within about 30 minutes the pulse query was back to 0.4 s and Mission Control loaded again.
- **Effect.** Prices on the site stay at Friday, September 25 until the workers resume. Monday's and Tuesday's bars are fetched after 20:30 UTC.

### Not built (no data source, or later)

- Economic and earnings calendars, clients and meetings, alerts, unusual-volume and trend-change tiles, customizable layouts, and advisor versus asset-manager workspace presets.

## Cycle 5 (September 29, 2026)

**Commits:** `3bfd657`, `76f59fe`, `34ed97d`, `e3e2ae2`, `19e1bcb`, `1d83bf8`, `4f7c92c`, and this one.
**Migrations:** 0022, 0024 and 0025 are applied. 0023 is parked in `supabase/pending/`.

### Phase 1: Database headroom (0022)

- **Weekly counts recompute only when a week completes** (the Friday session). A seven-day catch-all covers holiday Fridays. Daily counts still recompute every session. This roughly halves the nightly analysis reads and writes that throttled the instance.
- **Daily history is capped at the latest 520 sessions per security** (`prune_price_bars`, weekdays 07:37 UTC). That is more than the analysis window and the replay need. Nothing is deleted yet, since the most any security has is about 505. The cap keeps `price_bars` (302 MB of the 432 MB) from outgrowing the free plan's 500 MB. Hourly bars older than 180 days are dropped.
- **Still a decision for Josh:** a paid Supabase plan with more IO. The free instance has now throttled twice.

### Phase 2: Fundamentals from SEC EDGAR (built, parked)

**What's built**
- `/api/sec/frames` compacts XBRL frames for revenue (three tags), net income, operating income, gross profit and shares outstanding.
- `/api/sec/sic` fetches each company's SIC code.
- A pg_net job queue (`sec_tick`) stores the results.
- An SIC-to-sector map, `get_fundamentals`, and `sector_medians` (P/E, P/S, operating margin, growth).
- Signals **Fundamentals** (growth and profitability) and **Valuation** (P/E or P/S against the sector median; multi-class companies are skipped instead of mispriced).
- A Portfolio X-Ray sector-exposure card.

**Blocked:** SEC returned 403 to every request. SEC requires a real contact email in the User-Agent, and a placeholder was used. Josh chose to skip this for now.
- `FUNDAMENTALS_LIVE = false`, so Signals show "Not loaded yet".
- X-Ray hides sector exposure until sectors exist.

**To enable:**
1. Set `SEC_UA` in `src/lib/fundamentals/sec.ts` to a real contact.
2. Deploy, and check that `/api/sec/frames?tag=NetIncomeLoss&period=CY2025` returns rows.
3. Move `supabase/pending/0023_fundamentals.sql` back to `migrations` and apply it. It seeds about 155 jobs, which take roughly an hour at 3 a minute.
4. Set `FUNDAMENTALS_LIVE = true`.

### Phase 3: Setup quality from the track record (0024)

**How grades work**
- Each kind and side is graded from its replayed trials, split at the median trial date (Feb 24, 2026), so each half tests the other out of sample.
- **Positive:** at least +0.05R overall and above zero in both halves.
- **Negative:** at most −0.05R overall and below zero in both halves.
- **Mixed:** anything else.
- **Little history:** under 100 resolved cases, or under 40 in either half.

**Result** (9,709 resolved trials, 2,389 securities replayed so far)
- Positive: every buy kind except Correction complete. Wave C buy is +0.19R, and +0.18 / +0.19 in the two halves.
- Mixed: Correction complete buy, Wave 3 sell.
- Negative: Correction complete sell (−0.29R), Five waves complete sell, Wave C sell.
- Little history: Wave 4 pullback sell, Wave 5 sell.
- Sells were weak in both halves. The replay year was mostly a rising market, and the page says so.

**Where it's used**
- **Setups:**
  - The default order is the kind's replayed average, then confidence.
  - A "No negative records" filter.
  - A grade chip beside each setup's history.
- **Mission Control:** "Setups to review" leaves negative kinds out.
- **Track Record:** an out-of-sample table.
- **Setup card:** says when a kind lost or made money in both halves.
- The grades refresh daily at 07:47 UTC.

### Phase 4: Saved portfolios and targets (0025)

- `portfolios` table:
  - owner-only row-level security, checked with a simulated second user;
  - up to 25 portfolios per user;
  - raw holdings text, targets as fractions, and the last review snapshot.
- **X-Ray:** save, load, save as and delete (delete needs a second click to confirm). A target-weight editor flags drift of 3 or more points.
- The copy now says nothing is stored unless a signed-in user saves it.
- **Mission Control:** saved portfolios appear in the rail and the Today strip, with X-Ray and Prep links.

### Phase 5: Meeting prep

`/portfolio/review?id=` covers:
- since the last review: value, holdings added and removed, weight moves, and count direction flips;
- concentration and drift;
- risk and correlation;
- tax items: loss candidates, and gains 300–365 days old that are close to long-term.

**Talking points** come in two versions:
- **Advisor**, which keeps the wave-structure terms.
- **Client**, with no Elliott terms and a not-a-recommendation note. A test enforces both.

Copy, Print, and **Mark as reviewed**, which stores the snapshot the next prep compares against. No client names, meetings or account data are invented.

### Tests

- 82 unit tests (74 before). New suites cover fundamentals, drift, meeting prep and Mission Control routing.
- TypeScript, lint (0 errors) and the build pass.
- Live: Track Record, Setups and the security page render with grades, and Signals show "Not loaded yet".
- Saved portfolios and meeting prep need a signed-in session. They were checked with row-level-security SQL and unit tests, not clicked through live.

### Recommended next

1. Decide on the SEC contact email, which turns on fundamentals. After that, the Supabase plan.
2. Resume the backtest off-hours at a low rate to finish the last ~1,600 securities, then recheck the grades.
3. Condition setup grades on market regime (breadth at the time of the signal), so sells are judged fairly outside a rising year.
4. Earnings and economic calendars need a data source. They are the largest remaining gap on Mission Control.

## Product sprint: expose the engine (September 29, 2026)

The brief asked the product to show the sophistication the engine already has. One deviation: the brief assumed interpretations were unranked. They aren't: Pattern Confidence ranking and the backtested track record are live. Candidates are therefore labeled "Ranked by Pattern Confidence", the top five show first, and the rest sit behind "View all".

**Migrations:** 0026–0032.

### Reliability (priority 0)

**Charts**
- `fetchJson` handles timeouts and retries on network errors, 5xx responses and non-JSON bodies. A non-JSON body is the "Unexpected token <" failure.
- It validates the shape of the response and falls back to the last good copy in session storage.
- The chart shows "Try again" instead of raw errors. It also shows a notice when it's displaying a saved copy, or when the latest bar is more than six days old.

**`/api/bars`**
- Each call has its own timeout.
- Malformed bars are dropped and logged, and responses carry provenance metadata (`meta`).
- A short shared cache applies, except while a history fetch is queued.

**Integrity checks** (`run_integrity_checks`, weekdays 23:05 UTC)
- What they check: malformed bars, split-like jumps, moves over 40%, adjustment mismatches, stale prices, duplicate listings, ticker changes and corporate actions.
- First run: 6 split-like jumps (DAIC, EYPT, TENX, WETO ×3), 2 adjustment mismatches, 82 moves over 40% (including MRNA +177% on Aug 19, worth checking), and 71 duplicate names, which are mostly share classes and preferreds.

**`/system`** (internal)
- Shows jobs, coverage, storage and findings.
- Admins only, through `app_admins` (Josh's account is added). Everyone else gets a 404.

### What Changed engine (priority 3, migration 0027)

- `analysis_history` now stores: trend, intermediate swing, latest pivot, hashed top-three counts with labels, nearest zone, zone midpoints within 5%, and the weekly direction.
- Each new session is compared with the previous one to write structural events:
  - trend and structure: `TREND_CHANGED`, `SWING_CONFIRMED`, `STRUCTURE_CHANGED`;
  - counts: `COUNT_ADDED`, `COUNT_REMOVED`, `COUNT_INVALIDATED`;
  - Fibonacci zones: `FIB_ZONE_CREATED`, `FIB_ZONE_ENTERED`, `FIB_ZONE_EXITED`;
  - alignment: `TIMEFRAME_ALIGNMENT_CHANGED`.
- Verified in a rolled-back test on NVDA.
- **Fixed:** history days were one day early (the New York date of a 00:00 UTC bar stamp). Rows were shifted forward a day.
- Retention: history 60 days, events 120 days.
- Events start after the next analysed session. The workers resume at 20:30 UTC today.

### Mission Control, Signals and command bar (priorities 1, 2 and 4)

- **Page order:** Pulse, Regime, What Changed (structural events), Viridia Signals, Setups, Scanner tiles, Ask Viridia.
- **Viridia Signals tabs:** Structure changes, Wave candidates, Fib confluence, Near invalidation, Multi-timeframe (`timeframe_alignment`, migration 0028).
- **Command bar (⌘K):**
  - "Search securities or ask Viridia…";
  - recent securities and research (kept in this browser);
  - deterministic natural-language scanner queries ("wave 3 stocks near a fib zone in an uptrend over $100M");
  - questions routed to Ask Viridia.
  - Row providers are documented, so portfolios, clients and documents can be added later.

### Security page (priorities 5 and 6)

- **Sections:** structural summary (Signals, the at-a-glance card, this security's structural events), current structure (chart), candidate interpretations (top five plus View all; hard-rule evidence behind details), Fibonacci map, evidence (setup and track record), engine details.
- A sticky section nav replaces the placeholder tabs.
- **Fibonacci map:** a vertical price ladder around the close with distance, relationship count, degrees and strength. Selecting a zone lists every contributing relationship. It exposes `onSelect` for a later chart overlay.

### Scanner and watchlist (priorities 7 and 8)

- **Scanner filters** (migration 0029): swing structure by degree (primary, intermediate, minor), count pattern, wave position, distance to a Fibonacci zone, zone strength, and 52-week range position.
- **Watchlist** (migration 0030):
  - Columns: price, change, trend, structure, candidate wave, nearest Fibonacci zone, last structural change, and notes saved inline.
  - `alert_prefs` is stored but not exposed, because alert delivery doesn't exist yet.
- **Setups** (migration 0032): a risk-to-stop filter. Mission Control shows only setups with the stop within 20%.
  - **Engine finding:** wave C setups have a median risk of 26%, and some are over 90% (SOXL: entry 151, stop 7). The setup engine should cap risk. It isn't changed here, because that needs a full recompute.

### Customer language and navigation (priorities 9 and 10)

- Data Sources is now **Data & Methodology**. It covers sources, update cadence, coverage, the integrity-check summary (migration 0031), the analysis policy, and limitations.
- Worker, backfill, queue, database and phase details moved to `/system`.
- The planned-section placeholder pages were removed; unknown paths return 404.
- Phase and backfill wording was removed from the breadth panel, the rulebook, the scanner and Mission Control.

### Tests

- 88 unit tests (82 before), with new suites for events and the command-bar query parser. TypeScript, lint (0 errors) and the build pass.
- **Live checks:**
  - Mission Control renders the new order and Signals tabs.
  - The security page renders its sections, the Fibonacci map (4 zones for NVDA) and "View all 12+ candidates".
  - Data & Methodology renders its integrity checks and limitations.
  - `/system` returns 404 when signed out.

## Mission Control productization sprint

### Setup safety (priority 1)

- Migration 0033 adds `setup_flags`: every setup is checked for price, reference-level distance (30%), side, invalidation distance (25%, 8 ATR, 0.3 ATR), target distance, recomputed reward:risk (15% mismatch, outside 1–10), stale analysis (5 days), suspected unadjusted splits, and a missing degree.
- Flagged setups are suppressed everywhere (setup scan, security page, drawer) and logged nightly as `questionable_setup` findings on `/system`. On the first run 620 of 940 passed and 320 were held back.
- Wording: Bullish/Bearish, Reference level, Invalidation, Structural target, plus "Research scenario generated from Viridia's structural model. Not a recommendation."

### Mission Control (priorities 2–9)

- Removed the "Clients and calendar", economic and earnings calendar, and alerts placeholders. The briefing no longer lists what isn't connected.
- **Header:** "Good afternoon, Name. Here's what requires attention." Prepare My Day is the primary button and opens `/brief`, a dedicated briefing page (Copy, Print, world sessions). Both pages read the same `loadMission()` data.
- **Attention summary:** market, structural changes, near invalidation, and watchlist and portfolio developments when the reader has them. Each links to its detail.
- **What Changed:** Viridia changes first (structure, wave count, new Fib zones, Fib-zone entries, invalidations, timeframe alignment) with counts on liquid names and up to two examples each, watchlist names first; then market context. All deterministic, from `structure_events`.
- **Viridia Signals** (migration 0034, `signal_counts`): Strong structure, Wave 3, Fib confluence, Near invalidation, Correction complete, 52W strength. Each shows the count, new this session, and change versus the prior session, and opens the scanner filtered. New and change fill in after a second analysed session.
- **Market regime:** one labeled Uptrend | Mixed | Downtrend bar, with Above 50DMA, Near 52W high, Near 52W low and Advancers/Decliners.
- **Treasury proxies:** SHY, IEF and TLT shown by ticker and marked as ETF prices, not yields.
- **Rail:** signed-in readers with a watchlist get My Watchlist (price, day, structure, wave, nearest Fib zone, last Viridia change), sortable by latest change, structure, wave, Fib proximity and daily move. Readers with a saved portfolio get Portfolio Intelligence: value, day move, holdings, structural changes, near invalidation, Fib events, largest exposure, largest contributor and detractor.

### Viridia Intelligence taxonomy (priority 10)

- Security page dimensions are Structure (intermediate swings), Wave (preferred count), Fibonacci (nearest confluence zone), Momentum, Regime (50/200-day trend) and Risk. Fundamentals and Valuation appear only when their data is live.
- Scanner, watchlist and portfolio column headers use the same names.

### Tests

- 94 unit tests, including Viridia change grouping and Portfolio Intelligence. TypeScript, lint (0 errors) and the build pass.

## Portfolio X-Ray workspace

`/portfolio` is now a tabbed workspace: Overview, Risk, Exposure, Correlation, Structure, Tax and Holdings, with a persistent Ask Viridia panel. Every figure comes from `buildWorkspace` (`src/lib/portfolio/workspace.ts`), a pure function over the holdings and stored closes. `/api/portfolio/workspace` supplies the data.

### Data (migration 0035)

- `portfolio_closes`: up to 520 daily closes for up to 130 symbols. The proxy ETFs (benchmarks, factors, sectors) are cached for an hour.
- `portfolio_structure`: each holding's nearest Fibonacci zone.
- `portfolio_snapshots`: owner-only RLS, at most 60 per portfolio.
- Advisor Mode hooks on `portfolios`: `kind`, `household`, `benchmark` (see `src/lib/portfolio/advisor.ts`, flag off).

### Methods

| Area | Method |
|---|---|
| History | Constant-weight back-cast: today's weights on past daily returns; cash earns BIL. |
| Risk contribution | wᵢ(Σw)ᵢ / wᵀΣw over the last 252 shared sessions; flagged at 3+ points and 1.25× weight. |
| Independent exposures | Meucci effective number of bets over the covariance matrix's principal components. |
| Clusters | Average-linkage, merging while average correlation ≥ 0.60; named by estimated sector. |
| Sector exposure | Returns-based style analysis on the 11 Select Sector SPDRs plus IEF and BIL. Stocks count toward their best-fitting sector; funds are spread across their mix; fits under 15% are unclassified. SEC industry codes aren't loaded. |
| Factors | OLS of excess returns on ETF spreads: SPY−BIL, IWM−IWB, IWD−IWF, MTUM−SPY, QUAL−SPY, USMV−SPY. Profitability isn't estimated (needs fundamentals). |
| Stress | Historical replays of the deepest six-month SPY and IEF drawdowns in stored history. Modeled shocks use one-year beta × proxy move; rates use IEF with an assumed duration of 7 years. 2008, 2020 and 2022 need longer history than the roughly two years stored. |
| Tax | Per lot (one line per purchase); long-term after more than one year; lots turning long-term within 30 days. |
| Not available | Income yield (no dividend data); shown as unavailable. |

### Other

- **Ask Viridia:** deterministic answers built only from workspace figures (`src/lib/portfolio/ask.ts`).
- **Snapshots:** "What changed" diffs value, holdings, weights, trend and count changes, near-invalidation, beta, volatility, independent exposures, sectors and factors.
- **Tests:** 106 unit tests, including linear algebra, the workspace, Ask Viridia, snapshots, and server rendering of every tab.

## Ask Viridia research copilot

- **Where:** `/ask` has three columns: saved conversations grouped by research workspace, the conversation, and sources with research context. A floating "Ask Viridia" panel is on every page and knows the page's security, selected degree, selected Fibonacci zone and open portfolio. The command bar sends questions to it.
- **Pipeline** (`src/lib/ask`):
  1. The router (`router.ts`) sorts each question into one of 17 intents and resolves which securities it's about: typed, "this" on the page, "the top three" from the last answer, or the workspace's securities.
  2. Data tools (`tools.ts`) fetch only the slices the question needs.
  3. The engine (`engine.ts`) builds typed evidence blocks with numbered citations, an evidence state, follow-up questions and actions.
  4. A trace records the tools used, sources, data dates, timing and model usage. It is stored with saved messages and logged, never shown.
- **Answer blocks:** security, structure (what it means, what would strengthen it, what would weaken it, what to monitor), Fibonacci zones, comparison table, interpreted screen with filters it couldn't apply, portfolio, market, events, definition, calculation, and not-available notices.
- **Explanation modes:** Professional, Client, Beginner and Technical, plus an "Explain to client" button on each answer. Research modes are Quick, Research and Deep.
- **Commands:** /research, /compare, /screen, /structure, /portfolio, /explain.
- **Reference library:** 40 concepts, each with four explanations. Annual tax limits are deliberately left out.
- **Data Viridia doesn't have:** fundamentals, valuation, earnings, filings, news, analyst estimates, sector membership, yields and economic data. Each answer states which of these it's missing; nothing is estimated.
- **Optional model** (`llm.ts`): off unless `ANTHROPIC_API_KEY` is set (model from `ASK_VIRIDIA_MODEL`, default claude-sonnet-5). It only writes the short interpretation paragraph. The paragraph is discarded if it contains a number that isn't in the evidence.
- **Storage** (migration 0036): `ask_conversations` (owner-only, at most 200 per account), plus the `ask_structure` and `resolve_symbols` RPCs.
- **Tests:** 13 cases covering the directive's query suite (education, market, company, structure, comparison, screener, portfolio, ambiguous, contextual, missing data), plus the number validator.
- **Latency on the live site:** 90 ms to 2.1 s per question.

## Mission Control globe and Elliott Wave Principle update (2026-10-22)

- **Globe hero, rebuilt in WebGL** (`src/components/brief/globe/scene.ts`, three.js, loaded after first paint):
  - Earth uses NASA Blue Marble (day) and Black Marble city lights (night), both public domain, in `public/textures`.
  - It is lit by the sun's real position right now (`src/lib/sun.ts`, NOAA formulas, with tests), so the day/night line, sunrise glow and city lights match the clock.
  - The atmosphere is a ray-marched scattering shell. The sun is a billboard plus screen-space light shafts (volumetric scattering against an occlusion buffer of Earth and buildings).
  - The camera flies New York → San Francisco → Tokyo → Hong Kong → Frankfurt → London. At each city an original, seeded skyline rises out of the globe. Windows light up when it's night there.
  - The flyover pauses off screen and in background tabs, and shows one still frame for reduced-motion readers. On wide screens the subject sits right of center so the headline stays clear.
  - The city picker and the 2-D skyline band are gone. The status line follows the city in view.
- **Engine: rules-1.1.0 + rank-1.2.0.** Frost & Prechter, *Elliott Wave Principle* added as a primary source. Six new ranking evidence checks (`ewp.*`), triangle alternate ratios (e:c, and 1.618 for expanding), and zigzag C = 161.8% × A. All are evidence only; no new eliminating rules. The new checks are listed under "Ranking evidence" on `/analysis/rulebook`. Details: `docs/viridia-wave-knowledge.md`, section 7.
- **Ask Viridia:** wave personalities for 1–5 and A–E rewritten from EWP lesson 14.
- **Version bump:** `ANALYSIS_VERSION` changed. analysis-worker v10 (deployed 2026-11-04) runs the new engine; its first run stored 225 analyses in 103 s with no errors. Parity: AAPL weekly stored by the worker matches the app's live computation (31 counts, same preferred and alternate scores, same target, 5 zones). The rest of the ~8,300 rows recompute in the background at about 225 per run.

## Unified technical engine: RSI, MACD, divergences, confluence (2026-11-04)

- **Engine:** `momentum.ts` (RSI, MACD, ATR, swing pivots, divergences, crossovers, states) and `confluence.ts` (price action, five-layer alignment index, scenarios A/B/C). Both live in `_shared/engine` so the worker can run them later.
- **API:** `/api/bars/[symbol]` now returns `technical`: indicator series aligned to the bars, divergences, crossovers, wave counts and confluence for every degree, and Fibonacci zones, all from the same bars. Failures are isolated, so the chart still loads.
- **Chart:**
  - RSI and MACD panes share one time scale and crosshair with price.
  - Divergence lines are drawn on the price and indicator pivots (solid for regular, dashed for hidden, dotted for developing).
  - Crossover markers.
  - Toggles: RSI, MACD, divergences, hidden, crossovers, confirmed only, preferred/alternate count.
  - Wave counts and Fibonacci zones now appear on every timeframe, not just daily.
- **Confluence panel** under the chart has four tabs:
  - Summary: layer scores and wave scenarios. "Show on chart" draws a scenario's levels.
  - Evidence: supporting and conflicting.
  - Divergences: history, with hover to highlight on the chart.
  - Commentary: seven sections.
- **Tests:** 32 new, 160 total.
  - RSI matches the published StockCharts reference.
  - MACD matches the exact straight-line identity and an independent EMA.
  - All four divergence types, crossovers, pivot confirmation delay and non-repainting replay.
  - Short histories.
  - Scenarios A/B/C and redundancy.
  - Speed: 1,500 hourly bars well under 1.5 s.
- **Not in this release:** alerts and stored signal history, the multi-timeframe synthesis table, 5- and 15-minute data, and scanner columns for confluence.

## Crawler protection (2026-12-29)

- **Why:** the site answered 402 `DEPLOYMENT_DISABLED` during an outage; page visits stopped Nov 24 and resumed Dec 24. Vercel's Hobby quota is the likely cause (the dashboard for the hosting account has the exact limit). Page views look automated: 2,644 security-page views since Dec 24 carried 2,643 different visitor ids.
- **What:** `src/app/robots.ts` disallows the on-request research pages, and `src/proxy.ts` answers declared crawlers there with 403 before any session or database work. Landing, Learn and Rulebook stay crawlable. The lists are in `src/lib/crawlers.ts`.
- **Limit:** crawlers that present a normal browser user agent still get through. Those need a firewall rule on Vercel.

## Internal details hidden from the public site (2026-12-29)

- **Rule:** engine versions, job state, storage, load times, retry queues and data-check counts are for developers. `isAdmin()` (`src/lib/admin.ts`, backed by `app_admins`) decides on the server, so they never reach a visitor's browser.
- **`/system`** (admins only) now lists every engine version. Versions are gone from the security page, wave counts, chart footer, rulebook, track record and the `/api/bars` response.
- **Data and methodology:** visitors see sources, update times, method and limitations. Admins also see the market-data and analysis cards.
- **`/api/health/engine`** answers 404 unless the caller is an admin.
- **Migration 0048** (applied 2026-12-29) makes the matching database functions admin-only.
- **Still public on purpose:** backtest results and their caveats, price dates and known limitations.

## Original wording (2026-12-29)

- **Rule:** text on the site is written in Viridia's own words. Anything taken directly from a source names that source on the same page.
- **Rewritten:** rule and guideline wording, wave descriptions, the previous-fourth-wave lesson and its glossary entry.
- **Checked** with a six-word overlap scan against the two EWI booklets. Not checked: *Elliott Wave Principle* itself and the Elliott Wave Forecast guide, whose text wasn't available to the scan.
- **Moved out of the repo:** `viridia-wave-knowledge.md`, internal notes that quote the books. They stay in the private project.
