import { test } from "node:test"
import assert from "node:assert/strict"
import { evaluerLimites } from "../src/lib/limitation-regles"

const regle = { cle: "test", max: 5, fenetreSecondes: 60 }
test("limiteur : autorise uniquement les confirmations explicites", async () => {
  assert.equal(await evaluerLimites([regle], async () => true), "autorise")
  assert.equal(await evaluerLimites([regle], async () => false), "limite")
  assert.equal(await evaluerLimites([regle], async () => null), "indisponible")
  assert.equal(await evaluerLimites([regle], async () => { throw new Error("panne") }), "indisponible")
  assert.equal(await evaluerLimites([], async () => true), "indisponible")
  let appels = 0
  assert.equal(await evaluerLimites([regle, regle], async () => ++appels === 1), "limite")
  assert.equal(appels, 2)
})
