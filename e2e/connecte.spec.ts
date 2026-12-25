import { expect, test, type Page } from "@playwright/test"

// Parcours connecté : uniquement sur une pile Supabase locale chargée avec supabase/seed*.sql
// (job « base » de la CI). Jamais contre la base principale.
test.skip(process.env.E2E_CONNECTE !== "1", "E2E_CONNECTE=1 requis (pile Supabase locale de démo)")

// Compte Opérations du jeu de démo : sans double authentification ni changement de mot de passe imposé.
const COMPTE = { email: "recette.resp.sup@atlasafricagroup.com", motDePasse: "AtlasTest2026!" }

async function seConnecter(page: Page) {
  await page.goto("/connexion")
  await page.getByLabel("Email").fill(COMPTE.email)
  await page.getByLabel("Mot de passe", { exact: true }).fill(COMPTE.motDePasse)
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/tableau-de-bord$/)
}

test.describe("Responsable SUP (Opérations)", () => {
  test.skip(({ isMobile }) => isMobile, "Parcours connecté vérifié sur bureau")
  test.beforeEach(async ({ page }) => seConnecter(page))

  test("arrive sur le tableau de bord puis ouvre les dossiers", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 2, name: "Bonjour Responsable" })).toBeVisible()
    await page.getByRole("link", { name: "Dossiers", exact: true }).first().click()
    await expect(page).toHaveURL(/\/dossiers(\?|$)/)
  })

  test("l’administration des comptes est refusée (403)", async ({ page }) => {
    await page.goto("/admin/utilisateurs")
    await expect(page.getByRole("heading", { name: "Accès refusé (403)" })).toBeVisible()
  })

  test("un dossier inexistant affiche la page 404 dans l’application", async ({ page }) => {
    await page.goto("/dossiers/00000000-0000-4000-8000-000000000000")
    await expect(page.getByRole("heading", { level: 1, name: "Page introuvable (404)" })).toBeVisible()
  })
})
