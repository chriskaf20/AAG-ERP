// Sauvegarde hebdomadaire (cron) : export JSON de toutes les tables du schéma public,
// des comptes (id, email, rôles techniques) et de l'inventaire Storage, dans le bucket privé
// « sauvegardes » (dossier AAAA-MM-JJ). Conserve les 12 dernières sauvegardes.
// Le lien du JSON est envoyé aux administrateurs. La copie hors site complète et chiffrée
// est effectuée avec l’outil portable, dans un dossier externe approuvé.
// Appelée par pg_cron (pg_net) avec l'en-tête x-cron-secret.
import { createClient } from "jsr:@supabase/supabase-js@2"
import postgres from "npm:postgres@3.4.5"

const CONSERVER = 12
const FROM = Deno.env.get("RESEND_FROM") ?? "facturation@atlasafricagroup.com"
const APP_URL = new URL(Deno.env.get("NEXT_PUBLIC_SITE_URL")!.trim()).origin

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
  const complet: Record<string, unknown> = {}
  try {
    // Toutes les lignes et l’inventaire proviennent du même instant SQL, sans écriture ni verrou long de Storage.
    const snapshot = await sql.begin("isolation level repeatable read read only", async (tx) => {
      const tables = await tx<{ tablename: string }[]>`
        select tablename from pg_tables where schemaname = 'public' order by tablename`
      for (const { tablename } of tables) {
        const lignes = await tx`select * from ${tx("public." + tablename)}`
        bilan[tablename] = lignes.length
        complet[`public.${tablename}`] = lignes
      }
      const comptes = await tx`
        select id, email, created_at, last_sign_in_at, banned_until, raw_user_meta_data from auth.users order by created_at`
      const fichiers = await tx`
        select bucket_id, name, metadata->>'size' as taille, metadata->>'eTag' as etag,
               version, created_at, updated_at from storage.objects
         where bucket_id <> 'sauvegardes' order by bucket_id, name`
      const [{ date }] = await tx`select transaction_timestamp() as date`
      return { comptes, fichiers, date: new Date(date).toISOString() }
    })
    for (const tablename of Object.keys(bilan)) await deposer(db, `${jour}/public/${tablename}.json`, complet[`public.${tablename}`])
    await deposer(db, `${jour}/auth/users.json`, snapshot.comptes)
    await deposer(db, `${jour}/storage/inventaire.json`, snapshot.fichiers)
    const meta = { date: snapshot.date, lignes: bilan }
    await deposer(db, `${jour}/bilan.json`, meta)

    // Fichier unique compressé pour la copie hors site (références/version des pièces).
    complet["auth.users"] = snapshot.comptes
    complet["storage.inventaire"] = snapshot.fichiers
    complet["_bilan"] = meta
    const gz = await new Response(
      new Blob([JSON.stringify(complet)]).stream().pipeThrough(new CompressionStream("gzip"))
    ).arrayBuffer()
    const archive = `${jour}/atlas-${jour}.json.gz`
    const { error: errArchive } = await db.storage
      .from("sauvegardes")
      .upload(archive, new Blob([gz], { type: "application/gzip" }), { upsert: true, contentType: "application/gzip" })
    if (errArchive) throw new Error(`${archive} : ${errArchive.message}`)
    const { error: errRegistre } = await db.rpc("enregistrer_sauvegarde", { p_jour: jour, p_chemin: archive, p_taille: gz.byteLength })
    if (errRegistre) throw new Error(`registre : ${errRegistre.message}`)
    const envoi = await envoyerLien(db, sql, archive, gz.byteLength)

    // Rotation : on garde les CONSERVER sauvegardes les plus récentes.
    const { data: dossiers } = await db.storage.from("sauvegardes").list("", { limit: 1000, sortBy: { column: "name", order: "desc" } })
    for (const d of (dossiers ?? []).filter((e) => e.id === null && /^\d{4}-\d{2}-\d{2}$/.test(e.name)).slice(CONSERVER)) {
      await vider(db, d.name)
    }
    return Response.json({ ok: true, jour, tables: Object.keys(bilan).length, envoi })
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

/** Lien vers l'ERP (connexion + 2FA, téléchargement enregistré) envoyé aux administrateurs actifs. */
async function envoyerLien(_db: ReturnType<typeof createClient>, sql: ReturnType<typeof postgres>, archive: string, taille: number) {
  const lien = { signedUrl: `${APP_URL}/sauvegardes/${archive.slice(0, 10)}` }
  const administrateurs = await sql<{ email: string }[]>`
    select distinct u.email from public.user_roles r join auth.users u on u.id = r.user_id
     join public.profiles p on p.id = u.id
     where r.role = 'super_admin' and u.email is not null and p.desactive_le is null
       and (u.banned_until is null or u.banned_until < now())
       and not exists(select from public.organizations o where not exists(
         select from public.user_roles a where a.user_id=u.id and a.organization_id=o.id and a.role='super_admin'))`
  const cle = Deno.env.get("RESEND_API_KEY")
  if (!cle || administrateurs.length === 0) {
    console.error("Sauvegarde : copie hors site non notifiée (clé Resend ou administrateur absent)")
    return "non envoyé"
  }
  const mo = (taille / 1048576).toFixed(1)
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `ERP Atlas <${FROM}>`,
      to: administrateurs.map((g) => g.email),
      subject: `Sauvegarde hebdomadaire de l'ERP — ${archive.slice(0, 10)}`,
      html: `<p>La sauvegarde hebdomadaire de l'ERP est prête (${mo} Mo).</p>
<p><a href="${lien.signedUrl}">Télécharger la sauvegarde</a> (connexion à l'ERP et code de double authentification demandés).</p>
<p>Utilisez l’outil d’export chiffré Atlas pour créer une copie portable avec les pièces, dans le dossier sécurisé « Sauvegardes ERP ». Conservez la clé séparément et vérifiez l’archive. Le JSON seul ne constitue pas une sauvegarde complète.</p>`,
    }),
  })
  if (!res.ok) console.error(`Sauvegarde : notification hors site refusée par Resend (${res.status})`)
  return res.ok ? `envoyé à ${administrateurs.length} administrateur(s)` : `Resend ${res.status}`
}
