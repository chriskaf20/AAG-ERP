import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"
import { open, type FileHandle } from "node:fs/promises"
import { gunzipSync } from "node:zlib"
import { strict as assert } from "node:assert"

export type Piece = { bucket_id: string; name: string; taille: string | number; etag?: string | null; version?: string | null; updated_at?: string | null }
type Coffre = { proteger: (cle: Buffer) => Buffer; ouvrir: (bloc: Buffer) => Buffer }
const signatureV1 = Buffer.from("ATLAS01\n")
const signatureV2 = Buffer.from("ATLAS02\n")
const limite = 512 * 1024 * 1024

function entier(n: number) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}

function inventaire(gzip: Buffer) {
  const contenu = JSON.parse(gunzipSync(gzip, { maxOutputLength: limite }).toString("utf8"))
  const pieces: Piece[] = contenu["storage.inventaire"]
  assert(Array.isArray(pieces) && Array.isArray(contenu["auth.users"]))
  const tables = Object.keys(contenu._bilan.lignes)
  assert(tables.includes("dossiers") && tables.includes("factures") && tables.includes("clients"))
  for (const t of tables) {
    const lignes = contenu["public." + t]
    assert(Array.isArray(lignes) && lignes.length === contenu._bilan.lignes[t])
  }
  const noms = new Set<string>()
  for (const p of pieces) {
    assert(/^[a-zA-Z0-9_-]+$/.test(p.bucket_id) && p.bucket_id !== "sauvegardes")
    assert(typeof p.name === "string" && !p.name.includes("\\") && p.name.split("/").every(s => s && s !== "." && s !== ".."))
    assert(p.taille != null && Number.isSafeInteger(Number(p.taille)) && Number(p.taille) >= 0 && Number(p.taille) < limite - 28)
    const id = p.bucket_id + "/" + p.name
    assert(!noms.has(id))
    noms.add(id)
  }
  return { pieces, tables: tables.length, date: contenu._bilan.date }
}

async function lire(f: FileHandle, n: number) {
  assert(n > 0 && n <= limite)
  const bloc = Buffer.alloc(n)
  for (let pos = 0; pos < n;) {
    const { bytesRead } = await f.read(bloc, pos, n - pos)
    assert(bytesRead > 0, "Archive incomplète")
    pos += bytesRead
  }
  return bloc
}

// Un seul fichier en mémoire à la fois. Les indices authentifiés imposent l'ordre
// des pièces. Le bloc final confirme que le téléchargement est allé à son terme.
export async function exporter(fichier: string, coffre: Coffre, gzip: Buffer, charger: (p: Piece) => Promise<Buffer>, dump?: Buffer) {
  if (dump) assert(dump.length > 5 && dump.subarray(0, 5).toString() === "PGDMP", "Dump PostgreSQL custom invalide")
  const signature = dump ? signatureV2 : signatureV1
  const { pieces } = inventaire(gzip)
  const cle = randomBytes(32)
  const f = await open(fichier, "wx", 0o600)
  try {
    const enveloppe = coffre.proteger(cle)
    await f.writeFile(Buffer.concat([signature, entier(enveloppe.length), enveloppe]))
    let index = 0
    const ecrire = async (contenu: Buffer) => {
      assert(contenu.length + 28 <= limite)
      const iv = randomBytes(12)
      const c = createCipheriv("aes-256-gcm", cle, iv)
      c.setAAD(Buffer.concat([signature, entier(index++)]))
      const chiffre = c.update(contenu)
      c.final()
      await f.writeFile(Buffer.concat([entier(28 + chiffre.length), iv, c.getAuthTag(), chiffre]))
    }
    await ecrire(gzip)
    for (const p of pieces) {
      const b = await charger(p)
      assert.equal(b.length, Number(p.taille))
      await ecrire(b)
    }
    if (dump) await ecrire(dump)
    await ecrire(createHash("sha256").update(gzip).digest())
    await f.sync()
  } finally {
    cle.fill(0)
    await f.close()
  }
}

export async function relire(fichier: string, coffre: Pick<Coffre, "ouvrir">,
  traiter?: (nom: string, contenu: Buffer) => Promise<void>) {
  const f = await open(fichier, "r")
  let cle: Buffer | undefined
  try {
    const signature = await lire(f, signatureV1.length)
    assert(signature.equals(signatureV1) || signature.equals(signatureV2), "Format d’archive inconnu")
    const baseComplete = signature.equals(signatureV2)
    const longueur = (await lire(f, 4)).readUInt32BE()
    assert(longueur <= 8192)
    const key = cle = coffre.ouvrir(await lire(f, longueur))
    let index = 0
    const dechiffrer = async () => {
      const bloc = await lire(f, (await lire(f, 4)).readUInt32BE())
      assert(bloc.length >= 28)
      const d = createDecipheriv("aes-256-gcm", key, bloc.subarray(0, 12))
      d.setAAD(Buffer.concat([signature, entier(index++)]))
      d.setAuthTag(bloc.subarray(12, 28))
      const clair = d.update(bloc.subarray(28))
      d.final()
      return clair
    }
    const gzip = await dechiffrer()
    const { pieces, tables, date } = inventaire(gzip)
    await traiter?.("donnees.json.gz", gzip)
    for (const [i, piece] of pieces.entries()) {
      const b = await dechiffrer()
      assert.equal(b.length, Number(piece.taille))
      // Nom généré localement. La correspondance est dans storage.inventaire.
      await traiter?.("piece-" + i, b)
    }
    if (baseComplete) {
      const dump = await dechiffrer()
      assert(dump.length > 5 && dump.subarray(0, 5).toString() === "PGDMP", "Dump PostgreSQL custom invalide")
      await traiter?.("base.dump", dump)
    }
    assert((await dechiffrer()).equals(createHash("sha256").update(gzip).digest()))
    assert.equal((await f.read(Buffer.alloc(1))).bytesRead, 0)
    return { date, tables, pieces: pieces.length, dumpInclus: baseComplete }
  } finally {
    cle?.fill(0)
    await f.close()
  }
}
