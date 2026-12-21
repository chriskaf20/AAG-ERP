import Link from "next/link"
import { ChevronRightIcon } from "lucide-react"

import { Card } from "@/components/ui/card"
import { formatMontant } from "@/lib/format"
import type { Indicateurs } from "@/lib/indicateurs"
import { cn } from "@/lib/utils"

type Somme = { montant: number; nb: number }
type Chiffre = { libelle: string; valeur: number; detail?: string; alerte?: boolean; href?: string }

/** Part en pourcentage, bornée à 100 ; null sans base de calcul. */
const part = (valeur: number, base: number) => (base > 0 ? Math.min(100, Math.round((valeur / base) * 100)) : null)

function Taux({ libelle, detail, valeur }: { libelle: string; detail: string; valeur: number | null }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{libelle}</span>
        <span className="font-semibold tabular-nums">{valeur === null ? "—" : `${valeur} %`}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-700 dark:bg-accent" style={{ width: `${valeur ?? 0}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">{detail}</p>
    </div>
  )
}

/**
 * Finances de l'année : flux signé → facturé → encaissé, taux, acomptes et impayés échus.
 * Les indicateurs (rapports) et les factures (finance) relèvent de permissions distinctes.
 */
export function BlocFinances({ indicateurs: i, acomptes, echus }: {
  indicateurs?: Indicateurs | null
  acomptes?: Somme
  echus?: Somme
}) {
  const flux: Chiffre[] = i
    ? [
        { libelle: "Signé (HT)", valeur: i.ca_signe_ht_usd, detail: `${i.devis_signes} devis signé(s)` },
        { libelle: "Facturé (HT)", valeur: i.ca_facture_ht_usd },
        { libelle: "Encaissé", valeur: i.encaisse_usd },
        { libelle: "Impayés", valeur: i.impayes_usd, detail: "Reste dû sur factures émises", alerte: i.impayes_usd > 0 },
      ]
    : [
        ...(acomptes ? [{ libelle: "Acomptes à encaisser", valeur: acomptes.montant, detail: `${acomptes.nb} facture(s)`, href: "/finance" }] : []),
        ...(echus ? [{ libelle: "Impayés échus", valeur: echus.montant, detail: `${echus.nb} facture(s)`, alerte: echus.montant > 0, href: "/finance" }] : []),
      ]
  const complements = [
    ...(i && acomptes ? [{ libelle: "Acomptes à encaisser", texte: `${formatMontant(acomptes.montant, "USD")} · ${acomptes.nb} facture(s)`, alerte: false }] : []),
    ...(i && echus ? [{ libelle: "Impayés échus", texte: `${formatMontant(echus.montant, "USD")} · ${echus.nb} facture(s)`, alerte: echus.montant > 0 }] : []),
    ...(i?.marge_signee_usd != null ? [{ libelle: "Marge estimée", texte: formatMontant(i.marge_signee_usd, "USD"), alerte: false }] : []),
  ]
  if (!flux.length) return null

  return (
    <Card className="gap-0 py-0 shadow-xs">
      <div className={cn("grid divide-y @2xl/main:divide-y-0 @2xl/main:divide-x", flux.length === 4 ? "@2xl/main:grid-cols-4" : "@2xl/main:grid-cols-2")}>
        {flux.map((c, n) => {
          const contenu = (
            <>
              <span className="text-xs font-medium text-muted-foreground">{c.libelle}</span>
              <span className={cn("text-2xl font-semibold tracking-tight tabular-nums", c.valeur === 0 && "text-muted-foreground", c.alerte && "text-destructive")}>
                {formatMontant(c.valeur, "USD")}
              </span>
              {c.detail && <span className="text-xs text-muted-foreground">{c.detail}</span>}
              {/* Flèche du flux signé → facturé → encaissé */}
              {i && n < 2 && (
                <span aria-hidden className="absolute top-1/2 -right-3 z-10 hidden size-6 -translate-y-1/2 items-center justify-center rounded-full border bg-card text-muted-foreground @2xl/main:flex">
                  <ChevronRightIcon className="size-3.5" />
                </span>
              )}
            </>
          )
          const classe = "relative flex flex-col gap-1 p-4"
          return c.href ? (
            <Link key={c.libelle} href={c.href} className={cn(classe, "hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none")}>{contenu}</Link>
          ) : (
            <div key={c.libelle} className={classe}>{contenu}</div>
          )
        })}
      </div>
      {i && (
        <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
          <Taux libelle="Taux de facturation" detail="Facturé sur le chiffre d’affaires signé (HT)"
            valeur={part(i.ca_facture_ht_usd, i.ca_signe_ht_usd)} />
          <Taux libelle="Taux d’encaissement" detail="Encaissé sur le total encaissé et restant dû"
            valeur={part(i.encaisse_usd, i.encaisse_usd + i.impayes_usd)} />
        </div>
      )}
      {complements.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-1 border-t bg-muted/30 px-4 py-2.5 text-sm">
          {complements.map((c) => (
            <li key={c.libelle}>
              <span className="text-muted-foreground">{c.libelle} : </span>
              <span className={cn("font-medium tabular-nums", c.alerte && "text-destructive")}>{c.texte}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
