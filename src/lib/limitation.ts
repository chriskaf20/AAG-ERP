import "server-only"

import { headers } from "next/headers"

import { createAdminClient } from "@/lib/supabase/admin"

/** Adresse IP du client (en-têtes Vercel), ou « inconnue ». */
export async function ipClient() {
  const h = await headers()
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || "inconnue"
}

/**
 * Enregistre un essai pour chaque clé ; renvoie false dès qu'une clé dépasse sa limite.
 * En cas d'indisponibilité de la base, l'essai est accepté (la limite d'Auth reste active).
 */
export async function essaiAutorise(regles: { cle: string; max: number; fenetreSecondes: number }[]) {
  try {
    const admin = createAdminClient()
    for (const r of regles) {
      const { data, error } = await admin.rpc("limiter_tentative", {
        p_cle: r.cle,
        p_max: r.max,
        p_fenetre_secondes: r.fenetreSecondes,
      })
      if (error) {
        console.error("Limitation indisponible", error.message)
        return true
      }
      if (data === false) return false
    }
    return true
  } catch (e) {
    console.error("Limitation indisponible", (e as Error).message)
    return true
  }
}

export async function effacerEssais(cle: string) {
  try {
    await createAdminClient().rpc("effacer_tentatives", { p_cle: cle })
  } catch {
    // sans conséquence : les essais expirent seuls
  }
}
