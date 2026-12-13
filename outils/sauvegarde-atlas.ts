import { execFileSync } from "node:child_process"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parseEnv } from "node:util"
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { exporter, relire } from "./archive-atlas"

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
const coffre = { proteger: (b: Buffer) => dpapi("Protect", b), ouvrir: (b: Buffer) => dpapi("Unprotect", b) }

async function lancer() {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA) throw new Error("Windows requis")
  const [mode, source, dossier] = process.argv.slice(2)
  if (mode === "verifier" || mode === "extraire") {
    const bilan = await relire(source, coffre)
    if (mode === "extraire") {
      // Une extraction explicite uniquement dans un nouveau dossier, après vérification complète.
      const cible = resolve(dossier)
      await mkdir(cible, { mode: 0o700 })
      await relire(source, coffre, (nom, b) => writeFile(join(cible, nom), b, { flag: "wx", mode: 0o600 }))
    }
    console.log(bilan)
    return
  }
  if (mode !== "exporter" || !/^\d{4}-\d\d-\d\d$/.test(source)) throw new Error("Date invalide")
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
  const base = join(process.env.LOCALAPPDATA, "AtlasAfricaGroup", "Sauvegardes")
  await mkdir(base, { recursive: true })
  const destination = join(base, "atlas-" + source + "-" + randomUUID() + ".atlas")
  const temp = destination + ".partiel"
  const gzip = await charger("sauvegardes", source + "/atlas-" + source + ".json.gz")
  await exporter(temp, coffre, gzip, p => charger(p.bucket_id, p.name))
  const bilan = await relire(temp, coffre)
  if (bilan.date?.slice(0, 10) !== source) throw new Error("Date d'archive incohérente")
  await rename(temp, destination)
  console.log({ ...bilan, destination })
}
lancer().catch(() => {
  console.error("Opération interrompue. Vérifiez la date, les fichiers et le profil Windows. Une archive .partiel est inutilisable.")
  process.exitCode = 1
})
