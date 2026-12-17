import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Test sur téléphone en réseau local (développement uniquement)
  allowedDevOrigins: ["10.234.239.85", "*.local"],
  experimental: {
    authInterrupts: true,
    // Une page déjà vue se réaffiche aussitôt pendant 30 s ; toute action qui enregistre l’invalide.
    staleTimes: { dynamic: 30 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
