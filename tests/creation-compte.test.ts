import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { createClient } from "@supabase/supabase-js"
import { creerCompteAvecMotDePasse } from "../src/lib/creation-compte"
import type { Database } from "../src/lib/database.types"

const demande: Database["public"]["Functions"]["preparer_creation_compte"]["Args"] = {
  p_org: randomUUID(), p_email: "recette.agent@atlasafricagroup.com", p_nom: "Agent de test",
  p_roles: ["client", "responsable_departement"], p_departement: randomUUID(), p_fonctions: [],
}

function client(requete: typeof fetch) {
  return createClient<Database>("https://atlas.invalid", "cle-fictive", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: requete },
  })
}

test("la création utilise Auth Admin sans email et ne transmet le mot de passe qu’à Auth", async () => {
  const id = randomUUID()
  const password = randomUUID()
  const appels: string[] = []
  const session = client(async (url, init) => {
    appels.push(new URL(String(url)).pathname)
    assert.deepEqual(JSON.parse(String(init?.body)), demande)
    return Response.json(id)
  })
  const admin = client(async (url, init) => {
    appels.push(new URL(String(url)).pathname)
    assert.equal(init?.method, "POST")
    assert.deepEqual(JSON.parse(String(init.body)), {
      id, email: demande.p_email, password, email_confirm: true, user_metadata: { atlas_creation: true },
    })
    return Response.json({ id, email: demande.p_email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() })
  })
  const resultat = await creerCompteAvecMotDePasse(session, admin.auth.admin, demande, password)
  assert.equal(resultat.ok, true)
  assert.ok(!JSON.stringify(resultat).includes(password))
  assert.deepEqual(appels, ["/rest/v1/rpc/preparer_creation_compte", "/auth/v1/admin/users"])
})

test("une adresse existante ou une demande refusée arrête le parcours avant Auth", async () => {
  const session = client(async () => Response.json({ code: "23505", message: "Un compte existe déjà pour cette adresse." }, { status: 409 }))
  let appels = 0
  const admin = client(async () => { appels++; return Response.json({}) })
  const resultat = await creerCompteAvecMotDePasse(session, admin.auth.admin, demande, randomUUID())
  assert.equal(appels, 0)
  assert.match(resultat.message ?? "", /compte existe déjà/)
  assert.ok(!resultat.ok)
})
