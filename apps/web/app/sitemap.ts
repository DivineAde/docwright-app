import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://docwright.example";
  return ["", "/product", "/security", "/developers", "/pricing", "/about", "/faq"].map((p) => ({ url: base + p }));
}
