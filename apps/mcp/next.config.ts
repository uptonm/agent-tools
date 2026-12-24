import type { NextConfig } from "next";

const config: NextConfig = {
  // The pages were there before, and older CLIs still print these links. The
  // callback below them stays, because Cloudflare has its address.
  redirects: async () =>
    ["", "/cloudflare"].map((page) => ({
      source: `/home-box${page}`,
      destination: `/home-connection${page}`,
      permanent: false,
    })),
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // Or another site could lay its own page over ours, and have the owner press a button here.
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
};

export default config;
