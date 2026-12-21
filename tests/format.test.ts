import assert from "node:assert/strict"
import test from "node:test"
import { formatDepuis, formatJour } from "../src/lib/format"

test("formatDepuis compte les jours civils de Lubumbashi", () => {
  const maintenant = new Date("2026-12-21T21:30:00Z") // 23 h 30 à Lubumbashi
  assert.equal(formatDepuis("2026-12-21", maintenant), "aujourd’hui")
  assert.equal(formatDepuis("2026-12-20", maintenant), "hier")
  assert.equal(formatDepuis("2026-12-18", maintenant), "il y a 3 jours")
  // 00 h 30 le lendemain à Lubumbashi : date future, affichée en clair
  assert.equal(formatDepuis("2026-12-21T22:30:00Z", maintenant), "22 déc. 2026")
  assert.equal(formatDepuis("2026-11-01", maintenant), "1 nov. 2026")
  assert.equal(formatDepuis(null, maintenant), "—")
})

test("formatJour donne le jour en toutes lettres avec majuscule", () => {
  assert.equal(formatJour(new Date("2026-12-21T10:00:00Z")), "Lundi 21 décembre")
})
