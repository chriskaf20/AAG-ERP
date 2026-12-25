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
  // Préserver les PDF intégrés à l’ERP (même origine) et empêcher les fuites de liens de signature.
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'" },
    ] }]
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
