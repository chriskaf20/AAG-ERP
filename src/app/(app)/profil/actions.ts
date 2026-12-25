"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"

import { messageErreur, texte, type EtatAction } from "@/lib/actions"
import { getContexte, type Contexte } from "@/lib/contexte"
import { avatarsOrphelins, cheminAvatarPersonnel, normaliserAvatar, PHOTO_MAX } from "@/lib/avatar"
import { essaiAutorise } from "@/lib/limitation"
import { createAdminClient } from "@/lib/supabase/admin"

export async function modifierMonProfil(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const { supabase, userId } = await getContexte()
  const nom = texte(fd, "nom_complet")
  if (!nom || nom.length < 2) return { erreurs: { nom_complet: ["Nom requis"] } }
  const { error } = await supabase
    .from("profiles")
    .update({ nom_complet: nom, telephone: texte(fd, "telephone") })
    .eq("id", userId)
  if (error) return { message: messageErreur(error) }
  revalidatePath("/", "layout")
  return { ok: true, message: "Profil enregistré" }
}

/** Mise à jour conditionnelle : une réponse RLS à zéro ligne n'est pas un succès. */
async function definirPhoto(ctx: Contexte, ancienne: string | null, nouvelle: string | null) {
  const requete = ctx.supabase.from("profiles").update({ photo: nouvelle }).eq("id", ctx.userId)
  return (await (ancienne ? requete.eq("photo", ancienne) : requete.is("photo", null)).select("id").maybeSingle())
}

/** Le service Storage ne reçoit que des chemins générés ici pour l'utilisateur vérifié. */
async function nettoyerAvatar(ctx: Contexte, chemin: string | null | undefined) {
  if (!cheminAvatarPersonnel(ctx.userId, chemin)) return
  const { data, error } = await ctx.supabase.from("profiles").select("photo").eq("id", ctx.userId).maybeSingle()
  if (error || !data || data.photo === chemin) return
  const retrait = await createAdminClient().storage.from("avatars").remove([chemin])
  if (retrait.error) console.warn("Nettoyage d’un avatar à reprendre")
}

export async function changerPhoto(fd: FormData): Promise<EtatAction> {
  const ctx = await getContexte()
  const { userId, profil } = ctx
  if (!profil) return { message: "Profil introuvable" }
  const fichier = fd.get("photo")
  if (!(fichier instanceof File) || fichier.size === 0) return { message: "Aucune photo reçue" }
  if (fichier.type !== "image/jpeg") return { message: "Format non pris en charge" }
  if (fichier.size > PHOTO_MAX) return { message: "Photo trop lourde (512 Ko au plus)" }
  const limite = await essaiAutorise([{ cle: `avatar:${userId}`, max: 12, fenetreSecondes: 3600 }])
  if (limite !== "autorise") return { message: limite === "limite" ? "Trop d’essais. Réessayez plus tard." : "Service temporairement indisponible." }
  let image: Buffer
  try { image = await normaliserAvatar(fichier) } catch { return { message: "Photo JPEG illisible ou dimensions invalides" } }

  const stockage = createAdminClient().storage.from("avatars")
  const inventaire = await stockage.list(userId, { limit: 100 })
  if (inventaire.error || !inventaire.data) return { message: "Impossible de vérifier l’espace photo" }
  for (const orphelin of avatarsOrphelins(userId, profil.photo, inventaire.data)) await nettoyerAvatar(ctx, orphelin)
  const reste = await stockage.list(userId, { limit: 3 })
  if (reste.error || !reste.data || reste.data.length >= 2) return { message: "Un autre changement est en cours ou le nettoyage est en attente. Réessayez plus tard." }

  const chemin = `${userId}/${randomUUID()}.jpg`
  const envoi = await stockage.upload(chemin, image, { contentType: "image/jpeg", upsert: false, cacheControl: "0" })
  if (envoi.error) return { message: "Envoi de la photo impossible" }
  const { error, data } = await definirPhoto(ctx, profil.photo, chemin)
  if (error || !data) {
    await nettoyerAvatar(ctx, chemin)
    return { message: error ? messageErreur(error) : "La photo a changé entre-temps. Réessayez." }
  }
  await nettoyerAvatar(ctx, profil.photo)
  revalidatePath("/", "layout")
  return { ok: true, message: "Photo enregistrée" }
}

export async function retirerPhoto(): Promise<EtatAction> {
  const ctx = await getContexte()
  const ancienne = ctx.profil?.photo
  if (!ancienne) return { ok: true }
  const { error, data } = await definirPhoto(ctx, ancienne, null)
  if (error || !data) return { message: error ? messageErreur(error) : "La photo a changé entre-temps. Réessayez." }
  await nettoyerAvatar(ctx, ancienne)
  revalidatePath("/", "layout")
  return { ok: true, message: "Photo retirée" }
}
