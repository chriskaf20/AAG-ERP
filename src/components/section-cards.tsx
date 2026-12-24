import Link from "next/link"

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type StatCarte = {
  libelle: string
  valeur: string | number
  detail?: string
  icone?: React.ReactNode
  href?: string
  /** Travail en attente : mis en avant (or) dès que la valeur n'est pas nulle. */
  accent?: boolean
  /** Rien à signaler : valeur estompée. Par défaut, quand la valeur vaut 0. */
  vide?: boolean
  /** Couleur de la pastille d’icône. */
  ton?: keyof typeof TONS
}

const TONS = {
  marine: "bg-primary/8 text-primary dark:bg-primary/25 dark:text-foreground",
  or: "bg-accent/15 text-accent",
  vert: "bg-success/12 text-success",
  orange: "bg-warning/12 text-warning",
  bleu: "bg-chart-3/12 text-chart-3 dark:text-chart-1",
}

/** Cartes de statistiques : pastille d'icône, libellé, valeur, précision. */
export function SectionCards({ cartes, className }: { cartes: StatCarte[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 px-4 lg:px-6 @3xl/main:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]", className)}>
      {cartes.map((c) => {
        const vide = c.vide ?? c.valeur === 0
        const enAvant = c.accent && !vide
        const contenu = (
          <Card
            className={cn(
              "@container/card h-full gap-0 shadow-xs transition-[box-shadow,background-color]",
              c.href && "group-hover/stat:shadow-md group-hover/stat:ring-primary/25",
              enAvant && "ring-accent/60"
            )}
          >
            <CardHeader className="gap-3 max-sm:px-3">
              <div className="flex items-center gap-2.5 max-sm:flex-col max-sm:items-start max-sm:gap-2">
                {c.icone && (
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4",
                      TONS[c.ton ?? (enAvant ? "or" : "marine")],
                      vide && "opacity-60"
                    )}
                  >
                    {c.icone}
                  </span>
                )}
                <CardDescription className="leading-tight">{c.libelle}</CardDescription>
              </div>
              <div className="grid gap-0.5">
                <CardTitle
                  className={cn(
                    "text-2xl font-semibold tracking-tight tabular-nums @[250px]/card:text-[1.75rem]",
                    vide && "text-muted-foreground"
                  )}
                >
                  {c.valeur}
                </CardTitle>
                {c.detail && <p className="text-xs text-muted-foreground">{c.detail}</p>}
              </div>
            </CardHeader>
          </Card>
        )
        return c.href ? (
          <Link
            key={c.libelle}
            href={c.href}
            className="group/stat rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {contenu}
          </Link>
        ) : (
          <div key={c.libelle}>{contenu}</div>
        )
      })}
    </div>
  )
}
