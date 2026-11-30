import type { Metadata } from "next"

import { FormulaireRecuperation } from "./formulaire"

export const metadata: Metadata = {
  title: "Réinitialisation · Atlas",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
}

/** Le jeton n'est consommé qu'au clic (les aperçus de liens des messageries ne l'invalident pas). */
export default async function PageRecuperation({ searchParams }: { searchParams: Promise<{ token_hash?: string }> }) {
  const { token_hash: jeton } = await searchParams
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Réinitialiser mon mot de passe</h1>
      {typeof jeton === "string" ? <FormulaireRecuperation jeton={jeton} /> : <p>Ouvrez le lien reçu par email.</p>}
    </div>
  )
}
