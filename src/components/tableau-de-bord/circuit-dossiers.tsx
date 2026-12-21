import Link from "next/link"
import { useTranslations } from "next-intl"
import { ChevronRightIcon } from "lucide-react"

import { Card } from "@/components/ui/card"
import type { DossierStatut } from "@/lib/permissions"
import { cn } from "@/lib/utils"

// Circuit d'un dossier regroupé en quatre phases ; les étapes facultatives sont en pointillés.
const PHASES: { titre: string; etapes: { statut: DossierStatut; facultative?: boolean }[] }[] = [
  { titre: "Ouverture", etapes: [{ statut: "nouveau" }, { statut: "en_verification" }, { statut: "complement_requis", facultative: true }] },
  { titre: "Commercial", etapes: [{ statut: "accepte" }, { statut: "devis_envoye" }] },
  { titre: "Exécution", etapes: [{ statut: "en_lancement" }, { statut: "en_cours" }, { statut: "livre" }, { statut: "reserves", facultative: true }] },
  { titre: "Clôture", etapes: [{ statut: "receptionne_a_facturer" }, { statut: "cloture" }] },
]
const SORTIES: DossierStatut[] = ["refuse", "classe_sans_suite"]

/** Nombre de dossiers à chaque étape du circuit, chaque étape menant à la liste filtrée. */
export function CircuitDossiers({ comptes }: { comptes: Partial<Record<DossierStatut, number>> }) {
  const t = useTranslations("statuts")
  const nb = (s: DossierStatut) => comptes[s] ?? 0
  const sorties = SORTIES.filter((s) => nb(s) > 0)

  return (
    <Card className="gap-0 py-0 shadow-xs">
      <ol className="grid divide-y @2xl/main:grid-cols-2 @2xl/main:divide-y-0 @5xl/main:grid-cols-4">
        {PHASES.map((phase, n) => {
          const total = phase.etapes.reduce((s, e) => s + nb(e.statut), 0)
          return (
            <li key={phase.titre} className="relative flex flex-col gap-3 p-4 @2xl/main:even:border-l @2xl/main:[&:nth-child(n+3)]:border-t @5xl/main:border-l @5xl/main:first:border-l-0 @5xl/main:[&:nth-child(n+3)]:border-t-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{phase.titre}</span>
                <span className={cn("text-xl font-semibold tabular-nums", total === 0 && "text-muted-foreground")}>{total}</span>
              </div>
              <ul className="grid gap-1">
                {phase.etapes.map(({ statut, facultative }) => (
                  <li key={statut}>
                    <Link
                      href={`/dossiers?statut=${statut}`}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 text-sm transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                        facultative && "border-dashed border-border",
                        nb(statut) > 0 ? "bg-primary/6 font-medium dark:bg-primary/20" : "text-muted-foreground"
                      )}
                    >
                      <span className="truncate">{t(statut)}</span>
                      <span className="tabular-nums">{nb(statut)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {n < PHASES.length - 1 && (
                <span aria-hidden className="absolute top-1/2 -right-3 z-10 -translate-y-1/2 hidden size-6 items-center justify-center rounded-full border bg-card text-muted-foreground @5xl/main:flex">
                  <ChevronRightIcon className="size-3.5" />
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {sorties.length > 0 && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 border-t bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground">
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
