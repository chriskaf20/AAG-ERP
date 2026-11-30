"use server"

import { redirect } from "next/navigation"
import { z } from "zod"

import type { EtatAction } from "@/lib/actions"
import { createClient } from "@/lib/supabase/server"

/** Lien de réinitialisation : ouverture de session, puis choix du nouveau mot de passe. */
export async function ouvrirRecuperation(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const jeton = z.string().regex(/^[a-zA-Z0-9_-]{16,256}$/).safeParse(fd.get("token_hash"))
  if (!jeton.success) return { message: "Lien invalide." }
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: jeton.data })
  if (error) return { message: "Ce lien est expiré ou a déjà été utilisé. Demandez une nouvelle réinitialisation." }
  redirect("/changer-mot-de-passe")
}
