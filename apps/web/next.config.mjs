const proxied = process.env.NEXT_PUBLIC_API_PROXY === "1";
const apiTarget = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ["@docwright/ui", "@docwright/api-client"],
  poweredByHeader: false,
  output: "standalone",
  // Same-origin API proxy: the browser calls /v1/* on this site and Next forwards it
  // to the API. Use it when the web app and API are on unrelated domains (for example
  // vercel.app and onrender.com), where the SameSite=Lax session cookie would not be sent.
  async rewrites() {
    if (!proxied || !apiTarget) return [];
    return [{ source: "/v1/:path*", destination: `${apiTarget}/v1/:path*` }];
  },
};
