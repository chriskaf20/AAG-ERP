import { OutilsEntete } from "@/components/outils-entete"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

/** En-tête de page (bloc dashboard-01 adapté) : bouton sidebar, titre, actions. */
export function SiteHeader({
  titre,
  sousTitre,
  actions,
}: {
  titre: React.ReactNode
  sousTitre?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <header className="sticky top-0 z-20 flex min-h-(--header-height) shrink-0 items-center gap-2 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/90">
      <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap xl:px-8">
        <SidebarTrigger className="-ml-1 size-10 rounded-lg border border-border" aria-label="Ouvrir ou fermer la navigation" />
        <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block data-vertical:self-auto" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold tracking-tight sm:text-base">{titre}</h1>
          {sousTitre && <p className="truncate text-xs text-muted-foreground">{sousTitre}</p>}
        </div>
        {actions && <div className="order-last flex w-full flex-wrap items-center gap-2 border-t border-border pt-2 lg:order-none lg:w-auto lg:shrink-0 lg:border-0 lg:pt-0">{actions}</div>}
        <OutilsEntete />
      </div>
    </header>
  )
}
