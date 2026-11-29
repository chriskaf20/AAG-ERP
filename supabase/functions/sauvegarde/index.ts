// Sauvegarde hebdomadaire (cron) : export JSON de toutes les tables du schéma public,
// des comptes (id, email, rôles techniques) et de l'inventaire Storage, dans le bucket privé
// « sauvegardes » (dossier AAAA-MM-JJ). Conserve les 12 dernières sauvegardes.
// Appelée par pg_cron (pg_net) avec l'en-tête x-cron-secret.
import { createClient } from "jsr:@supabase/supabase-js@2"
import postgres from "npm:postgres@3.4.5"

const CONSERVER = 12

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET")
  if (!secret || req.headers.get("x-cron-secret") !== secret) {
    return new Response("Non autorisé", { status: 401 })
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  })
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false })
  const jour = new Date().toISOString().slice(0, 10)
  const bilan: Record<string, number> = {}
  try {
    const tables = await sql<{ tablename: string }[]>`
      select tablename from pg_tables where schemaname = 'public' order by tablename`
    for (const { tablename } of tables) {
      const lignes = await sql`select * from ${sql("public." + tablename)}`
      bilan[tablename] = lignes.length
      await deposer(db, `${jour}/public/${tablename}.json`, lignes)
    }
    const comptes = await sql`
      select id, email, created_at, last_sign_in_at, banned_until, raw_user_meta_data from auth.users order by created_at`
    await deposer(db, `${jour}/auth/users.json`, comptes)
    const fichiers = await sql`
      select bucket_id, name, metadata->>'size' as taille, created_at from storage.objects
       where bucket_id <> 'sauvegardes' order by bucket_id, name`
    await deposer(db, `${jour}/storage/inventaire.json`, fichiers)
    await deposer(db, `${jour}/bilan.json`, { date: new Date().toISOString(), lignes: bilan })

    // Rotation : on garde les CONSERVER sauvegardes les plus récentes.
    const { data: dossiers } = await db.storage.from("sauvegardes").list("", { limit: 1000, sortBy: { column: "name", order: "desc" } })
    for (const d of (dossiers ?? []).filter((e) => e.id === null && /^\d{4}-\d{2}-\d{2}$/.test(e.name)).slice(CONSERVER)) {
      await vider(db, d.name)
    }
    return Response.json({ ok: true, jour, tables: Object.keys(bilan).length })
  } catch (e) {
    console.error("Sauvegarde échouée", e)
    return Response.json({ ok: false, erreur: (e as Error).message }, { status: 500 })
  } finally {
    await sql.end()
  }
})

async function deposer(db: ReturnType<typeof createClient>, chemin: string, contenu: unknown) {
  const { error } = await db.storage
    .from("sauvegardes")
    .upload(chemin, new Blob([JSON.stringify(contenu)], { type: "application/json" }), { upsert: true })
  if (error) throw new Error(`${chemin} : ${error.message}`)
}

async function vider(db: ReturnType<typeof createClient>, dossier: string) {
  const { data } = await db.storage.from("sauvegardes").list(dossier, { limit: 1000 })
  for (const e of data ?? []) {
    const chemin = `${dossier}/${e.name}`
    if (e.id === null) await vider(db, chemin)
    else await db.storage.from("sauvegardes").remove([chemin])
  }
}
