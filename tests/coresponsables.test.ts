import assert from "node:assert/strict"
import test from "node:test"

import { dossierSchema } from "../src/lib/schemas"

const principal = "10000000-0000-4000-8000-000000000001"
const autres = ["10000000-0000-4000-8000-000000000002", "10000000-0000-4000-8000-000000000003"]
const fiche = {
  date_reception: "2026-12-13", canal: "email", nouveau_client: true,
  client_raison_sociale: "Entreprise de recette", contact_nom: "Contact",
  service: "Conseil", besoin: "Étude de marché", budget_devise: "USD",
  department_id: "20000000-0000-4000-8000-000000000001",
  pieces_recues: [], accuse_reception_envoye: false,
}

test("le F-01 conserve la possibilité de désigner les responsables plus tard", () => {
  assert.deepEqual(dossierSchema.parse(fiche).coresponsables, [])
})

test("le F-01 accepte plusieurs coresponsables distincts", () => {
  const data = dossierSchema.parse({ ...fiche, responsable_id: principal, coresponsables: autres })
  assert.deepEqual(data.coresponsables, autres)
})

test("le F-01 refuse un doublon, un identifiant invalide ou une équipe sans principal", () => {
  for (const ids of [[principal], [...autres, autres[0]], ["invalide"]]) {
    assert.equal(dossierSchema.safeParse({ ...fiche, responsable_id: principal, coresponsables: ids }).success, false)
  }
  assert.equal(dossierSchema.safeParse({ ...fiche, coresponsables: autres }).success, false)
})
