import assert from "node:assert/strict"
import { test } from "node:test"
import { chargerPage, criteresListe } from "../src/lib/listes"
import { toutesLesLignes } from "../src/lib/pagination"

test("la page 51 atteint le résultat 1001 et conserve le tri", async () => {
  const criteres = criteresListe({ q: "  Atlas  ", page: "51", tri: "numero", sens: "desc" }, ["numero"])
  const page = await chargerPage(criteres, async (de, a) => {
    assert.deepEqual([de, a], [1000, 1019])
    return { data: [1001], count: 1001, error: null, status: 206 }
  })
  assert.deepEqual(page.liste, { q: "Atlas", page: 51, tri: "numero", desc: true, total: 1001 })
  assert.deepEqual(page.lignes, [1001])
})

test("les paramètres invalides ne deviennent pas des colonnes de tri", () => {
  const invalide = { q: ["a", "b"], page: "-1", tri: "numero,client" }
  assert.deepEqual(criteresListe(invalide, ["numero"]), { q: "", page: 1, tri: "created_at", desc: true })
  assert.equal(criteresListe(invalide, [], "raison_sociale").desc, false)
})

test("une page supprimée revient au premier lot", async () => {
  for (const status of [416, 200]) {
    const appels: number[] = []
    const { liste } = await chargerPage(criteresListe({ page: "5" }, []), async (de) => {
      appels.push(de)
      return de ? { data: [], count: 1, error: status === 416, status }
        : { data: [1], count: 1, error: null, status: 200 }
    })
    assert.deepEqual(appels, [80, 0])
    assert.equal(liste.page, 1)
  }
})

test("un décompte manquant ou une erreur ne produit pas de faux zéro", async () => {
  for (const retour of [{ data: [], count: null, error: null, status: 200 }, { data: null, count: 0, error: {}, status: 403 }]) {
    await assert.rejects(chargerPage(criteresListe({}, []), async () => retour), /Impossible de charger/)
  }
})

test("le tableau financier et le Kanban peuvent parcourir plus de deux lots", async () => {
  const lignes = Array.from({ length: 2001 }, (_, i) => i)
  const resultat = await toutesLesLignes(async (de, a) => ({ data: lignes.slice(de, a + 1), error: null }))
  assert.deepEqual(resultat.data, lignes)
  assert.equal(resultat.error, null)
})
