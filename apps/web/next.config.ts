import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Staging is never indexed, whatever the page says (README, "Staging").
  async headers() {
    if (process.env.NEXT_PUBLIC_APP_ENV !== "staging") return [];
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  /* config options here */
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "ui-avatars.com",
        pathname: "/api/**",
      },
    ],
  },
  // cacheComponents (and partialPrefetching, which needs it) stay off:
  // OpenNext on Cloudflare Workers doesn't support them yet, and with them
  // on every page hangs until the runtime cancels the request.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
