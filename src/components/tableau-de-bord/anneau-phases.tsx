"use client"

import * as React from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRightIcon } from "lucide-react"

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { DossierStatut } from "@/lib/permissions"
import { cn } from "@/lib/utils"

// Circuit d'un dossier en quatre phases ; couleurs validées pour le daltonisme (globals.css)
const PHASES: { titre: string; couleur: string; pastille: string; statuts: DossierStatut[] }[] = [
  { titre: "Ouverture", couleur: "var(--viz-1)", pastille: "bg-viz-1", statuts: ["nouveau", "en_verification", "complement_requis"] },
  { titre: "Commercial", couleur: "var(--viz-2)", pastille: "bg-viz-2", statuts: ["accepte", "devis_envoye"] },
  { titre: "Exécution", couleur: "var(--viz-3)", pastille: "bg-viz-3", statuts: ["en_lancement", "en_cours", "livre", "reserves"] },
  { titre: "Clôture", couleur: "var(--viz-4)", pastille: "bg-viz-4", statuts: ["receptionne_a_facturer", "cloture"] },
]
const SORTIES: DossierStatut[] = ["refuse", "classe_sans_suite"]

const COTE = 144
const RAYON = 56
const EPAISSEUR = 17
const ECART = 2

/** Répartition des dossiers du circuit par phase, en anneau, avec la légende chiffrée. */
export function AnneauPhases({ comptes }: { comptes: Partial<Record<DossierStatut, number>> }) {
  const t = useTranslations("statuts")
  const [actif, setActif] = React.useState<number | null>(null)
  const nb = (s: DossierStatut) => comptes[s] ?? 0
  const totaux = PHASES.map((p) => p.statuts.reduce((s, e) => s + nb(e), 0))
  const total = totaux.reduce((s, v) => s + v, 0)
  const sorties = SORTIES.filter((s) => nb(s) > 0)
  const perimetre = 2 * Math.PI * RAYON
  const presentes = totaux.filter((v) => v > 0).length
  const part = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0)

  // Chaque arc part de la somme des précédents ; un écart de 2 px les sépare
  const longueurs = totaux.map((v) => (total > 0 ? (v / total) * perimetre : 0))
  const arcs = longueurs.map((longueur, i) => ({
    i,
    debut: longueurs.slice(0, i).reduce((s, v) => s + v, 0),
    longueur: presentes > 1 ? Math.max(0, longueur - ECART) : longueur,
  }))
  const enAvant = actif !== null ? { titre: PHASES[actif].titre, valeur: totaux[actif] } : { titre: "dossiers", valeur: total }

  return (
    <Card className="@container/anneau shadow-xs">
      <CardHeader>
        <CardTitle>Dossiers par phase</CardTitle>
        <CardDescription>Répartition des dossiers par étape</CardDescription>
        <CardAction>
          <Link href="/dossiers" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            Dossiers <ArrowRightIcon className="size-3.5" aria-hidden />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center justify-center gap-3 @[22rem]/anneau:flex-row">
        <div className="relative shrink-0" style={{ width: COTE, height: COTE }}>
          <svg width={COTE} height={COTE} viewBox={`0 0 ${COTE} ${COTE}`} aria-hidden className="-rotate-90">
            <circle cx={COTE / 2} cy={COTE / 2} r={RAYON} fill="none" strokeWidth={EPAISSEUR} className="stroke-muted" />
            {arcs.map((a) =>
              a.longueur > 0 ? (
                <circle
                  key={a.i}
                  cx={COTE / 2}
                  cy={COTE / 2}
                  r={RAYON}
                  fill="none"
                  stroke={PHASES[a.i].couleur}
                  strokeWidth={actif === a.i ? EPAISSEUR + 4 : EPAISSEUR}
                  strokeDasharray={`${a.longueur} ${perimetre}`}
                  strokeDashoffset={-a.debut}
                  className={cn("transition-[stroke-width,opacity] duration-150", actif !== null && actif !== a.i && "opacity-40")}
                  onPointerEnter={() => setActif(a.i)}
                  onPointerLeave={() => setActif(null)}
                />
              ) : null
            )}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">{enAvant.valeur}</span>
            <span className="text-xs text-muted-foreground">{enAvant.titre}</span>
          </div>
        </div>
        <ul className="grid w-full min-w-0 flex-1 gap-1 text-xs sm:text-[13px]">
          {PHASES.map((p, i) => (
            <li key={p.titre}>
              <button
                type="button"
                onPointerEnter={() => setActif(i)}
                onPointerLeave={() => setActif(null)}
                onFocus={() => setActif(i)}
                onBlur={() => setActif(null)}
                title={p.statuts.map((s) => `${t(s)} : ${nb(s)}`).join(" · ")}
                className={cn(
                  "flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  actif === i && "bg-muted/60"
                )}
              >
                <span aria-hidden className={cn("size-2.5 shrink-0 rounded-sm", p.pastille)} />
                <span className="min-w-0 flex-1">{p.titre}</span>
                <span className="font-semibold tabular-nums">{totaux[i]}</span>
                <span className="w-9 shrink-0 text-right text-muted-foreground tabular-nums">{part(totaux[i])} %</span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
      {sorties.length > 0 && (
        <p className="-mb-(--card-spacing) flex flex-wrap gap-x-4 gap-y-1 border-t bg-muted/40 px-(--card-spacing) py-2.5 text-xs text-muted-foreground">
          Hors circuit :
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
