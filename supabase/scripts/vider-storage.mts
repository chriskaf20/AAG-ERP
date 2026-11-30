/**
 * Passage en production, étape préalable : supprime tous les fichiers des buckets métier
 * (clients, dossiers, terrain, rh) via l'API Storage. Le bucket « sauvegardes » n'est jamais touché.
 * Usage : npx tsx supabase/scripts/vider-storage.mts            (inventaire seul)
 *         npx tsx supabase/scripts/vider-storage.mts --confirmer (suppression)
 * Lit NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY dans .env.local.
 */
import { readFileSync } from "node:fs"
import { createClient } from "@supabase/supabase-js"

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trimStart().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")])
)
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const BUCKETS = ["clients", "dossiers", "terrain", "rh"]
const confirmer = process.argv.includes("--confirmer")

async function lister(bucket: string, dossier = ""): Promise<string[]> {
  const chemins: string[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(dossier, { limit: 1000, offset })
    if (error) throw new Error(`${bucket}/${dossier} : ${error.message}`)
    for (const e of data) {
      const chemin = dossier ? `${dossier}/${e.name}` : e.name
      if (e.id === null) chemins.push(...(await lister(bucket, chemin)))
      else chemins.push(chemin)
    }
    if (data.length < 1000) return chemins
  }
}

let total = 0
for (const bucket of BUCKETS) {
  const chemins = await lister(bucket)
  total += chemins.length
  console.log(`${bucket} : ${chemins.length} fichier(s)`)
  if (!confirmer) continue
  for (let i = 0; i < chemins.length; i += 100) {
    const { error } = await supabase.storage.from(bucket).remove(chemins.slice(i, i + 100))
    if (error) throw new Error(`${bucket} : ${error.message}`)
  }
}
console.log(confirmer ? `${total} fichier(s) supprimé(s).` : "Inventaire seul : relancer avec --confirmer pour supprimer.")
