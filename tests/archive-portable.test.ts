import { test } from "node:test"
import assert from "node:assert/strict"
import { gzipSync, gunzipSync } from "node:zlib"
import { randomBytes } from "node:crypto"
import { mkdtemp, rm, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { PGlite } from "@electric-sql/pglite"
import { exporter, relire } from "../outils/archive-atlas"
import { coffrePortable } from "../outils/coffre-portable"

test("archive portable : autre environnement/clé, dossier et vrai fichier PNG récupérés", async () => {
  const dir = await mkdtemp(join(tmpdir(), "atlas-portable-"))
  const fichier = join(dir, "test.atlas")
  const cle = randomBytes(32)
  const photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: "green" } }).png().toBuffer()
  const dossier = { id: "dossier-1", client_id: "client-1" }
  const gzip = gzipSync(JSON.stringify({
    "auth.users": [], "public.clients": [{ id: "client-1" }], "public.factures": [], "public.dossiers": [dossier],
    _bilan: { date: "2026-12-25", lignes: { clients: 1, factures: 0, dossiers: 1 } },
    "storage.inventaire": [{ bucket_id: "dossiers", name: "dossier-1/photo.png", taille: photo.length }],
  }))
  // Marqueur de format seulement : la restauration d'un véritable pg_dump reste une recette PostgreSQL.
  const dumpFictif = Buffer.from("PGDMPsynthetique")
  const copie = new PGlite()
  try {
    await exporter(fichier, coffrePortable(cle), gzip, async () => photo, dumpFictif)
    const archive = await readFile(fichier)
    assert(!archive.includes(photo) && !archive.includes(cle) && !archive.includes(dumpFictif))
    const pieces = new Map<string, Buffer>()
    const bilan = await relire(fichier, coffrePortable(Buffer.from(cle)), async (nom, b) => { pieces.set(nom, b) })
    assert.equal(bilan.dumpInclus, true)
    assert.deepEqual(pieces.get("piece-0"), photo)
    assert.deepEqual(pieces.get("base.dump"), dumpFictif)
    const recu = JSON.parse(gunzipSync(pieces.get("donnees.json.gz")!).toString())
    await copie.exec("create table clients(id text primary key); create table dossiers(id text primary key,client_id text references clients(id)); create table documents(dossier_id text references dossiers(id),contenu bytea);")
    await copie.query("insert into clients values ($1)", [recu["public.clients"][0].id])
    await copie.query("insert into dossiers values ($1,$2)", [recu["public.dossiers"][0].id, recu["public.dossiers"][0].client_id])
    await copie.query("insert into documents values ($1,$2)", [dossier.id, new Uint8Array(pieces.get("piece-0")!)])
    const r = await copie.query<{ id: string; taille: number }>("select d.id,octet_length(p.contenu) taille from documents p join dossiers d on d.id=p.dossier_id join clients c on c.id=d.client_id")
    assert.deepEqual(r.rows, [{ id: dossier.id, taille: photo.length }])
    await assert.rejects(relire(fichier, coffrePortable(randomBytes(32))))
    assert.throws(() => coffrePortable(Buffer.alloc(31)))
  } finally { await copie.close(); cle.fill(0); await rm(dir, { recursive: true, force: true }) }
})
