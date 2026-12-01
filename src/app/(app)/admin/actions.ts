"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { messageErreur, nul, type EtatAction } from "@/lib/actions"
import { autoriser } from "@/lib/contexte"
import { creerCompteAvecMotDePasse } from "@/lib/creation-compte"
import { gererCompte, motDePasseTemporaire, profilCompte } from "@/lib/gestion-compte"
import { lireFonctions } from "@/lib/organigramme"
import { ROLES, ROLES_DEPARTEMENT, type AppRole } from "@/lib/permissions"
import { organisationSchema } from "@/lib/schemas"
import { createAdminClient } from "@/lib/supabase/admin"

const roleSchema = z.enum(ROLES as [AppRole, ...AppRole[]])

const nouvelUtilisateur = z.object({
  email: z.email("Email invalide").max(254),
  nom_complet: z.string().trim().min(2, "Nom requis").max(150),
  password: motDePasseTemporaire,
  role: roleSchema,
  department_id: z.uuid().nullable(),
})

export type EtatCreation = EtatAction

export async function creerUtilisateur(_: EtatCreation, fd: FormData): Promise<EtatCreation> {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  const parsed = nouvelUtilisateur.safeParse({
    email: fd.get("email"),
    nom_complet: fd.get("nom_complet"),
    password: fd.get("password"),
    role: fd.get("role"),
    department_id: fd.get("department_id") || null,
  })
  if (!parsed.success) return { erreurs: z.flattenError(parsed.error).fieldErrors }
  const u = parsed.data
  const fonctions = lireFonctions(fd)
  if (!fonctions || (u.role === "client" && fonctions.length)) return { message: "Fonctions invalides pour ce compte" }
  const supplementaires = z.array(roleSchema).safeParse(fd.getAll("roles_sup"))
  if (!supplementaires.success) return { message: "Rôle invalide" }
  const roles = [...new Set([u.role, ...supplementaires.data])]
  if (roles.includes("client") && roles.length > 1) {
    return { message: "Un compte client ne peut cumuler aucun rôle interne" }
  }
  if (!roles.includes("client") && !/@atlasafricagroup.com$/i.test(u.email) && !/@atlas-erp.test$/i.test(u.email)) {
    return { erreurs: { email: ["Compte interne : adresse @atlasafricagroup.com obligatoire"] } }
  }
  if (roles.some((r) => ROLES_DEPARTEMENT.includes(r)) && !u.department_id) {
    return { erreurs: { department_id: ["Département requis pour ce rôle"] } }
  }
  if (roles.includes("admin_systeme") && !ctx.roles.includes("admin_systeme")) {
    return { message: "Seul un administrateur système peut attribuer ce rôle" }
  }
  if (roles.includes("super_admin") && !ctx.roles.includes("super_admin")) {
    return { message: "Seul un super administrateur peut attribuer ce rôle" }
  }

  let admin
  try {
    admin = createAdminClient()
  } catch (e) {
    return { message: (e as Error).message }
  }

  const email = u.email.toLowerCase()
  const resultat = await creerCompteAvecMotDePasse(ctx.supabase, admin.auth.admin, {
    p_org: ctx.organisation.id, p_email: email, p_nom: u.nom_complet, p_roles: roles,
    p_departement: nul(u.department_id), p_fonctions: fonctions,
  }, u.password)
  if (!resultat.ok) return resultat

  revalidatePath("/admin/utilisateurs")
  revalidatePath("/admin/roles")
  return resultat
}

async function appliquerModification(userId: string, demande: Parameters<typeof gererCompte>[4]) {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  if (!z.uuid().safeParse(userId).success) return { message: "Compte invalide" }
  if (userId === ctx.userId) return { message: "Utilisez Mon profil pour votre propre compte." }
  const resultat = await gererCompte(ctx.supabase, createAdminClient().auth.admin, ctx.organisation.id, userId, demande)
  if (resultat.ok) {
    revalidatePath("/admin/utilisateurs")
    revalidatePath("/admin/roles")
  }
  return resultat
}

export async function modifierProfil(userId: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  const profil = profilCompte.safeParse(Object.fromEntries(fd))
  if (!profil.success) return { erreurs: z.flattenError(profil.error).fieldErrors }
  return appliquerModification(userId, { operation: "profil", profil: profil.data })
}

export async function modifierMotDePasse(userId: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  const password = motDePasseTemporaire.safeParse(fd.get("password"))
  if (!password.success) return { erreurs: { password: password.error.issues.map((i) => i.message) } }
  return appliquerModification(userId, { operation: "mot_de_passe", password: password.data })
}

