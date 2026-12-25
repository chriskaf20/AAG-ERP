import "server-only"

import { headers } from "next/headers"

import { evaluerLimites, type RegleEssai } from "@/lib/limitation-regles"
import { createAdminClient } from "@/lib/supabase/admin"

/** Adresse IP du client (en-têtes Vercel), ou « inconnue ». */
export async function ipClient() {
  const h = await headers()
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || "inconnue"
}

/** Une panne du limiteur bloque temporairement les actions sensibles. */
export async function essaiAutorise(regles: RegleEssai[]) {
  const resultat = await evaluerLimites(regles, async (r) => {
    const { data, error } = await createAdminClient().rpc("limiter_tentative", {
      p_cle: r.cle, p_max: r.max, p_fenetre_secondes: r.fenetreSecondes,
    })
    return error ? null : data
  })
  if (resultat === "indisponible") console.error("Limitation indisponible")
  return resultat
}

export async function effacerEssais(cle: string) {
  try {
    await createAdminClient().rpc("effacer_tentatives", { p_cle: cle })
  } catch {
    // sans conséquence : les essais expirent seuls
  }
}
