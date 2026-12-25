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
export function CartesChiffres({ chiffres, compact = false }: { chiffres: ChiffreCle[]; compact?: boolean }) {
  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-3 sm:gap-4", compact ? "min-[360px]:grid-cols-3" : "min-[360px]:grid-cols-2 @5xl/main:grid-cols-4")}>
      {chiffres.map((c) => {
        const contenu = (
          <Card className={cn(
            "relative h-full min-w-0 transition-[box-shadow,transform] duration-200",
            compact ? "gap-1.5 px-2.5 py-3 sm:gap-2.5 sm:px-5 sm:py-4" : "min-h-36 gap-2 px-3 py-3.5 sm:min-h-40 sm:gap-2.5 sm:px-5 sm:py-4",
            c.href && "group-hover/chiffre:-translate-y-0.5 group-hover/chiffre:shadow-md group-hover/chiffre:ring-ring/50 motion-reduce:transform-none",
            c.plein && "atlas-kpi-featured bg-sidebar text-sidebar-foreground ring-sidebar-border"
          )}>
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border sm:size-9 [&_svg]:size-[18px]",
                c.plein ? "border-sidebar-primary/30 bg-sidebar-primary/15 text-sidebar-primary" : "border-border bg-muted text-primary dark:text-accent")}>{c.icone}</span>
              {c.serie && c.serie.some(v => v > 0) && <span className="hidden overflow-hidden sm:block"><Tendance serie={c.serie} /></span>}
              {c.href && (!c.serie || !c.serie.some(v => v > 0)) && <ArrowUpRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/70 group-hover/chiffre:text-accent" />}
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium leading-snug text-muted-foreground sm:text-[13px]">{c.libelle}</p>
              <p className={cn("break-words font-semibold leading-tight tracking-[-0.04em] tabular-nums", compact ? "text-xl sm:text-2xl" : "text-[1.3rem] sm:text-[clamp(1.45rem,2.2vw,1.9rem)]", c.vide && "text-muted-foreground")}>{c.valeur}</p>
            </div>
            {(c.detail || c.evolution) && <div className="mt-auto grid gap-1 text-[11px] leading-snug sm:text-xs">
              {c.detail && <p className="text-muted-foreground">{c.detail}</p>}
              {c.evolution && <p><LigneEvolution evolution={c.evolution} /></p>}
            </div>}
          </Card>
        )
        return c.href ? <Link key={c.libelle} href={c.href} className="group/chiffre min-w-0 rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">{contenu}</Link> : <div key={c.libelle} className="min-w-0">{contenu}</div>
      })}
    </div>
  )
}
