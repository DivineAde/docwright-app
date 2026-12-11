/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ["@docwright/ui", "@docwright/api-client"],
  poweredByHeader: false,
  output: "standalone",
};
