import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRightIcon } from "lucide-react"

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { DossierStatut } from "@/lib/permissions"
import { cn } from "@/lib/utils"

// Circuit d'un dossier regroupé en quatre phases ; chaque étape a une nuance de la couleur de sa phase.
const PHASES: { titre: string; nuances: string[]; etapes: DossierStatut[] }[] = [
  { titre: "Ouverture", nuances: ["bg-chart-3", "bg-chart-3/65", "bg-chart-3/35"], etapes: ["nouveau", "en_verification", "complement_requis"] },
  { titre: "Commercial", nuances: ["bg-accent", "bg-accent/55"], etapes: ["accepte", "devis_envoye"] },
  { titre: "Exécution", nuances: ["bg-primary dark:bg-chart-1", "bg-primary/75 dark:bg-chart-1/75", "bg-primary/50 dark:bg-chart-1/50", "bg-primary/25 dark:bg-chart-1/25"], etapes: ["en_lancement", "en_cours", "livre", "reserves"] },
  { titre: "Clôture", nuances: ["bg-success", "bg-success/45"], etapes: ["receptionne_a_facturer", "cloture"] },
]
const SORTIES: DossierStatut[] = ["refuse", "classe_sans_suite"]

/** Répartition des dossiers par phase du circuit ; chaque étape mène à la liste filtrée. */
export function CircuitDossiers({ comptes }: { comptes: Partial<Record<DossierStatut, number>> }) {
  const t = useTranslations("statuts")
  const nb = (s: DossierStatut) => comptes[s] ?? 0
  const totaux = PHASES.map((p) => p.etapes.reduce((s, e) => s + nb(e), 0))
  const max = Math.max(1, ...totaux)
  const dansLeCircuit = totaux.reduce((s, n) => s + n, 0)
  const sorties = SORTIES.filter((s) => nb(s) > 0)

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle>Circuit des dossiers</CardTitle>
        <CardDescription>{dansLeCircuit} dossier(s) dans le circuit</CardDescription>
        <CardAction>
          <Link href="/dossiers" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            Dossiers <ArrowRightIcon className="size-3.5" aria-hidden />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-4">
          {PHASES.map((phase, n) => {
            const total = totaux[n]
            const presentes = phase.etapes.map((e, k) => ({ statut: e, nuance: phase.nuances[k], nb: nb(e) })).filter((e) => e.nb > 0)
            return (
              <li key={phase.titre} className="grid gap-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{phase.titre}</span>
                  <span className={cn("font-semibold tabular-nums", total === 0 && "text-muted-foreground")}>{total}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="flex h-full gap-0.5" style={{ width: `${(total / max) * 100}%` }}>
                    {presentes.map((e) => (
                      <span key={e.statut} className={cn("h-full first:rounded-l-full last:rounded-r-full", e.nuance)} style={{ flexGrow: e.nb }} />
                    ))}
                  </div>
                </div>
                {presentes.length > 0 ? (
                  <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {presentes.map((e) => (
                      <li key={e.statut}>
                        <Link href={`/dossiers?statut=${e.statut}`} className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline underline-offset-2">
                          <span aria-hidden className={cn("size-2 rounded-full", e.nuance)} />
                          {t(e.statut)} <span className="font-medium text-foreground tabular-nums">{e.nb}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">Aucun dossier</p>
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
      {sorties.length > 0 && (
        <p className="-mb-(--card-spacing) flex flex-wrap gap-x-4 gap-y-1 border-t bg-muted/40 px-(--card-spacing) py-2.5 text-xs text-muted-foreground">
          Sorties du circuit :
          {sorties.map((s) => (
            <Link key={s} href={`/dossiers?statut=${s}`} className="underline-offset-2 hover:text-foreground hover:underline">
              {t(s)} <span className="font-medium tabular-nums">{nb(s)}</span>
            </Link>
          ))}
        </p>
      )}
    </Card>
  )
}
