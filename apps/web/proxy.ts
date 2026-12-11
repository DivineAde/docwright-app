import { NextResponse, type NextRequest } from "next/server";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
// Set this to the B2 S3 endpoint in production so uploads and previews load.
const storage = process.env.STORAGE_ORIGIN ?? "";

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  let ancestors = "'none'";
  const embed = request.nextUrl.pathname.match(/^\/embed\/([A-Za-z0-9_-]+)$/);
  if (embed) {
    // Only the origin the session was created for may frame it.
    try {
      const res = await fetch(`${process.env.API_INTERNAL_URL ?? api}/v1/signing/link/${embed[1]}`, { cache: "no-store" });
      const link = (await res.json()) as { embedded?: boolean; origin?: string };
      if (res.ok && link.embedded && link.origin && /^https?:\/\/[A-Za-z0-9.:-]+$/.test(link.origin)) ancestors = link.origin;
    } catch {
      // Fail closed.
    }
  }
  const dev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${api} ${storage}${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${ancestors}`,
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  // Signing links carry tokens in the path.
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|pdfjs|favicon.ico|icon.svg).*)"] };
