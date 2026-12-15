import { createClient } from "@docwright/api-client";

// NEXT_PUBLIC_API_PROXY=1 sends API calls to this site's own /v1 (see next.config.mjs).
export const API_URL = process.env.NEXT_PUBLIC_API_PROXY === "1" ? "" : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080");

// The CSRF token and chosen organisation live in memory only. The session
// itself is an HttpOnly cookie that scripts cannot read.
export const context: { csrf?: string; organization?: string } = {};

export const api = createClient({ baseUrl: API_URL, csrf: () => context.csrf, organization: () => context.organization });

export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

export const formatDate = (v?: string | null, withTime = false) =>
  v ? new Intl.DateTimeFormat(undefined, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(new Date(v)) : "";

export const money = (minor: number, currency: string) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);

export async function sha256Hex(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
