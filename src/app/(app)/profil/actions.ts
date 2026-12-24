"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"

import { messageErreur, texte, type EtatAction } from "@/lib/actions"
import { getContexte } from "@/lib/contexte"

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

/** Taille maximale d’une photo de profil (déjà réduite à 256 px dans le navigateur). */
const PHOTO_MAX = 512 * 1024

/** Remplace la photo de profil : nouveau fichier dans son dossier, puis retrait de l’ancien. */
export async function changerPhoto(fd: FormData): Promise<EtatAction> {
  const { supabase, userId, profil } = await getContexte()
  const fichier = fd.get("photo")
  if (!(fichier instanceof File) || fichier.size === 0) return { message: "Aucune photo reçue" }
  if (fichier.type !== "image/jpeg") return { message: "Format non pris en charge" }
  if (fichier.size > PHOTO_MAX) return { message: "Photo trop lourde (512 Ko au plus)" }

  const chemin = `${userId}/${randomUUID()}.jpg`
  const envoi = await supabase.storage.from("avatars").upload(chemin, fichier, { contentType: "image/jpeg", upsert: false })
  if (envoi.error) return { message: "Envoi de la photo impossible" }
  const { error } = await supabase.from("profiles").update({ photo: chemin }).eq("id", userId)
  if (error) {
    await supabase.storage.from("avatars").remove([chemin])
    return { message: messageErreur(error) }
  }
  if (profil?.photo) await supabase.storage.from("avatars").remove([profil.photo])
  revalidatePath("/", "layout")
  return { ok: true, message: "Photo enregistrée" }
}

export async function retirerPhoto(): Promise<EtatAction> {
  const { supabase, userId, profil } = await getContexte()
  if (!profil?.photo) return { ok: true }
  const { error } = await supabase.from("profiles").update({ photo: null }).eq("id", userId)
  if (error) return { message: messageErreur(error) }
  await supabase.storage.from("avatars").remove([profil.photo])
  revalidatePath("/", "layout")
  return { ok: true, message: "Photo retirée" }
}
