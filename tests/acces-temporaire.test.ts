import assert from "node:assert/strict"
import { test } from "node:test"
import { avecAccesTemporaire } from "../src/lib/acces-temporaire"
import { motDePasseTemporaire } from "../src/lib/gestion-compte"

test("un secret unique est rendu uniquement après confirmation", async () => {
  const emis = new Set<string>()
  for (let i = 0; i < 100; i++) {
    let transmis = ""
    const retour = await avecAccesTemporaire(async secret => {
      transmis = secret
      return { ok: true, message: "Enregistré" }
    })
    assert.ok(retour?.secretTemporaire === transmis)
    assert.ok(motDePasseTemporaire.safeParse(transmis).success)
    assert.equal(transmis.length, 28)
    assert.ok(!retour.message?.includes(transmis))
    emis.add(transmis)
  }
  assert.equal(emis.size, 100)
})

test("aucun secret dans les réponses de refus ou d’échec", async () => {
  const refus = { message: "Modification refusée" }
  assert.deepEqual(await avecAccesTemporaire(async () => refus), refus)
  assert.equal(await avecAccesTemporaire(async () => null), null)
})
