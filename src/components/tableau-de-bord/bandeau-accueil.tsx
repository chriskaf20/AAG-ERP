import Link from "next/link"

import { cn } from "@/lib/utils"

export type ChiffreCle = { libelle: string; valeur: string; detail?: string; href?: string; enAvant?: boolean; vide?: boolean }
export type Raccourci = { href: string; libelle: string; icone: React.ReactNode }

/** Bandeau marine d'accueil : salutation, action principale, chiffres clés et raccourcis. */
export function BandeauAccueil({ titre, sousTitre, action, chiffres, raccourcis }: {
  titre: string
  sousTitre: string
  action?: React.ReactNode
  chiffres: ChiffreCle[]
  raccourcis: Raccourci[]
}) {
  return (
    <section className="px-4 lg:px-6">
      <div className="flex flex-col gap-5 rounded-2xl bg-sidebar p-4 text-sidebar-foreground shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="text-sm text-sidebar-foreground/65">{sousTitre}</p>
            <h2 className="text-2xl font-semibold tracking-tight text-sidebar-accent-foreground sm:text-3xl">{titre}</h2>
          </div>
          {action}
        </div>

        {chiffres.length > 0 && (
          <dl className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-sidebar-border", chiffres.length >= 3 && "@3xl/main:grid-cols-4")}>
            {chiffres.map((c) => {
              const contenu = (
                <>
                  <dt className="text-xs font-medium text-sidebar-foreground/65">{c.libelle}</dt>
                  <dd className={cn(
                    "text-xl font-semibold tracking-tight tabular-nums text-sidebar-accent-foreground sm:text-2xl",
                    c.enAvant && "text-sidebar-primary",
                    c.vide && "text-sidebar-foreground/50"
                  )}>
                    {c.valeur}
                  </dd>
                  {c.detail && <dd className="truncate text-xs text-sidebar-foreground/60">{c.detail}</dd>}
                </>
              )
              const classe = "flex min-w-0 flex-col gap-1 bg-sidebar-accent/60 p-3 sm:p-4"
              return c.href ? (
                <Link key={c.libelle} href={c.href} className={cn(classe, "transition-colors hover:bg-sidebar-accent focus-visible:bg-sidebar-accent focus-visible:outline-none")}>
                  {contenu}
                </Link>
              ) : (
                <div key={c.libelle} className={classe}>{contenu}</div>
              )
            })}
          </dl>
        )}

        {raccourcis.length > 0 && (
          <nav aria-label="Raccourcis" className="flex flex-wrap gap-2">
            {raccourcis.map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sidebar-foreground/8 px-3 text-sm text-sidebar-foreground ring-1 ring-sidebar-foreground/12 transition-colors hover:bg-sidebar-foreground/15 hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none [&_svg]:size-3.5 [&_svg]:text-sidebar-primary"
              >
                {r.icone}
                {r.libelle}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </section>
  )
}
