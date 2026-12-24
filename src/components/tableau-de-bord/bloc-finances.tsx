import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatMontant, formatMontantCourt } from "@/lib/format"
import type { Indicateurs } from "@/lib/indicateurs"
import { cn } from "@/lib/utils"

type Somme = { montant: number; nb: number }

/** Part en pourcentage, bornée à 100 ; null sans base de calcul. */
export const part = (valeur: number, base: number) => (base > 0 ? Math.min(100, Math.round((valeur / base) * 100)) : null)

function Taux({ libelle, detail, valeur, couleur }: { libelle: string; detail: string; valeur: number | null; couleur: string }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{libelle}</span>
        <span className="font-semibold tabular-nums">{valeur === null ? "—" : `${valeur} %`}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn("h-full rounded-full transition-[width] duration-700", couleur)} style={{ width: `${valeur ?? 0}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">{detail}</p>
    </div>
  )
}

/** Finances de l'année en colonne : taux de facturation et d'encaissement, acomptes, échus, marge. */
export function BlocFinances({ indicateurs: i, acomptes, echus }: {
  indicateurs?: Indicateurs | null
  acomptes?: Somme
  echus?: Somme
}) {
  if (!i) return null
  const lignes = [
    ...(acomptes ? [{ libelle: "Acomptes à encaisser", valeur: formatMontant(acomptes.montant, "USD"), detail: `${acomptes.nb} facture(s)`, alerte: false }] : []),
    ...(echus ? [{ libelle: "Impayés échus", valeur: formatMontant(echus.montant, "USD"), detail: `${echus.nb} facture(s)`, alerte: echus.montant > 0 }] : []),
    ...(i.marge_signee_usd != null ? [{ libelle: "Marge estimée", valeur: formatMontant(i.marge_signee_usd, "USD"), detail: undefined, alerte: false }] : []),
  ]

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle>Finances {i.annee}</CardTitle>
        <CardAction>
          <Link href="/rapports" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            Rapports <ArrowRightIcon className="size-3.5" aria-hidden />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        <Taux
          libelle="Taux de facturation"
          valeur={part(i.ca_facture_ht_usd, i.ca_signe_ht_usd)}
          detail={`${formatMontantCourt(i.ca_facture_ht_usd)} facturés sur ${formatMontantCourt(i.ca_signe_ht_usd)} signés (HT)`}
          couleur="bg-primary dark:bg-chart-1"
        />
        <Taux
          libelle="Taux d’encaissement"
          valeur={part(i.encaisse_usd, i.encaisse_usd + i.impayes_usd)}
          detail={`${formatMontantCourt(i.encaisse_usd)} encaissés, ${formatMontantCourt(i.impayes_usd)} restant dus`}
          couleur="bg-success"
        />
      </CardContent>
      {lignes.length > 0 && (
        <dl className="-mb-(--card-spacing) divide-y border-t text-sm">
          {lignes.map((l) => (
            <div key={l.libelle} className="flex items-baseline justify-between gap-3 px-(--card-spacing) py-2.5">
              <dt className="text-muted-foreground">
                {l.libelle}
                {l.detail && <span className="text-xs"> · {l.detail}</span>}
              </dt>
              <dd className={cn("font-medium whitespace-nowrap tabular-nums", l.alerte && "text-destructive")}>{l.valeur}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}
