"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { messageErreur, texte } from "@/lib/actions"
import { autoriser } from "@/lib/contexte"
import { libelleFonctions, lireFonctions } from "@/lib/organigramme"
import { createAdminClient } from "@/lib/supabase/admin"

const date = z.iso.date("Date invalide")
const montant = z.number().min(0, "Montant positif").nullable()
const nombre = (v: string | null) => (v === null || v === "" ? null : Number(v.replace(",", ".")))
const revalider = (id?: string) => {
  revalidatePath("/rh")
  if (id) revalidatePath(`/rh/${id}`)
}

const fiche = z.object({
  nom: z.string().min(1, "Nom requis").max(100),
  prenom: z.string().min(1, "Prénom requis").max(100),
  poste: z.string().min(1, "Poste requis").max(150),
  department_id: z.uuid().nullable(),
  telephone: z.string().max(50).nullable(),
  email: z.email("Email invalide").nullable(),
  date_embauche: date,
  user_id: z.uuid().nullable(),
})

/** Création (id null) ou modification de la fiche d'un employé. */
export async function enregistrerEmploye(id: string | null, fd: FormData) {
  const { ctx, refus } = await autoriser("rh.write")
  if (refus) return refus
  const fonctions = lireFonctions(fd)
  if (!fonctions) return { message: "Fonction inconnue dans l’organigramme" }
  const v = fiche.safeParse({
    nom: texte(fd, "nom"), prenom: texte(fd, "prenom"), poste: texte(fd, "poste") || libelleFonctions(fonctions.slice(0, 1)),
    department_id: texte(fd, "department_id"), telephone: texte(fd, "telephone"), email: texte(fd, "email"),
    date_embauche: texte(fd, "date_embauche"), user_id: texte(fd, "user_id"),
  })
  if (!v.success) return { message: v.error.issues[0]?.message ?? "Fiche invalide" }
  if (id && !z.uuid().safeParse(id).success) return { message: "Employé introuvable" }
  // Une modification du téléphone ou du poste conserve les attributions faites entre-temps dans Administration.
  const initiales = fd.get("fonctions_initiales")
  const changementFonctions = initiales !== null && initiales !== [...fonctions].sort().join(",")
  const ficheAvecFonctions = { ...v.data, ...(changementFonctions ? { fonctions } : {}) }
  const requete = id
    ? ctx.supabase.from("employes").update(ficheAvecFonctions).eq("id", id).eq("organization_id", ctx.organisation.id)
    : ctx.supabase.from("employes").insert({ ...ficheAvecFonctions, organization_id: ctx.organisation.id, matricule: "" })
  const { data, error } = await requete.select("id, matricule").single()
  if (error) return { message: messageErreur(error) }
  revalider(data.id)
  revalidatePath("/admin/roles")
  revalidatePath("/admin/utilisateurs")
  return { ok: true, message: id ? "Fiche enregistrée" : `Employé ${data.matricule} créé` }
}

/** Données personnelles sensibles (rh.personnel). */
export async function enregistrerPersonnel(employeId: string, fd: FormData) {
  const { ctx, refus } = await autoriser("rh.write")
  if (refus) return refus
  if (!ctx.permissions.includes("rh.personnel")) return { message: "Action non autorisée pour vos rôles" }
  const v = z.object({
    employe_id: z.uuid(), date_naissance: date.nullable(), salaire_base: montant, devise: z.enum(["USD", "CDF"]),
  }).safeParse({
    employe_id: employeId, date_naissance: texte(fd, "date_naissance"),
    salaire_base: nombre(texte(fd, "salaire_base")), devise: texte(fd, "devise") ?? "USD",
  })
  if (!v.success) return { message: v.error.issues[0]?.message ?? "Données invalides" }
  const { error } = await ctx.supabase.from("employes_personnel").upsert({
    ...v.data, organization_id: ctx.organisation.id,
    adresse: texte(fd, "adresse"), numero_cnss: texte(fd, "numero_cnss"), contact_urgence: texte(fd, "contact_urgence"),
  })
  if (error) return { message: messageErreur(error) }
  revalider(employeId)
  return { ok: true, message: "Données personnelles enregistrées" }
}

export async function ajouterContrat(employeId: string, fd: FormData) {
  const { ctx, refus } = await autoriser("rh.write")
  if (refus) return refus
  const v = z.object({
    employe_id: z.uuid(), type: z.enum(["cdi", "cdd", "stage", "journalier", "consultant"]),
    date_debut: date, date_fin: date.nullable(), salaire_mensuel: montant, devise: z.enum(["USD", "CDF"]),
  }).safeParse({
    employe_id: employeId, type: texte(fd, "type"), date_debut: texte(fd, "date_debut"), date_fin: texte(fd, "date_fin"),
    salaire_mensuel: nombre(texte(fd, "salaire_mensuel")), devise: texte(fd, "devise") ?? "USD",
  })
  if (!v.success) return { message: v.error.issues[0]?.message ?? "Contrat invalide" }
  const { error } = await ctx.supabase.from("contrats_travail").insert({ ...v.data, organization_id: ctx.organisation.id })
  if (error) return { message: messageErreur(error) }
  revalider(employeId)
  return { ok: true, message: "Contrat enregistré" }
}

