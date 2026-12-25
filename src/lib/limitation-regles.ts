export type RegleEssai = { cle: string; max: number; fenetreSecondes: number }
export type DecisionEssai = "autorise" | "limite" | "indisponible"

/** Pas d’autorisation implicite en cas de panne ou de réponse inattendue. */
export async function evaluerLimites(regles: RegleEssai[], verifier: (regle: RegleEssai) => Promise<boolean | null>): Promise<DecisionEssai> {
  try {
    for (const regle of regles) {
      const resultat = await verifier(regle)
      if (resultat === false) return "limite"
      if (resultat !== true) return "indisponible"
    }
    return regles.length ? "autorise" : "indisponible"
  } catch {
    return "indisponible"
  }
}
