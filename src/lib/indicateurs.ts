import "server-only"

import type { Contexte } from "@/lib/contexte"
import type { DossierStatut } from "@/lib/permissions"

export type Indicateurs = {
  annee: number
  dossiers_par_statut: Partial<Record<DossierStatut, number>>
  devis_signes: number
  ca_signe_ht_usd: number
  ca_facture_ht_usd: number
  encaisse_usd: number
  impayes_usd: number
  marge_signee_usd: number | null
}

/** Montants d’une période, en USD, et dossiers reçus. */
export type MontantsPeriode = { signe_ht_usd: number; facture_ht_usd: number; encaisse_usd: number; dossiers: number }

/** Retour de `rapport_tendances` : douze derniers mois, mois en cours comparé à la même période du mois précédent. */
export type Tendances = {
  mois: (MontantsPeriode & { mois: string })[]
  courant: MontantsPeriode
  precedent: MontantsPeriode
  services: { nom: string; devis: number; ca_ht_usd: number }[]
  services_total_ht_usd: number
}

/** Indicateurs agrégés de l'organisation (permission reports.read, contrôlée en base). */
export async function indicateurs(ctx: Contexte): Promise<Indicateurs | null> {
  const { data, error } = await ctx.supabase.rpc("rapport_indicateurs", { p_org: ctx.organisation.id })
  return error ? null : data
}
