import { randomBytes } from "node:crypto"
import type { EtatAction } from "./actions"

// 144 bits aléatoires, plus les quatre classes acceptées par la politique Auth.
export async function avecAccesTemporaire(
  enregistrer: (secret: string) => Promise<EtatAction>,
): Promise<EtatAction> {
  const secret = randomBytes(18).toString("base64url") + "aA7!"
  const resultat = await enregistrer(secret)
  if (!resultat?.ok) return resultat
  // Uniquement la réponse à l'administrateur. Ne jamais inclure ce champ dans un message ou un journal.
  return { ok: true, message: resultat.message, secretTemporaire: secret }
}
