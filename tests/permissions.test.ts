import assert from "node:assert/strict"
import { test } from "node:test"

import { a, aRoleDeGestion, permissionsDe, PERMISSIONS, ROLE_PERMISSIONS, ROLES, transitionsManuelles } from "../src/lib/permissions"

test("chaque permission de la matrice existe", () => {
  for (const r of ROLES) for (const p of ROLE_PERMISSIONS[r]) assert.ok(PERMISSIONS.includes(p), `${r} → ${p}`)
})

test("admin_systeme : administration uniquement", () => {
  assert.deepEqual(permissionsDe(["admin_systeme"]), ["admin.users", "admin.settings", "audit.read"])
})

test("devis.send : super_admin, gérant et responsable de département uniquement", () => {
  const avec = ROLES.filter((r) => ROLE_PERMISSIONS[r].includes("devis.send"))
  assert.deepEqual(avec, ["super_admin", "gerant", "responsable_departement"])
})

test("décision et validation : super_admin et gérant uniquement", () => {
  for (const perm of ["dossiers.decide", "devis.validate"] as const) {
    assert.deepEqual(ROLES.filter((r) => ROLE_PERMISSIONS[r].includes(perm)), ["super_admin", "gerant"])
  }
})

test("agent terrain : périmètre affecté ; client : aucun accès interne", () => {
  assert.deepEqual(permissionsDe(["agent_terrain"]), ["dossiers.read_assigned", "missions.read_assigned", "missions.report"])
  assert.deepEqual(permissionsDe(["client"]), [])
})

test("associé : rapports agrégés, marges et missions affectées", () => {
  assert.deepEqual(permissionsDe(["associe"]), ["marges.read", "reports.read"])
})

test("DAF : lit tous les dossiers sans les modifier", () => {
  const p = permissionsDe(["daf"])
  assert.ok(a(p, "dossiers.read_all") && a(p, "paiements.write") && a(p, "normalisation.write"))
  assert.ok(!a(p, "dossiers.create") && !a(p, "dossiers.verify") && !a(p, "devis.write"))
})

test("union multi-rôle : responsable de dossier + acheteur", () => {
  const p = permissionsDe(["responsable_dossier", "acheteur"])
  assert.equal(p.length, 17)
  assert.ok(a(p, "dossiers.read_own") && a(p, "dossiers.read_dept"))
  assert.ok(!a(p, "devis.send"))
})

test("union multi-rôle : gérant + admin_systeme = permissions du gérant", () => {
  assert.deepEqual(permissionsDe(["gerant", "admin_systeme"]), permissionsDe(["gerant"]))
  assert.equal(permissionsDe(["gerant", "admin_systeme"]).length, 31)
})

test("union : ordre stable et sans doublon", () => {
  const p = permissionsDe(["acheteur", "responsable_dossier", "acheteur"])
  assert.equal(new Set(p).size, p.length)
  assert.deepEqual(p, PERMISSIONS.filter((x) => p.includes(x)))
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

test("RH : données sensibles pour gérant, responsable RH et DAF ; écriture pour gérant et RH", () => {
  const avec = (perm: Parameters<typeof a>[1]) =>
    (["gerant", "associe", "directeur_operations", "daf", "responsable_rh", "agent_terrain"] as const).filter((r) => a(permissionsDe([r]), perm))
  assert.deepEqual(avec("rh.personnel"), ["gerant", "daf", "responsable_rh"])
  assert.deepEqual(avec("rh.write"), ["gerant", "responsable_rh"])
  assert.deepEqual(avec("rh.read"), ["gerant", "directeur_operations", "daf", "responsable_rh"])
})

test("super_admin : toutes les permissions ; admin_systeme reste technique", () => {
  assert.equal(permissionsDe(["super_admin"]).length, PERMISSIONS.length)
  assert.ok(!a(permissionsDe(["admin_systeme"]), "rh.personnel") && !a(permissionsDe(["admin_systeme"]), "factures.write"))
})

test("héritage des droits de gestion pour chacun des treize rôles", () => {
  for (const role of ROLES) {
    assert.equal(aRoleDeGestion([role], "gerant"), ["super_admin", "gerant"].includes(role), role)
    assert.equal(aRoleDeGestion([role], "admin_systeme"), ["super_admin", "admin_systeme"].includes(role), role)
  }
})
