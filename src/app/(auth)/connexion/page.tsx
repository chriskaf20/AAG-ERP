import type { Metadata } from "next"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FormulaireConnexion } from "./formulaire-connexion"

export const metadata: Metadata = { title: "Connexion" }

export default async function PageConnexion({ searchParams }: PageProps<"/connexion">) {
  const { suivant } = await searchParams
  return (
    <Card className="gap-6 rounded-2xl px-2.5 py-7 sm:px-5 sm:py-9">
      <CardHeader className="gap-2">
        <span className="atlas-eyebrow text-primary dark:text-accent">Bienvenue</span>
        <CardTitle className="text-3xl font-semibold tracking-[-0.04em]"><h1>Connexion</h1></CardTitle>
        <CardDescription>Connectez-vous à votre espace Atlas avec votre adresse professionnelle.</CardDescription>
      </CardHeader>
      <CardContent>
        <FormulaireConnexion suivant={typeof suivant === "string" ? suivant : undefined} />
      </CardContent>
    </Card>
  )
}
