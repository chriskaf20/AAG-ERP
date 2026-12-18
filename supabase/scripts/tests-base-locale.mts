/**
 * Tests de base sans Docker ni base distante : PGlite (Postgres compilé en WebAssembly) rejoue
 * toutes les migrations, charge le jeu de démo puis exécute les tests pgTAP de supabase/tests.
 * La base vit en mémoire et disparaît à la fin : la base principale n'est jamais touchée.
 * Usage : npm run test:db              (tous les tests)
 *         npm run test:db -- 37        (fichiers dont le nom contient « 37 »)
 */
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { PGlite } from "@electric-sql/pglite"
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto"

const RACINE = "supabase"
const filtre = process.argv[2] ?? ""
const debut = performance.now()

// Extensions indisponibles dans PGlite : remplacées par simulation-supabase.sql
const adapter = (sql: string) => sql.replace(/create extension if not exists (pg_cron|pg_net|pgtap)[^;]*;/gi, "")
const lire = (...chemin: string[]) => adapter(readFileSync(join(...chemin), "utf8"))
const fichiersSql = (dossier: string) => readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort()

async function charger(db: PGlite, etape: string, chemin: string[]) {
  try {
    await db.exec(lire(...chemin))
  } catch (e) {
    console.error(`✗ ${etape} ${chemin.at(-1)} : ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
}

const db = new PGlite({ extensions: { pgcrypto } })
await charger(db, "simulation", [RACINE, "scripts", "base-locale", "simulation-supabase.sql"])

const migrations = fichiersSql(join(RACINE, "migrations"))
for (const f of migrations) await charger(db, "migration", [RACINE, "migrations", f])

// Jeu de démo : mêmes fichiers et même ordre que [db.seed] dans config.toml
const config = readFileSync(join(RACINE, "config.toml"), "utf8")
const seeds = [...(config.match(/^sql_paths\s*=\s*\[([^\]]*)\]/m)?.[1] ?? "").matchAll(/"\.\/([^"]+)"/g)].map((m) => m[1]!)
for (const f of seeds) await charger(db, "jeu de démo", [RACINE, f])
console.log(`${migrations.length} migrations et ${seeds.length} fichiers de démo chargés\n`)

let total = 0
let echecs = 0
for (const f of fichiersSql(join(RACINE, "tests")).filter((f) => f.includes(filtre))) {
  const lignes: string[] = []
  try {
    for (const r of await db.exec(lire(RACINE, "tests", f))) {
      for (const ligne of r.rows) {
        const v = Object.values(ligne as Record<string, unknown>)[0]
        if (typeof v === "string" && /^(not )?ok /.test(v)) lignes.push(v)
      }
    }
  } catch (e) {
    lignes.push(`not ok - erreur SQL : ${e instanceof Error ? e.message : String(e)}`)
    await db.exec("rollback").catch(() => {})
  }
  const ko = lignes.filter((l) => l.startsWith("not ok"))
  total += lignes.length
  echecs += ko.length
  console.log(`${ko.length ? "✗" : "✓"} ${f} : ${lignes.length - ko.length}/${lignes.length}`)
  for (const l of ko) console.log("    " + l.replace(/\n/g, "\n    "))
}

const duree = ((performance.now() - debut) / 1000).toFixed(0)
console.log(`\n${total - echecs}/${total} vérifications réussies en ${duree} s`)
await db.close()
process.exit(echecs || total === 0 ? 1 : 0)
