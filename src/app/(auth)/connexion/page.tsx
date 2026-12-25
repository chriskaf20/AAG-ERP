import type { Metadata } from "next"

import { ShieldCheckIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FormulaireConnexion } from "./formulaire-connexion"

export const metadata: Metadata = { title: "Connexion" }

export default async function PageConnexion({ searchParams }: PageProps<"/connexion">) {
  const { suivant } = await searchParams
  return (
    <Card className="atlas-login-card gap-7 rounded-[22px] px-2 py-7 ring-0 shadow-[0_24px_90px_rgb(0_0_0/34%)] sm:px-5 sm:py-8">
      <CardHeader className="gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.24em] text-muted-foreground">Bienvenue chez Atlas</span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent/10 text-primary dark:text-accent" aria-hidden><ShieldCheckIcon className="size-5" /></span>
        </div>
        <CardTitle className="atlas-auth-display text-[clamp(2.4rem,4vw,3.2rem)] font-medium leading-tight tracking-[-0.04em]"><h1 className="atlas-auth-display">Connexion</h1></CardTitle>
        <CardDescription className="text-[14px] font-medium leading-6">Connectez-vous à votre espace de travail avec votre adresse professionnelle.</CardDescription>
      </CardHeader>
      <CardContent>
        <FormulaireConnexion suivant={typeof suivant === "string" ? suivant : undefined} />
        <div className="mt-7 border-t border-border pt-5 text-center text-xs font-medium leading-relaxed text-muted-foreground">Besoin d’aide ? Contactez votre administrateur.</div>
      </CardContent>
    </Card>
  )
}
