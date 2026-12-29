"use client";

import { usePathname } from "next/navigation";
import { HEADER_NAV } from "@/lib/nav";

/** The section a page belongs to, as a quiet line above the title; pages that are their own section skip it. */
export function PageEyebrow() {
  const path = usePathname();
  const g = HEADER_NAV.find((x) => x.items.some((it) => path === it.href || path.startsWith(it.href + "/")));
  return g && g.items.length > 1 ? <p className="text-[12.5px] text-fg-3">{g.label}</p> : null;
}
