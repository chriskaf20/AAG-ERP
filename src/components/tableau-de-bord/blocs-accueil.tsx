import Link from "next/link"
import { ArrowRightIcon, CircleCheckIcon } from "lucide-react"

import { StatutBadge } from "@/components/statut-badge"
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDepuis, formatMontantCourt, initiales } from "@/lib/format"
import type { DossierStatut } from "@/lib/permissions"
import { cn } from "@/lib/utils"

function LienCarte({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-1 rounded-md text-xs font-semibold text-primary focus-visible:ring-2 focus-visible:ring-ring/50 hover:text-accent dark:text-accent">
      {children} <ArrowRightIcon className="size-3.5" aria-hidden />
    </Link>
  )
}

export type Compteur = { libelle: string; valeur: number; href?: string; icone: React.ReactNode }
export type Tache = { cle: string; nature: string; titre: string; detail?: string; href: string }

/** Travail en attente : compteurs, puis chaque décision, envoi ou alerte. */
export function ATraiter({ compteurs, taches }: { compteurs: Compteur[]; taches: Tache[] }) {
  const enAttente = compteurs.reduce((s, c) => s + c.valeur, 0)
  return (
    <Card className="gap-0 py-0 shadow-xs">
      <CardHeader className="border-b py-(--card-spacing)">
        <CardTitle id="a-traiter" className="scroll-mt-24">À traiter</CardTitle>
        <CardDescription>
          {enAttente === 0 && taches.length === 0 ? (
            <span className="flex items-center gap-1.5 text-success">
              <CircleCheckIcon className="size-4" aria-hidden /> Tout est à jour
            </span>
          ) : (
            "Actions, validations et échéances qui vous reviennent"
          )}
        </CardDescription>
      </CardHeader>
      {compteurs.length > 0 && (
        <div className="grid grid-cols-2 gap-2 p-(--card-spacing)">
          {compteurs.map((c) => {
            const contenu = (
              <>
                <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-md bg-card [&_svg]:size-3.5", c.valeur > 0 ? "text-accent" : "text-muted-foreground")}>
                  {c.icone}
                </span>
                <span className="grid min-w-0 leading-tight">
                  <span className={cn("text-lg font-semibold", c.valeur === 0 && "text-muted-foreground")}>{c.valeur}</span>
                  <span className="truncate text-xs text-muted-foreground">{c.libelle}</span>
                </span>
              </>
            )
            const classe = cn("flex items-center gap-2.5 rounded-lg border border-border bg-background p-2.5", c.valeur > 0 && "ring-1 ring-accent/40")
            return c.href ? (
              <Link key={c.libelle} href={c.href} className={cn(classe, "transition-colors hover:bg-muted")}>{contenu}</Link>
            ) : (
              <div key={c.libelle} className={classe}>{contenu}</div>
            )
          })}
        </div>
      )}
      {taches.length > 0 && (
        <ul className={cn("max-h-72 divide-y overflow-y-auto", compteurs.length > 0 && "border-t")}>
          {taches.map((tache) => (
            <li key={tache.cle}>
              <Link href={tache.href} className="flex flex-col gap-0.5 px-(--card-spacing) py-2.5 transition-colors hover:bg-muted/50">
                <span className="flex items-center gap-2">
                  <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent-foreground dark:text-accent">{tache.nature}</span>
                  <span className="min-w-0 truncate text-sm font-medium">{tache.titre}</span>
                </span>
                {tache.detail && <span className="truncate text-xs text-muted-foreground">{tache.detail}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export type DossierRecent = { id: string; numero: string; client: string | null; service: string; statut: DossierStatut; recu: string | null }

/** Derniers dossiers reçus : initiales du client, numéro, statut. */
export function DerniersDossiers({ dossiers }: { dossiers: DossierRecent[] }) {
  return (
    <Card className="gap-0 py-0 shadow-xs">
      <CardHeader className="border-b py-(--card-spacing)">
        <CardTitle>Derniers dossiers</CardTitle>
        {dossiers.length > 0 && <CardAction><LienCarte href="/dossiers">Tout voir</LienCarte></CardAction>}
      </CardHeader>
      {dossiers.length === 0 ? (
        <p className="p-(--card-spacing) text-sm text-muted-foreground">Aucun dossier pour l’instant.</p>
      ) : (
        <ul className="divide-y">
          {dossiers.map((d) => (
            <li key={d.id}>
              <Link href={`/dossiers/${d.id}`} className="flex flex-wrap items-center gap-3 px-(--card-spacing) py-3 transition-colors hover:bg-muted/50">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-primary dark:text-accent">
                  {initiales(d.client ?? d.numero)}
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate text-sm font-medium">{d.client ?? "—"}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {d.numero} · {d.service} · {formatDepuis(d.recu)}
                  </span>
                </span>
                <StatutBadge statut={d.statut} className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Services au plus fort chiffre d'affaires signé de l'année, avec leur part. */
export function ServicesVendus({ annee, services, total }: {
  annee: number
  services: { nom: string; devis: number; ca_ht_usd: number }[]
  total: number
}) {
  return (
    <Card className="gap-0 py-0 shadow-xs">
      <CardHeader className="border-b py-(--card-spacing)">
        <CardTitle>Services les plus vendus</CardTitle>
        <CardDescription>Chiffre d’affaires signé {annee} (HT)</CardDescription>
        <CardAction><LienCarte href="/services">Catalogue</LienCarte></CardAction>
      </CardHeader>
      {services.length === 0 ? (
        <p className="p-(--card-spacing) text-sm text-muted-foreground">Aucun devis signé cette année.</p>
      ) : (
        <ol className="grid gap-3.5 p-(--card-spacing)">
          {services.map((s) => {
            const part = total > 0 ? Math.round((s.ca_ht_usd / total) * 100) : 0
            return (
              <li key={s.nom} className="grid gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium" title={s.nom}>{s.nom}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatMontantCourt(s.ca_ht_usd)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-viz-3" style={{ width: `${part}%` }} />
                  </div>
                  <span className="w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                    {part} % · {s.devis} devis
                  </span>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}
