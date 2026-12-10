"use server"

import { redirect } from "next/navigation"
import { z } from "zod"

import type { EtatAction } from "@/lib/actions"
import { createClient } from "@/lib/supabase/server"

const schema = z.object({ motDePasse: z.string().min(12).max(72), confirmation: z.string() })

/** Premier accès ou réinitialisation : nouveau mot de passe (12 caractères, différent de l'ancien). */
export async function changerMotDePasse(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const v = schema.safeParse({ motDePasse: fd.get("password"), confirmation: fd.get("confirmation") })
  if (!v.success) return { message: "Le mot de passe doit contenir 12 à 72 caractères." }
  if (v.data.motDePasse !== v.data.confirmation) return { message: "Les deux saisies ne correspondent pas." }
  if (v.data.motDePasse === process.env.ATLAS_INITIAL_PASSWORD) {
    return { message: "Choisissez un mot de passe personnel différent du mot de passe initial Atlas." }
  }
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect("/connexion")
  const { error } = await supabase.auth.updateUser({ password: v.data.motDePasse })
  if (error) {
    return {
      message: error.code === "same_password"
        ? "Le nouveau mot de passe doit être différent de l’ancien."
        : error.code === "weak_password" ? "Mot de passe trop faible : choisissez-en un plus long ou plus varié."
        : "Mot de passe refusé. Choisissez-en un autre.",
    }
  }
  const { error: drapeau } = await supabase.rpc("mot_de_passe_change")
  if (drapeau) return { message: "Mot de passe changé, mais la confirmation a échoué. Réessayez." }
  // Nouveau jeton sans le drapeau ; la 2FA est demandée ensuite pour les rôles concernés
  await supabase.auth.refreshSession()
  redirect("/choisir-organisation")
}
