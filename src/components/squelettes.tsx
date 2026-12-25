import { getTranslations } from "next-intl/server"

import { OutilsEntete } from "@/components/outils-entete"
import { PageBody, Section } from "@/components/page-body"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

// Apparition différée : une page qui répond en moins de 150 ms s'affiche sans clignotement.
const DIFFERE = "animate-in fade-in fill-mode-both delay-150 duration-300 motion-reduce:animate-none"

/** Squelette de page (loading.tsx) : en-tête utilisable (menu), contenu en attente. */
/** `fond` : fond gris du tableau de bord, pour que la page n'apparaisse pas en deux temps. */
export async function PageEnChargement({ actions = false, fond = false, children }: { actions?: boolean; fond?: boolean; children: React.ReactNode }) {
  const t = await getTranslations("common")
  return (
    <>
      <header className="sticky top-0 z-20 flex min-h-(--header-height) shrink-0 items-center gap-2 border-b border-border bg-card/95">
        <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap xl:px-8">
          <SidebarTrigger className="-ml-1 size-10 rounded-lg border border-border" aria-label="Ouvrir ou fermer la navigation" />
          <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block data-vertical:self-auto" />
          <div className={`flex flex-1 flex-col gap-1.5 ${DIFFERE}`}>
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          {actions && <Skeleton className={`h-8 w-32 ${DIFFERE}`} />}
          <OutilsEntete />
        </div>
      </header>
      <div className={cn("flex flex-1 flex-col", fond && "bg-background md:rounded-b-xl")}>
        <PageBody>
          <div role="status" aria-label={t("chargement")} className={`flex flex-col gap-4 md:gap-6 ${DIFFERE}`}>
            {children}
          </div>
        </PageBody>
      </div>
    </>
  )
}

export function SqueletteCartes({ nombre = 4 }: { nombre?: number }) {
  return (
    <Section className="grid grid-cols-2 gap-3 @3xl/main:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
      {Array.from({ length: nombre }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
    </Section>
  )
}

export function SqueletteTableau({ lignes = 6, filtres = true }: { lignes?: number; filtres?: boolean }) {
  return (
    <Section className="grid gap-2">
      {filtres && (
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-9 w-full max-w-sm" />
          <Skeleton className="h-9 w-28" />
        </div>
      )}
      <div className="grid gap-px overflow-hidden rounded-lg border">
        <Skeleton className="h-10 rounded-none" />
        {Array.from({ length: lignes }, (_, i) => <Skeleton key={i} className="h-12 rounded-none opacity-60" />)}
      </div>
    </Section>
  )
}

export function SqueletteOnglets({ nombre = 6 }: { nombre?: number }) {
  return (
    <Section className="flex gap-2 overflow-hidden">
      {Array.from({ length: nombre }, (_, i) => <Skeleton key={i} className="h-8 w-24 shrink-0" />)}
    </Section>
  )
}

export function SqueletteFormulaire({ champs = 6 }: { champs?: number }) {
  return (
    <Section>
      <div className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2 md:p-6">
        {Array.from({ length: champs }, (_, i) => (
          <div key={i} className="grid gap-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-9" />
          </div>
        ))}
        <Skeleton className="h-9 w-32 sm:col-span-2" />
      </div>
    </Section>
  )
}
