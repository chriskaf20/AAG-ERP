/**
 * Restauration depuis une archive hebdomadaire (atlas-AAAA-MM-JJ.json.gz).
 * Ne touche à aucune base : produit un fichier SQL à relire puis à exécuter dans le SQL Editor.
 * Usage : npx tsx supabase/scripts/restaurer-sauvegarde.mts <archive.json.gz> [table1,table2] [--remplacer]
 *   sans liste : toutes les tables public ; --remplacer : vide chaque table avant réinsertion (delete, triggers suspendus),
 *   sinon les lignes déjà présentes sont conservées (on conflict do nothing).
 */
import { randomBytes } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"

const [archive, liste] = process.argv.slice(2).filter((a) => !a.startsWith("--"))
const remplacer = process.argv.includes("--remplacer")
if (!archive) {
  console.error("Usage : restaurer-sauvegarde.mts <archive.json.gz> [table1,table2] [--remplacer]")
  process.exit(1)
}
const contenu = JSON.parse(gunzipSync(readFileSync(archive)).toString("utf8")) as Record<string, unknown[]>
const tables = Object.keys(contenu)
  .filter((k) => k.startsWith("public."))
  .map((k) => k.slice(7))
  .filter((t) => !liste || liste.split(",").includes(t))

const tag = `j${randomBytes(6).toString("hex")}`
const sql = [
  `-- Restauration de ${archive} (${new Date().toISOString()}) — ${tables.length} table(s)`,
  "begin;",
  "-- Triggers d'immutabilité et contrôles de clés étrangères suspendus le temps de la transaction",
  "set local session_replication_role = replica;",
]
for (const t of tables) {
  const lignes = contenu[`public.${t}`]
  if (remplacer) sql.push(`delete from public.${t};`)
  if (!lignes.length) continue
  // Colonnes générées (montants calculés) exclues : la base les recalcule.
  sql.push(`do $d$ declare c text; begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into c from information_schema.columns
   where table_schema = 'public' and table_name = '${t}' and is_generated = 'NEVER';
  execute format('insert into public.%I (%s) overriding system value select %s from json_populate_recordset(null::public.%I, $1) on conflict do nothing', '${t}', c, c, '${t}')
    using $${tag}$${JSON.stringify(lignes)}$${tag}$::json;
end $d$;`)
}
sql.push("commit;")
const sortie = archive.replace(/\.json\.gz$/, "") + "-restauration.sql"
writeFileSync(sortie, sql.join("\n") + "\n")
console.log(`${sortie} : ${tables.length} table(s), ${tables.reduce((n, t) => n + contenu[`public.${t}`].length, 0)} ligne(s).`)
