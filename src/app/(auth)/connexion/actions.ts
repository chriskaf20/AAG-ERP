"use server"

import { redirect } from "next/navigation"
import { z } from "zod"

import type { EtatAction } from "@/lib/actions"
import { effacerEssais, essaiAutorise, ipClient } from "@/lib/limitation"
import { emailAtlas } from "@/lib/gestion-compte"
import { cheminSur } from "@/lib/redirection"
import { createClient } from "@/lib/supabase/server"

const schema = z.object({
  email: emailAtlas,
  password: z.string().min(1, "Mot de passe requis"),
})

export async function seConnecter(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const parsed = schema.safeParse({ email: fd.get("email"), password: fd.get("password") })
  if (!parsed.success) {
    return { erreurs: z.flattenError(parsed.error).fieldErrors }
  }
  const email = parsed.data.email.toLowerCase()
  const ip = await ipClient()
  const autorise = await essaiAutorise([
    { cle: `connexion:ip:${ip}`, max: 20, fenetreSecondes: 900 },
    { cle: `connexion:email:${email}`, max: 5, fenetreSecondes: 900 },
  ])
  if (autorise === "indisponible") return { message: "Service temporairement indisponible. Réessayez dans un instant." }
  if (autorise === "limite") {
    return { message: "Trop d’essais de connexion. Réessayez dans 15 minutes." }
  }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password: parsed.data.password })
  if (error) {
    return { message: "Email ou mot de passe incorrect" }
  }
  await effacerEssais(`connexion:email:${email}`)
  const { data: changementRequis, error: verification } = await supabase.rpc("compte_restreint")
  if (verification) {
    await supabase.auth.signOut({ scope: "local" })
    return { message: "Impossible de vérifier le compte. Réessayez dans un instant." }
  }
  if (changementRequis) redirect("/changer-mot-de-passe")
  const suivant = fd.get("suivant")
  const cible = cheminSur(typeof suivant === "string" ? suivant : null)
  redirect(`/choisir-organisation?suivant=${encodeURIComponent(cible)}`)
}
