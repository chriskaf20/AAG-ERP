import { execFileSync } from "node:child_process"
import { mkdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises"
import { join, relative, resolve, isAbsolute } from "node:path"
import { parseEnv } from "node:util"
import { randomBytes, randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { exporter, relire, type Piece } from "./archive-atlas"
import { coffrePortable } from "./coffre-portable"

function dpapi(action: "Protect" | "Unprotect", valeur: Buffer) {
  // Aucun secret dans les arguments, les variables d'environnement ou les journaux.
  const code = `$ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security
    $b = [Convert]::FromBase64String([Console]::ReadLine())
    $r = [System.Security.Cryptography.ProtectedData]::${action}($b,$null,'CurrentUser')
    [Console]::Write([Convert]::ToBase64String($r))`
  const shell = join(process.env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
  const sortie = execFileSync(shell, ["-NoProfile", "-NonInteractive", "-Command", code], {
    input: valeur.toString("base64") + "\n", windowsHide: true, encoding: "utf8", stdio: ["pipe","pipe","pipe"],
  })
  return Buffer.from(sortie, "base64")
}
const coffreWindows = { proteger: (b: Buffer) => dpapi("Protect", b), ouvrir: (b: Buffer) => dpapi("Unprotect", b) }

const options = process.argv.slice(2)
const portable = options.includes("--portable")
const indexDump = options.indexOf("--dump")
const dumpFichier = indexDump >= 0 ? options[indexDump + 1] : undefined
const argumentsMode = options.filter((a, i) => a !== "--portable" && a !== "--dump" && (indexDump < 0 || i !== indexDump + 1))

function estDans(dossier: string, fichier: string) {
  const rel = relative(dossier, fichier)
  return rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith("../") && !rel.startsWith("..\\"))
}

async function lancer() {
  const [mode, source, dossier] = argumentsMode
  if (mode === "generer-cle") {
    if (!source || !isAbsolute(source) || estDans(process.cwd(), resolve(source)) || !source.endsWith(".atlas-key"))
      throw new Error("Chemin absolu .atlas-key hors du dépôt requis")
    const cle = randomBytes(32)
    try { await writeFile(resolve(source), cle, { flag: "wx", mode: 0o600 }) } finally { cle.fill(0) }
    console.log("Clé de récupération créée. Conservez-la séparément des archives, dans un coffre sécurisé.")
    return
  }
  const cleFichier = process.env.ATLAS_BACKUP_KEY_FILE
  if (!portable && (process.platform !== "win32" || !process.env.LOCALAPPDATA)) throw new Error("Windows requis ou option --portable")
  if (portable && !cleFichier) throw new Error("ATLAS_BACKUP_KEY_FILE requis")
  const cle = portable ? await readFile(await realpath(cleFichier!)) : null
  try {
    const coffre = cle ? coffrePortable(cle) : coffreWindows
    await traiterMode(mode, source, dossier, coffre, cleFichier)
  } finally { cle?.fill(0) }
}

async function traiterMode(mode: string, source: string, dossier: string, coffre: typeof coffreWindows, cleFichier?: string) {
  if (mode === "verifier" || mode === "extraire") {
    const bilan = await relire(source, coffre)
    if (mode === "extraire") {
      // Une extraction explicite uniquement dans un nouveau dossier, après vérification complète.
      if (!dossier) throw new Error("Nouveau dossier requis")
      const cible = resolve(dossier)
      await mkdir(cible, { mode: 0o700 })
      await relire(source, coffre, (nom, b) => writeFile(join(cible, nom), b, { flag: "wx", mode: 0o600 }))
    }
    console.log(bilan)
    return
  }
  if (mode !== "exporter" || !/^\d{4}-\d\d-\d\d$/.test(source)) throw new Error("Date invalide")
  if (portable && !dossier) throw new Error("Dossier externe autorisé requis")
  if (indexDump >= 0 && !dumpFichier) throw new Error("Fichier dump requis")
  const env = parseEnv(await readFile(".env.local","utf8"))
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  if (url !== "https://washvttijowldzckfamu.supabase.co") throw new Error("Projet inattendu")
  const cleServeur = env.SUPABASE_SERVICE_ROLE_KEY
  if (!cleServeur) throw new Error("Configuration manquante")
  const db = createClient(url, cleServeur, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: "error" }) },
  })
  async function charger(bucket: string, nom: string) {
    const { data, error } = await db.storage.from(bucket).download(nom)
    if (error || !data) throw new Error("Téléchargement incomplet")
    return Buffer.from(await data.arrayBuffer())
  }
  const base = portable ? await realpath(dossier) : join(process.env.LOCALAPPDATA!, "AtlasAfricaGroup", "Sauvegardes")
  await mkdir(base, { recursive: true })
  if (portable && cleFichier && estDans(base, await realpath(cleFichier))) throw new Error("La clé doit rester hors du dossier des sauvegardes")
  // Le dump custom est créé sur le poste autorisé, à partir du même point de sauvegarde en maintenance.
  let dump: Buffer | undefined
  if (dumpFichier) {
    if ((await stat(dumpFichier)).size > 512 * 1024 * 1024 - 28) throw new Error("Dump trop volumineux pour ce format")
    // Lecture du catalogue du dump uniquement : aucune connexion ou restauration.
    const catalogue = execFileSync("pg_restore", ["--list", dumpFichier], { encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] })
    for (const table of ["public dossiers", "auth users", "storage objects", "atlas_prive sauvegardes"]) {
      if (!catalogue.includes(`TABLE DATA ${table} `)) throw new Error("Dump incomplet")
    }
    if (!catalogue.includes("FUNCTION atlas_regles ")) throw new Error("Règles SQL absentes du dump")
    dump = await readFile(dumpFichier)
  }
  const destination = join(base, "atlas-" + source + "-" + randomUUID() + ".atlas")
  const temp = destination + ".partiel"
  let gzip: Buffer | undefined
  async function chargerPiece(p: Piece) {
    if (!p.etag && !p.version && !p.updated_at) {
      if (portable) throw new Error("Inventaire ancien sans empreinte/version : générer une nouvelle sauvegarde")
      return charger(p.bucket_id, p.name)
    }
    const bucket = db.storage.from(p.bucket_id)
    const verifier = async () => {
      const { data, error } = await bucket.info(p.name)
      const etag = (e: string | null | undefined) => e?.replace(/^"|"$/g, "")
      if (error || !data || data.size !== Number(p.taille)
        || (p.etag && etag(data.etag) !== etag(p.etag))
        || (!p.etag && p.version && data.version !== p.version)
        || (!p.etag && !p.version && p.updated_at && Date.parse(data.lastModified ?? data.updatedAt ?? "") !== Date.parse(p.updated_at))) {
        throw new Error("Une pièce a changé depuis l’inventaire")
      }
    }
    await verifier()
    const b = await charger(p.bucket_id, p.name)
    await verifier()
    return b
  }
  try {
    gzip = await charger("sauvegardes", source + "/atlas-" + source + ".json.gz")
    await exporter(temp, coffre, gzip, chargerPiece, dump)
  } finally { dump?.fill(0); gzip?.fill(0) }
  const bilan = await relire(temp, coffre)
  if (bilan.date?.slice(0, 10) !== source) throw new Error("Date d'archive incohérente")
  await rename(temp, destination)
  console.log({ ...bilan, destination })
}
lancer().catch(() => {
  console.error("Opération interrompue. Vérifiez la date, les fichiers, la clé de récupération et le dossier autorisé. Une archive .partiel est inutilisable.")
  process.exitCode = 1
})
