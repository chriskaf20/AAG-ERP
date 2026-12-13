import { test } from "node:test"
import assert from "node:assert/strict"
import { gzipSync } from "node:zlib"
import { randomBytes } from "node:crypto"
import { readFile, writeFile, mkdtemp, unlink, rmdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { exporter, relire } from "../outils/archive-atlas"

test("export chiffré, récupération des pièces, clé incorrecte et corruption", async () => {
  const dossier = await mkdtemp(join(tmpdir(), "atlas-fictif-"))
  const fichier = join(dossier, "test.atlas")
  let cle = randomBytes(32)
  const coffre = { proteger(b: Buffer) { cle = Buffer.from(b); return Buffer.from("simulation") }, ouvrir: () => Buffer.from(cle) }
  const documents = ["pdf", "signature", "photo"].map(s => Buffer.from("donnée fictive " + s))
  const gzip = gzipSync(JSON.stringify({
    "auth.users": [], "public.clients": [{ id: "test" }], "public.factures": [], "public.dossiers": [],
    _bilan: { date: "2026-12-13", lignes: { clients: 1, factures: 0, dossiers: 0 } },
    "storage.inventaire": documents.map((b, i) => ({ bucket_id: "documents", name: String(i), taille: b.length })),
  }))
  try {
    await exporter(fichier, coffre, gzip, async p => documents[Number(p.name)])
    const archive = await readFile(fichier)
    assert.ok(!archive.includes(documents[1]) && !archive.includes(gzip) && !archive.includes(cle))
    const contenus: Buffer[] = []
    const bilan = await relire(fichier, coffre, async (_, b) => { contenus.push(b) })
    assert.equal(bilan.pieces, 3)
    assert.deepEqual(contenus, [gzip, ...documents])
    await assert.rejects(relire(fichier, { ouvrir: () => randomBytes(32) }))
    await writeFile(fichier, archive.subarray(0, -4))
    await assert.rejects(relire(fichier, coffre))
    archive[archive.length - 55] ^= 1
    await writeFile(fichier, archive)
    await assert.rejects(relire(fichier, coffre))
  } finally {
    await unlink(fichier).catch(() => undefined)
    await rmdir(dossier)
  }
})
