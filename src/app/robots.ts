import type { MetadataRoute } from "next";
import { CRAWLER_DISALLOW } from "@/lib/crawlers";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: CRAWLER_DISALLOW } };
}