export async function supprimerCompte(userId: string): Promise<EtatAction> {
  return appliquerModification(userId, { operation: "supprimer" })
}

export async function definirFonctions(userId: string, fd: FormData): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  const fonctions = lireFonctions(fd)
  if (!fonctions || !z.uuid().safeParse(userId).success) return { message: "Sélection invalide" }
  const { error } = await ctx.supabase.rpc("definir_fonctions_membre", {
    p_org: ctx.organisation.id, p_user: userId, p_fonctions: fonctions,
  })
  if (error) return { message: messageErreur(error) }
  revalidatePath("/admin/roles")
  revalidatePath("/admin/utilisateurs")
  revalidatePath("/rh", "layout")
  return { ok: true, message: "Fonctions enregistrées" }
}

export async function ajouterRole(
  userId: string,
  role: AppRole,
  departmentId: string | null
): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  if (!roleSchema.safeParse(role).success) return { message: "Rôle invalide" }
  if (ROLES_DEPARTEMENT.includes(role) && !departmentId) {
    return { message: "Choisissez le département" }
  }
  const { count: membre, error: lecture } = await ctx.supabase.from("user_roles").select("id", { head: true, count: "exact" })
    .eq("organization_id", ctx.organisation.id).eq("user_id", userId)
  if (lecture || !membre) return { message: "Membre introuvable dans cette organisation" }
  const { error } = await ctx.supabase.from("user_roles").insert({
    organization_id: ctx.organisation.id,
    user_id: userId,
    role,
    department_id: ROLES_DEPARTEMENT.includes(role) ? departmentId : null,
  })
  if (error) return { message: messageErreur(error) }
  revalidatePath("/admin/roles")
  revalidatePath("/admin/utilisateurs")
  return { ok: true, message: "Rôle ajouté" }
}

export async function retirerRole(roleId: string): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  const { data: r } = await ctx.supabase.from("user_roles").select("user_id, role").eq("organization_id", ctx.organisation.id).eq("id", roleId).maybeSingle()
  if (r?.user_id === ctx.userId && (r.role === "admin_systeme" || r.role === "gerant" || r.role === "super_admin")) {
    return { message: "Vous ne pouvez pas retirer votre propre rôle d'administration" }
  }
  const { error, count } = await ctx.supabase.from("user_roles").delete({ count: "exact" }).eq("organization_id", ctx.organisation.id).eq("id", roleId)
  if (error) return { message: messageErreur(error) }
  if (!count) return { message: "Action non autorisée pour votre rôle" }
  revalidatePath("/admin/roles")
  revalidatePath("/admin/utilisateurs")
  return { ok: true, message: "Rôle retiré" }
}

export async function remplacerRole(roleId: string, role: AppRole, departmentId: string | null): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  if (!z.uuid().safeParse(roleId).success || !roleSchema.safeParse(role).success) return { message: "Rôle invalide" }
  const avecDepartement = ROLES_DEPARTEMENT.includes(role)
  if (avecDepartement && !z.uuid().safeParse(departmentId).success) return { message: "Choisissez un département" }
  const { count, error } = await ctx.supabase.from("user_roles")
    .update({ role, department_id: avecDepartement ? departmentId : null }, { count: "exact" })
    .eq("organization_id", ctx.organisation.id).eq("id", roleId)
  if (error || !count) return { message: error ? messageErreur(error) : "Modification non autorisée" }
  revalidatePath("/admin/roles")
  revalidatePath("/admin/utilisateurs")
  return { ok: true, message: "Attribution modifiée" }
}

export async function enregistrerParametres(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.settings")
  if (refus) return refus
  const parsed = organisationSchema.safeParse(Object.fromEntries(fd.entries()))
  if (!parsed.success) return { erreurs: z.flattenError(parsed.error).fieldErrors }
  const {
    seuil_validation_usd,
    acompte_pct,
    garantie_jours,
    tva_pct,
    taux_cdf,
    delai_paiement_jours,
    devis_validite_jours,
    reception_tacite_jours,
    conditions_paiement,
    ...org
  } = parsed.data
  const actuels = (ctx.organisation.parametres as Record<string, unknown>) ?? {}
  const autresTaxes = (Array.isArray(actuels.taxes) ? (actuels.taxes as { code: string }[]) : []).filter(
    (t) => t.code !== "TVA"
  )
  const parametres = {
    ...actuels,
    seuil_validation_usd,
    acompte_pct,
    garantie_jours,
    taux_cdf,
    delai_paiement_jours,
    devis_validite_jours,
    reception_tacite_jours,
    conditions_paiement,
    taxes: [{ code: "TVA", libelle: "TVA", taux: tva_pct }, ...autresTaxes],
  }
  const { error, count } = await ctx.supabase
    .from("organizations")
    .update({ ...org, parametres }, { count: "exact" })
    .eq("id", ctx.organisation.id)
  if (error) return { message: messageErreur(error) }
  if (!count) return { message: "Action non autorisée pour votre rôle" }
  revalidatePath("/", "layout")
  return { ok: true, message: "Paramètres enregistrés" }
}

