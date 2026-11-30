import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ChoixFonctions } from "../src/components/choix-fonctions"
import { Constants } from "../src/lib/database.types"
import { ORGANIGRAMME, libelleFonctions, lireFonctions } from "../src/lib/organigramme"

test("chaque fonction a un intitulé et un rattachement uniques", () => {
  const toutes = ORGANIGRAMME.flatMap((g) => g.postes.map(([id]) => id))
  assert.equal(toutes.length, new Set(toutes).size)
  assert.deepEqual([...toutes].sort(), [...Constants.public.Enums.fonction_organigramme].sort())
  assert.deepEqual(ORGANIGRAMME.filter((g) => g.departement).map((g) => g.departement), ["AFF", "SUP", "PEF", "DIG"])
  assert.equal(ORGANIGRAMME.find((g) => g.postes.some(([id]) => id === "chauffeur"))?.departement, "SUP")
  assert.equal(ORGANIGRAMME.find((g) => g.postes.some(([id]) => id === "expert_comptable"))?.groupe, "Conseils externes auprès de la gérance")
})

test("plusieurs fonctions sont cumulables sans introduire de rôle technique", () => {
  const fd = new FormData()
  for (const f of ["chauffeur", "videaste", "chauffeur"]) fd.append("fonctions", f)
  assert.deepEqual(lireFonctions(fd), ["chauffeur", "videaste"])
  assert.equal(libelleFonctions(lireFonctions(fd)!), "Chauffeur, Vidéaste")
  assert.equal(libelleFonctions(lireFonctions(fd)!, { avecDepartement: true }), "Chauffeur (SUP), Vidéaste (DIG)")
  fd.append("fonctions", "super_admin")
  assert.equal(lireFonctions(fd), null)
})

test("le sélecteur partagé réaffiche les fonctions cumulées et leurs départements", () => {
  const html = renderToStaticMarkup(createElement(ChoixFonctions, { selection: ["chauffeur", "videaste"] }))
  const cases = html.match(/<input[^>]+>/g) ?? []
  assert.equal(cases.length, Constants.public.Enums.fonction_organigramme.length)
  assert.equal(cases.filter((c) => c.includes("checked")).length, 2)
  for (const id of ["chauffeur", "videaste"]) assert.ok(cases.some((c) => c.includes(`value="${id}"`) && c.includes("checked")))
  for (const nom of ["Supply et logistique", "Digital et technologies", "Conseils externes auprès de la gérance"]) {
    assert.ok(html.includes(nom))
  }
  assert.ok(cases.every((c) => c.includes('name="fonctions"')))
})
