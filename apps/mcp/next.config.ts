import type { NextConfig } from "next";

const config: NextConfig = {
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