export async function enregistrerEmails(type: "relances" | "points", actives: boolean, mode: "simulation" | "reel"): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.settings")
  if (refus) return refus
  if (!ctx.roles.includes("gerant")) return { message: "Seul le gérant peut modifier ce réglage." }
  if (type !== "relances" && type !== "points") return { message: "Réglage invalide" }
  if (typeof actives !== "boolean") return { message: "État invalide" }
  if (mode !== "simulation" && mode !== "reel") return { message: "Mode invalide" }
  const parametres = {
    ...((ctx.organisation.parametres as Record<string, unknown>) ?? {}),
    ...(type === "relances" ? { relances_actives: actives, relances_mode: mode }
      : { points_avancement_email_actifs: actives, points_avancement_email_mode: mode }),
  }
  const { error, count } = await ctx.supabase
    .from("organizations")
    .update({ parametres }, { count: "exact" })
    .eq("id", ctx.organisation.id)
  if (error) return { message: messageErreur(error) }
  if (!count) return { message: "Action non autorisée pour votre rôle" }
  revalidatePath("/admin/parametres")
  return { ok: true, message: "Réglage enregistré" }
}

const TYPES_LOGO: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg" }

export async function deposerLogo(fd: FormData): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.settings")
  if (refus) return refus
  const fichier = fd.get("logo")
  if (!(fichier instanceof File) || fichier.size === 0) return { message: "Choisissez une image" }
  const ext = TYPES_LOGO[fichier.type]
  if (!ext) return { message: "Format accepté : PNG ou JPEG" }
  if (fichier.size > 1024 * 1024) return { message: "Image trop lourde (1 Mo au plus)" }
  const admin = createAdminClient()
  const chemin = `${ctx.organisation.id}/logo-${Date.now()}.${ext}`
  const { error: depot } = await admin.storage.from("organisation").upload(chemin, fichier, { contentType: fichier.type })
  if (depot) return { message: messageErreur(depot) }
  const { error, count } = await ctx.supabase
    .from("organizations")
    .update({ logo_path: chemin }, { count: "exact" })
    .eq("id", ctx.organisation.id)
  if (error || !count) {
    await admin.storage.from("organisation").remove([chemin])
    return { message: error ? messageErreur(error) : "Action non autorisée pour votre rôle" }
  }
  if (ctx.organisation.logo_path) await admin.storage.from("organisation").remove([ctx.organisation.logo_path])
  revalidatePath("/admin/parametres")
  return { ok: true, message: "Logo enregistré : il figure désormais sur les PDF." }
}

/** Désactive (employé parti) ou réactive un compte : connexion bloquée, rôles et historique conservés. */
export async function changerAcces(userId: string, actif: boolean): Promise<EtatAction> {
  if (typeof actif !== "boolean") return { message: "Demande invalide" }
  return appliquerModification(userId, { operation: actif ? "reactiver" : "desactiver" })
}

/** Réinitialisation forcée : changement de mot de passe exigé à la prochaine connexion, lien envoyé par email. */
export async function forcerReinitialisation(userId: string): Promise<EtatAction> {
  const { ctx, refus } = await autoriser("admin.users")
  if (refus) return refus
  if (!z.uuid().safeParse(userId).success) return { message: "Utilisateur introuvable" }
  const { count, error: lecture } = await ctx.supabase.from("user_roles").select("id", { count: "exact", head: true })
    .eq("organization_id", ctx.organisation.id).eq("user_id", userId)
  if (lecture || !count) return { message: "Membre introuvable dans cette organisation" }
  const { error } = await ctx.supabase.rpc("forcer_reinitialisation", { p_user: userId })
  if (error) return { message: messageErreur(error) }
  const admin = createAdminClient()
  const { data } = await admin.auth.admin.getUserById(userId)
  let envoi = ""
  if (data.user?.email) {
    // Modèle « recovery » : lien vers /auth/recuperation (Site URL)
    const { error: mail } = await admin.auth.resetPasswordForEmail(data.user.email)
    envoi = mail ? " (email non envoyé : vérifiez le SMTP)" : " ; lien de réinitialisation envoyé par email"
  }
  revalidatePath("/admin/utilisateurs")
  return { ok: true, message: `Changement de mot de passe exigé à la prochaine connexion${envoi}` }
}
