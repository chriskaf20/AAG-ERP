import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "../src/lib/database.types"
import { emailAtlas, gererCompte, motDePasseTemporaire } from "../src/lib/gestion-compte"

const org = randomUUID(), cible = randomUUID(), reservation = randomUUID()
function client(fetch: typeof globalThis.fetch) {
  return createClient<Database>("https://atlas.invalid", "fictif", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
  })
}
const membre = { id: cible, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }
const secret = randomUUID()
const profil = { email: "membre@atlasafricagroup.com", nom_complet: "Membre test", telephone: "123" }
for (const demande of [
  { operation: "profil", profil }, { operation: "mot_de_passe", password: secret },
  { operation: "desactiver" }, { operation: "reactiver" }, { operation: "supprimer" },
] as const) {
  test(`gestion de compte — ${demande.operation}`, async () => {
    const requetes: string[] = []
    const session = client(async (url, init) => {
      requetes.push("autorisation")
      assert.match(String(url), /\/rpc\/preparer_modification_compte$/)
      assert.deepEqual(JSON.parse(String(init?.body)), { p_org: org, p_user: cible, p_operation: demande.operation,
        p_profil: demande.operation === "profil" ? profil : {} })
      return Response.json(reservation)
    })
    const admin = client(async (url, init) => {
      assert.ok(String(url).endsWith(`/auth/v1/admin/users/${cible}`))
      if (init?.method === "GET") return Response.json(membre)
      requetes.push(init?.method ?? "")
      const body = JSON.parse(String(init?.body))
      if (demande.operation === "supprimer") assert.deepEqual(body, { should_soft_delete: true })
      else {
        assert.deepEqual(body.app_metadata, { atlas_operation: reservation })
        if (demande.operation === "mot_de_passe") assert.equal(body.password, secret)
        if (demande.operation === "profil") assert.equal(body.email, profil.email)
        if (demande.operation === "desactiver") assert.equal(body.ban_duration, "876000h")
        if (demande.operation === "reactiver") assert.equal(body.ban_duration, "none")
      }
      return Response.json(membre)
    })
    const r = await gererCompte(session, admin.auth.admin, org, cible, demande)
    assert.equal(r.ok, true)
    assert.ok(!JSON.stringify(r).includes(secret))
    assert.deepEqual(requetes, ["autorisation", demande.operation === "supprimer" ? "DELETE" : "PUT"])
  })
}
test("modifier le téléphone conserve l’adresse Auth et les liens de récupération en cours", async () => {
  const session = client(async () => Response.json(reservation))
  const admin = client(async (_url, init) => {
    if (init?.method === "PUT") assert.deepEqual(JSON.parse(String(init.body)), { app_metadata: { atlas_operation: reservation } })
    return Response.json({ ...membre, email: profil.email })
  })
  assert.ok((await gererCompte(session, admin.auth.admin, org, cible, { operation: "profil", profil })).ok)
})
test("un refus de la base empêche l’appel Auth, un échec Auth ne confirme aucune modification", async () => {
  const refus = client(async () => Response.json({ code: "42501", message: "Interdit" }, { status: 403 }))
  const ok = client(async () => Response.json(reservation))
  let appels = 0
  const panne = client(async () => { appels++; return Response.json({ message: "Indisponible" }, { status: 400 }) })
  assert.equal((await gererCompte(refus, panne.auth.admin, org, cible, { operation: "desactiver" })).message, "Interdit")
  assert.equal(appels, 0)
  assert.ok(!(await gererCompte(ok, panne.auth.admin, org, cible, { operation: "desactiver" })).ok)
  assert.equal(appels, 1)
  assert.ok(!motDePasseTemporaire.safeParse("court").success)
  assert.ok(!motDePasseTemporaire.safeParse("é".repeat(37)).success)
})

test("le domaine Atlas est exact pour tous les identifiants", () => {
  assert.equal(emailAtlas.parse("NOM@AtlasAfricaGroup.Com"), "nom@atlasafricagroup.com")
  for (const email of ["membre@atlas-erp.test", "client@example.com", "a@atlasafricagroupXcom", "a@atlasafricagroup.com.exemple.org"]) {
    assert.equal(emailAtlas.safeParse(email).success, false, email)
  }
})
