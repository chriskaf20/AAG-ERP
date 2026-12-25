import { expect, test } from "@playwright/test"

// Parcours sans session : aucun ne lit ni n'écrit dans la base.

test("une page protégée renvoie vers la connexion en gardant la destination", async ({ page }) => {
  await page.goto("/dossiers?vue=kanban")
  await expect(page).toHaveURL(/\/connexion\?suivant=%2Fdossiers%3Fvue%3Dkanban$/)
  await expect(page).toHaveTitle("Connexion · Atlas ERP")
  await expect(page.getByLabel("Email")).toBeVisible()
  await expect(page.getByLabel("Mot de passe", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeEnabled()
})

test("la connexion refuse une adresse hors du domaine Atlas", async ({ page }) => {
  await page.goto("/connexion")
  await page.getByLabel("Email").fill("visiteur@example.com")
  await page.getByLabel("Mot de passe", { exact: true }).fill("mot-de-passe")
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page.getByText("Utilisez une adresse @atlasafricagroup.com")).toBeVisible()
  await expect(page).toHaveURL(/\/connexion$/)
})

test("une adresse inconnue affiche la page 404", async ({ page }) => {
  const reponse = await page.goto("/auth/page-inexistante")
  expect(reponse?.status()).toBe(404)
  await expect(page.getByRole("heading", { level: 1, name: "Page introuvable (404)" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", "/")
})

test("un lien de signature mal formé est refusé", async ({ page }) => {
  await page.goto("/signer/lien-invalide")
  await expect(page.getByText("Signature indisponible")).toBeVisible()
  await expect(page.getByText("Lien invalide")).toBeVisible()
})


test("les pages publiques protègent les références et le contenu", async ({ page }) => {
  const reponse = await page.goto("/signer/lien-invalide")
  const enTetes = reponse?.headers()
  expect(enTetes?.["referrer-policy"]).toBe("no-referrer")
  expect(enTetes?.["x-content-type-options"]).toBe("nosniff")
  expect(enTetes?.["x-frame-options"]).toBe("SAMEORIGIN")
  expect(enTetes?.["content-security-policy"]).toContain("frame-ancestors 'self'")
})

test("la connexion reste lisible et permet de contrôler la visibilité du mot de passe", async ({ page }) => {
  await page.goto("/connexion")
  await expect(page.getByRole("heading", { name: "Connexion", exact: true })).toBeVisible()
  const motDePasse = page.getByLabel("Mot de passe", { exact: true })
  await motDePasse.fill("exemple-fictif")
  await page.getByRole("button", { name: "Afficher le mot de passe" }).click()
  await expect(motDePasse).toHaveAttribute("type", "text")
  await page.getByRole("button", { name: "Masquer le mot de passe" }).click()
  await expect(motDePasse).toHaveAttribute("type", "password")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
})
