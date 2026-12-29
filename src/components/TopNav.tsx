"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ViridiaLockup, ViridiaMark } from "./ViridiaMark";
import { Icon } from "./Icon";
import { AccountMenu } from "./AccountMenu";
import { useViewer } from "./ViewerProvider";
import { applyTheme } from "@/lib/theme";
import { HEADER_NAV, NAV_BLURB, type NavItem } from "@/lib/nav";

/** Ask Viridia has its own button, so it isn't repeated among the sections. */
const SECTIONS = HEADER_NAV.filter((g) => !g.items.some((it) => it.href === "/ask"));

const isActive = (path: string, href: string) =>
  href === "/terminal" || href === "/markets" || href === "/setups" ? path === href || (href === "/terminal" && path === "/brief") : path === href || path.startsWith(href + "/");

/**
 * The header: a slim translucent bar with the brand and the sections on the left (single sections
 * are links, the rest open a dropdown) and search, Ask Viridia, theme and account on the right. On
 * small screens the sections fold into one menu. Ask Viridia is the app's one global entry point: it
 * opens the side panel on the current page, so answers know what the reader is looking at.
 */
export function TopNav() {
  const path = usePathname();
  const { viewer } = useViewer();
  const [mac, setMac] = useState(true);
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.userAgent));
    const sync = () => setDark(document.documentElement.dataset.theme === "dark");
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  // close menus on navigation, Escape and outside clicks
  const [navPath, setNavPath] = useState(path);
  if (navPath !== path) { setNavPath(path); setOpen(null); setMobile(false); }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(null); setMobile(false); } };
    const onDown = (e: MouseEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, []);

  const hrefOf = (it: NavItem) => (it.auth && !viewer ? `/signin?next=${encodeURIComponent(it.href)}` : it.href);
  const enter = (label: string) => { if (closeTimer.current) clearTimeout(closeTimer.current); setOpen(label); };
  const leave = () => { closeTimer.current = setTimeout(() => setOpen(null), 160); };

  return (
    <header ref={bar} className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_oklab,var(--bg)_78%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-4 sm:px-6 lg:gap-5">
        <Link href="/terminal" className="flex-none" aria-label="Viridia home"><ViridiaLockup /></Link>

        <nav className="mr-auto hidden items-center gap-0.5 min-[1220px]:flex" aria-label="Sections">
          {SECTIONS.map((g) => {
            const active = g.items.some((it) => isActive(path, it.href));
            const cls = `relative inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-[var(--r-md)] px-2.5 text-[13px] font-[480] transition-colors duration-150 ${active ? "bg-[color-mix(in_oklab,var(--text)_7%,transparent)] text-fg" : "text-fg-2 hover:text-fg"}`;
            if (g.items.length === 1) return <Link key={g.label} href={hrefOf(g.items[0])} className={cls} aria-current={active ? "page" : undefined}>{g.label}</Link>;
            const isOpen = open === g.label;
            return (
              <div key={g.label} className="relative flex" onMouseEnter={() => enter(g.label)} onMouseLeave={leave}>
                <button className={cls} aria-expanded={isOpen} aria-haspopup="true" onClick={() => setOpen(isOpen ? null : g.label)}>
                  {g.label}
                  <Icon name="chevronDown" className={`h-[12px] w-[12px] text-fg-3 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="absolute left-0 top-full z-50 pt-2">
                    <div className="w-[290px] overflow-hidden rounded-[var(--r-lg)] border border-line bg-panel p-1.5 text-fg" style={{ boxShadow: "var(--shadow-lg)", animation: "pop var(--t-base) var(--ease)" }}>
                      <ul>
                        {g.items.map((it) => (
                          <li key={it.href}>
                            <Link href={hrefOf(it)} className="group flex items-center gap-3 rounded-[var(--r-md)] px-2.5 py-1.5 transition-colors hover:bg-hover" aria-current={isActive(path, it.href) ? "page" : undefined}>
                              <Icon name={it.icon} className="h-[15px] w-[15px] flex-none text-brand" />
                              <span className="min-w-0 flex-1">
                                <span className={`block text-[13px] ${isActive(path, it.href) ? "font-[560]" : "font-[480]"}`}>{it.label}</span>
                                {NAV_BLURB[it.href] && <span className="block truncate text-[12px] text-fg-3">{NAV_BLURB[it.href]}</span>}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="ml-auto flex flex-none items-center gap-1 min-[1220px]:ml-0">
          <button
            className="hidden h-8 min-w-0 items-center gap-2 rounded-[var(--r-md)] border border-line bg-panel px-2.5 text-left text-[12.5px] text-fg-3 transition-colors duration-150 hover:border-line-2 hover:text-fg md:flex 2xl:w-[200px]"
            onClick={() => window.dispatchEvent(new Event("viridia:open-palette"))}
            aria-label="Search securities, pages and commands" aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
          >
            <Icon name="search" />
            <span className="hidden min-w-0 flex-1 truncate 2xl:inline">Search…</span>
            <kbd className="hidden md:inline">{mac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
          <button className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--r-md)] text-fg-2 transition-colors hover:bg-hover hover:text-fg md:hidden" aria-label="Search" onClick={() => window.dispatchEvent(new Event("viridia:open-palette"))}>
            <Icon name="search" className="h-[18px] w-[18px]" />
          </button>
          <Link
            href="/ask" aria-label="Ask Viridia" aria-current={path.startsWith("/ask") ? "page" : undefined}
            className={`inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-[var(--r-md)] text-[13px] font-[480] transition-colors hover:bg-hover md:h-8 md:w-auto md:border md:px-2.5 ${path.startsWith("/ask") ? "border-line-2 bg-hover text-fg" : "border-line text-fg md:bg-panel"}`}
            onClick={(e) => {
              // plain clicks open the panel on this page; new-tab clicks and /ask itself behave as a link
              if (path.startsWith("/ask") || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              setMobile(false);
              window.dispatchEvent(new Event("viridia:ask-open"));
            }}
          >
            <ViridiaMark size={15} className="text-brand" /><span className="hidden whitespace-nowrap md:inline">Ask Viridia</span>
          </Link>
          <button
            className="hidden h-8 w-8 items-center justify-center rounded-[var(--r-md)] text-fg-2 transition-colors hover:bg-hover hover:text-fg sm:inline-flex"
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Light theme" : "Dark theme"}
            onClick={() => {
              const next = dark ? "light" : "dark";
              applyTheme(next);
              window.dispatchEvent(new CustomEvent("viridia:theme-changed", { detail: next }));
            }}
          >
            <Icon name={dark ? "sun" : "moon"} className="h-[15px] w-[15px]" />
          </button>
          <AccountMenu />
          <button className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--r-md)] text-fg transition-colors hover:bg-hover min-[1220px]:hidden" aria-label={mobile ? "Close menu" : "Open menu"} aria-expanded={mobile} onClick={() => setMobile((v) => !v)}>
            <Icon name={mobile ? "x" : "menu"} className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      {mobile && (
        <nav className="max-h-[calc(100dvh-56px)] overflow-y-auto border-t border-line bg-bg px-4 pb-8 pt-1 sm:px-6 min-[1220px]:hidden" aria-label="Sections">
          {SECTIONS.map((g) => (
            <div key={g.label} className="border-b border-line py-3">
              <p className="f-label pb-1">{g.label}</p>
              {g.items.map((it) => (
                <Link key={it.href} href={hrefOf(it)} className={`flex items-center min-h-10 gap-3 py-1.5 text-[15px] font-[480] ${isActive(path, it.href) ? "text-fg" : "text-fg-2"}`}>
                  <span className="flex-1">{it.label}</span>
                  <Icon name="chevronRight" className="h-[14px] w-[14px] text-fg-3" />
                </Link>
              ))}
            </div>
          ))}
        </nav>
      )}
    </header>
  );
}