const TYPES_FICHIER: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" }

/** Document (permis, aptitude médicale…) avec justificatif facultatif, déposé dans le bucket privé « rh ». */
export async function ajouterDocument(employeId: string, fd: FormData) {
  const { ctx, refus } = await autoriser("rh.write")
  if (refus) return refus
  if (!ctx.permissions.includes("rh.personnel")) return { message: "Action non autorisée pour vos rôles" }
  const v = z.object({
    employe_id: z.uuid(),
    type: z.enum(["permis_conduire", "aptitude_medicale", "piece_identite", "diplome", "contrat_signe", "autre"]),
    date_delivrance: date.nullable(), date_expiration: date.nullable(),
  }).safeParse({
    employe_id: employeId, type: texte(fd, "type"),
    date_delivrance: texte(fd, "date_delivrance"), date_expiration: texte(fd, "date_expiration"),
  })
  if (!v.success) return { message: v.error.issues[0]?.message ?? "Document invalide" }
  if ((v.data.type === "permis_conduire" || v.data.type === "aptitude_medicale") && !v.data.date_expiration) {
    return { message: "Date d’expiration obligatoire pour ce document" }
  }

  const fichier = fd.get("fichier")
  let chemin: string | null = null
  let nom: string | null = null
  const admin = createAdminClient()
  if (fichier instanceof File && fichier.size > 0) {
    const ext = TYPES_FICHIER[fichier.type]
    if (!ext) return { message: "Justificatif : PDF, JPEG ou PNG" }
    if (fichier.size > 10 * 1024 * 1024) return { message: "Justificatif trop lourd (10 Mo au plus)" }
    chemin = `${ctx.organisation.id}/${employeId}/${randomUUID()}.${ext}`
    nom = fichier.name.slice(0, 200)
    const { error } = await admin.storage.from("rh").upload(chemin, fichier, { contentType: fichier.type })
    if (error) return { message: messageErreur(error) }
  }
  const { error } = await ctx.supabase.from("employe_documents").insert({
    ...v.data, organization_id: ctx.organisation.id, numero: texte(fd, "numero"), categorie: texte(fd, "categorie"),
    fichier_path: chemin, fichier_nom: nom,
  })
  if (error) {
    if (chemin) await admin.storage.from("rh").remove([chemin])
    return { message: messageErreur(error) }
  }
  revalider(employeId)
  return { ok: true, message: "Document enregistré" }
}

export async function supprimerDocument(documentId: string, employeId: string) {
  const { ctx, refus } = await autoriser("rh.write")
  if (refus) return refus
  if (!z.uuid().safeParse(documentId).success) return { message: "Document introuvable" }
  const { data, error } = await ctx.supabase.from("employe_documents").delete().eq("id", documentId)
    .select("fichier_path").maybeSingle()
  if (error) return { message: messageErreur(error) }
  if (!data) return { message: "Action non autorisée pour votre rôle" }
  if (data.fichier_path) await createAdminClient().storage.from("rh").remove([data.fichier_path])
  revalider(employeId)
  return { ok: true, message: "Document supprimé" }
}

/** Sortie : fiche close, contrats terminés, rôles retirés et connexion bloquée (irréversible). */
export async function enregistrerSortie(employeId: string, fd: FormData) {
  const { ctx, refus } = await autoriser("rh.write")
  if (refus) return refus
  if (fd.get("confirmation") !== "on") return { message: "Cochez la confirmation de sortie" }
  const dateSortie = texte(fd, "date_sortie")
  if (!date.safeParse(dateSortie).success) return { message: "Date de sortie invalide" }
  const { data: userId, error } = await ctx.supabase.rpc("enregistrer_sortie_employe", {
    p_employe: employeId, p_date: dateSortie!, p_motif: texte(fd, "motif") ?? "",
  })
  if (error) return { message: messageErreur(error) }
  if (userId) {
    const { error: ban } = await createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "876000h" })
    if (ban) return { message: `Sortie enregistrée, mais le compte n’a pas pu être bloqué : ${messageErreur(ban)}` }
  }
  revalider(employeId)
  revalidatePath("/admin/utilisateurs")
  return { ok: true, message: userId ? "Sortie enregistrée : rôles retirés et connexion bloquée" : "Sortie enregistrée" }
}

