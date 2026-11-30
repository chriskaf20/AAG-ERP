import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { FormulaireChangement } from "./formulaire"

export const metadata: Metadata = { title: "Changer le mot de passe · Atlas", robots: { index: false, follow: false } }

export default async function PageChangerMotDePasse() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect("/connexion")
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Choisissez votre mot de passe</h1>
      <p className="text-sm text-muted-foreground">
        Première connexion ou réinitialisation : définissez un mot de passe personnel avant d’accéder à l’ERP.
      </p>
      <FormulaireChangement />
    </div>
  )
}
