import assert from "node:assert/strict"
import { test } from "node:test"

import { a, aRoleDeGestion, permissionsDe, PERMISSIONS, ROLE_PERMISSIONS, ROLES, transitionsManuelles } from "../src/lib/permissions"

test("chaque permission de la matrice existe", () => {
  for (const r of ROLES) for (const p of ROLE_PERMISSIONS[r]) assert.ok(PERMISSIONS.includes(p), `${r} → ${p}`)
})

test("les cinq rôles couvrent les actions approuvées", () => {
  assert.deepEqual(ROLES, ["super_admin", "gerant", "responsable_departement", "daf", "client"])
  const autorises = (p: Parameters<typeof a>[1]) => ROLES.filter(r => a(ROLE_PERMISSIONS[r], p))
  assert.deepEqual(autorises("admin.users"), ["super_admin"])
  assert.deepEqual(autorises("achats.validate"), ["super_admin", "gerant"])
  assert.deepEqual(autorises("devis.validate"), ["super_admin", "gerant"])
  assert.deepEqual(autorises("achats.write"), ["super_admin", "responsable_departement"])
  assert.deepEqual(autorises("rh.personnel"), ["super_admin", "daf"])
  assert.deepEqual(autorises("paiements.write"), ["super_admin", "daf"])
  assert.deepEqual(ROLE_PERMISSIONS.super_admin, PERMISSIONS)
  assert.deepEqual(ROLE_PERMISSIONS.client, [])
})

test("chaque combinaison cumule exactement les permissions de ses rôles", () => {
  for (let masque = 1; masque < 2 ** ROLES.length; masque++) {
    const roles = ROLES.filter((_, i) => (masque & (1 << i)) !== 0)
    const attendues = PERMISSIONS.filter(p => roles.some(r => ROLE_PERMISSIONS[r].includes(p)))
    assert.deepEqual(permissionsDe([...roles, ...roles]), attendues)
    assert.equal(aRoleDeGestion(roles, "gerant"), roles.includes("gerant") || roles.includes("super_admin"))
  }
})

test("transitions manuelles selon les droits sur le dossier", () => {
  const aucun = { verify: false, decide: false, execution_write: false, reception_write: false }
  assert.deepEqual(transitionsManuelles("nouveau", { ...aucun, verify: true }), ["en_verification"])
  assert.deepEqual(transitionsManuelles("nouveau", { ...aucun, decide: true }), ["classe_sans_suite"])
  assert.deepEqual(transitionsManuelles("devis_envoye", aucun), [])
  assert.deepEqual(transitionsManuelles("en_lancement", { ...aucun, execution_write: true }), ["en_cours"])
  assert.deepEqual(transitionsManuelles("en_cours", { ...aucun, execution_write: true }), ["livre"])
  assert.deepEqual(transitionsManuelles("livre", { ...aucun, reception_write: true }), ["reserves", "receptionne_a_facturer"])
  assert.deepEqual(transitionsManuelles("livre", { ...aucun, execution_write: true }), [])
})
