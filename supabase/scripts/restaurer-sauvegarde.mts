/**
 * Restauration depuis une archive hebdomadaire (atlas-AAAA-MM-JJ.json.gz).
 * Ne touche à aucune base : produit un fichier SQL à relire puis à exécuter dans le SQL Editor.
 * Usage : npx tsx supabase/scripts/restaurer-sauvegarde.mts <archive.json.gz> [table1,table2] [--remplacer]
 *   sans liste : toutes les tables public ; --remplacer : vide chaque table avant réinsertion (delete, triggers suspendus),
 *   sinon les lignes déjà présentes sont conservées (on conflict do nothing).
 */
import { readFileSync, writeFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { construireRestauration } from "../../outils/restauration-atlas"

const [archive, liste] = process.argv.slice(2).filter((a) => !a.startsWith("--"))
const remplacer = process.argv.includes("--remplacer")
if (!archive) {
  console.error("Usage : restaurer-sauvegarde.mts <archive.json.gz> [table1,table2] [--remplacer]")
  process.exit(1)
}
const contenu = JSON.parse(gunzipSync(readFileSync(archive)).toString("utf8")) as Record<string, unknown>
const resultat = construireRestauration(contenu, { tables: liste?.split(","), remplacer })
const sortie = archive.replace(/\.json\.gz$/, "") + "-restauration.sql"
writeFileSync(sortie, "-- Restauration à effectuer uniquement sur la copie de recette validée.\n" + resultat.sql, { flag: "wx", mode: 0o600 })
console.log(`${sortie} : ${resultat.tables} table(s), ${resultat.lignes} ligne(s)`)
