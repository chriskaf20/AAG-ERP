import Link from "next/link"
import { ArrowDownRightIcon, ArrowUpRightIcon } from "lucide-react"

import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type Evolution = {
  /** Variation en % ; null quand la période précédente est vide. */
  pct: number | null
  /** Une hausse est-elle une bonne nouvelle (encaissé) ou une mauvaise (impayés) ? */
  hausseBonne: boolean
  /** Texte affiché à défaut de pourcentage : « Nouveau ce mois », « Aucun mouvement ». */
  texte: string
  /** Période comparée, en clair (infobulle). */
  titre: string
}

export type ChiffreCle = {
  libelle: string
  valeur: string
  icone: React.ReactNode
  href?: string
  detail?: string
  evolution?: Evolution
  /** Douze valeurs mensuelles : petite courbe de tendance. */
  serie?: number[]
  /** Carte mise en avant, pleine en marine. */
  plein?: boolean
  vide?: boolean
}

/** Variation entre deux périodes, en pourcentage arrondi ; null sans base. */
export function variation(courant: number, precedent: number) {
  return precedent > 0 ? Math.round(((courant - precedent) / precedent) * 100) : null
}

/** Petite courbe de tendance : trait discret, dernier mois en or. */
function Tendance({ serie }: { serie: number[] }) {
  const L = 96
  const H = 36
  const max = Math.max(...serie)
  const min = Math.min(...serie)
  const y = (v: number) => (max === min ? H / 2 : 3 + (H - 6) * (1 - (v - min) / (max - min)))
  const x = (i: number) => (serie.length > 1 ? 3 + (i * (L - 6)) / (serie.length - 1) : L / 2)
  const d = serie.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")
  const fin = serie.length - 1
  return (
    <svg width={L} height={H} aria-hidden className="shrink-0 overflow-visible">
      <path d={`${d}L${x(fin)},${H}L${x(0)},${H}Z`} className="fill-accent/10" />
      <path d={d} fill="none" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" className="stroke-muted-foreground/60" />
      <circle cx={x(fin)} cy={y(serie[fin])} r={3.5} strokeWidth={2} className="fill-accent stroke-card" />
    </svg>
  )
}

function LigneEvolution({ evolution }: { evolution: Evolution }) {
  const { pct, hausseBonne } = evolution
  if (pct === null || pct === 0) {
    return <span className="text-muted-foreground" title={evolution.titre}>{pct === 0 ? "Stable vs mois dernier" : evolution.texte}</span>
  }
  const hausse = pct > 0
  const bon = hausse === hausseBonne
  return (
    <span title={evolution.titre} className="inline-flex flex-wrap items-center gap-x-1">
      <span className={cn("inline-flex items-center font-semibold", bon ? "text-success" : "text-destructive")}>
        {hausse ? <ArrowUpRightIcon className="size-3.5" aria-hidden /> : <ArrowDownRightIcon className="size-3.5" aria-hidden />}
        <span className="sr-only">{hausse ? "En hausse de" : "En baisse de"} </span>
        {Math.abs(pct)} %
      </span>
      <span className="text-muted-foreground">vs mois dernier</span>
    </span>
  )
}

/** Quatre cartes chiffres : icône, libellé, valeur, évolution, tendance sur douze mois. */
export function CartesChiffres({ chiffres }: { chiffres: ChiffreCle[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 @5xl/main:grid-cols-4">
      {chiffres.map((c) => {
        const contenu = (
          <Card
            className={cn(
              "h-full gap-3 px-4 shadow-xs transition-shadow",
              c.href && "group-hover/chiffre:shadow-md group-hover/chiffre:ring-primary/25",
              // Carte pleine : les jetons du thème sombre s'appliquent à son contenu
              c.plein && "dark bg-sidebar text-foreground ring-sidebar-border group-hover/chiffre:ring-sidebar-primary/50 dark:ring-sidebar-primary/40"
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <span
                aria-hidden
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4.5",
                  c.plein ? "bg-sidebar-primary text-sidebar-primary-foreground" : "bg-accent/15 text-primary dark:text-accent"
                )}
              >
                {c.icone}
              </span>
              {c.serie && c.serie.some((v) => v > 0) && <Tendance serie={c.serie} />}
            </div>
            <div className="grid gap-1.5">
              <p className="text-sm text-muted-foreground">{c.libelle}</p>
              <p className={cn("text-[1.75rem] leading-none font-semibold tracking-tight whitespace-nowrap", c.vide && "text-muted-foreground")}>
                {c.valeur}
              </p>
            </div>
            <p className="text-xs">
              {c.evolution ? <LigneEvolution evolution={c.evolution} /> : <span className="text-muted-foreground">{c.detail}</span>}
            </p>
          </Card>
        )
        return c.href ? (
          <Link
            key={c.libelle}
            href={c.href}
            className="group/chiffre rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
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
