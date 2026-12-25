import { test } from "node:test"
import assert from "node:assert/strict"
import { comparaisonMensuelle } from "../src/lib/periodes-indicateurs"

test("la comparaison suit le passage de mois et d’année à Lubumbashi", () => {
  const periode = comparaisonMensuelle(new Date("2026-12-31T22:30:00Z"))
  assert.deepEqual(periode, { jour: 1, jourPrecedent: 1, mois: "janvier 2027", moisPrecedent: "décembre 2026" })
})
test("la comparaison borne le mois précédent à 28, 29 ou 30 jours", () => {
  assert.equal(comparaisonMensuelle(new Date("2027-03-31T10:00:00Z")).jourPrecedent, 28)
  assert.equal(comparaisonMensuelle(new Date("2028-03-31T10:00:00Z")).jourPrecedent, 29)
  assert.equal(comparaisonMensuelle(new Date("2026-05-31T10:00:00Z")).jourPrecedent, 30)
})
