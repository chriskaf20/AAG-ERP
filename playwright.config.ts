import { defineConfig, devices } from "@playwright/test"

// Tests de bout en bout sur le build de production (`npm run build` d'abord).
// E2E_BASE_URL : viser un serveur déjà lancé au lieu d'en démarrer un.
const port = Number(process.env.E2E_PORT ?? 3100)
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`

if (process.env.E2E_CONNECTE === "1") {
  const local = (url: string | undefined) => !!url && ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)
  if (!local(process.env.NEXT_PUBLIC_SUPABASE_URL) || !local(baseURL) || process.env.E2E_BASE_URL) {
    throw new Error("E2E connectés : démarrer la copie locale depuis ce processus, avec Supabase local uniquement.")
  }
}

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "fr-FR",
    timezoneId: "Africa/Lubumbashi",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "bureau", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
        url: `${baseURL}/connexion`,
        reuseExistingServer: !process.env.CI && process.env.E2E_CONNECTE !== "1",
        timeout: 120_000,
      },
})
