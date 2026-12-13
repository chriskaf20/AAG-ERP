import { test } from "node:test"
import assert from "node:assert/strict"
import { champsF03, estDateF03 } from "../src/lib/f03"

for (const [code, metier] of [["AFF", "jalons"], ["SUP", "quantites"], ["PEF", "effectifs"], ["DIG", "integrations"], ["WEB", "hebergement"]]) {
  test("F-03 " + code + " · rubriques et date propres au modèle", () => {
    const champs = champsF03(code).map(c => c.nom)
    assert.ok(champs.includes(metier))
    assert.ok(champs.includes("criteres_reception"))
    assert.equal(new Set(champs).size, champs.length)
    assert.deepEqual(champs.filter(estDateF03), [code === "WEB" ? "date_mise_en_ligne" : "date_livraison"])
    assert.equal(champs.includes("domaine"), code === "WEB")
  })
}
