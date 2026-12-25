"use client"

import * as React from "react"
import Form from "next/form"
import Link from "next/link"
import { BellIcon, ChevronDownIcon, SearchIcon } from "lucide-react"

import { marquerNotificationsLues } from "@/app/(app)/actions-notifications"
import { useCompteCourant, type CompteCourant } from "@/components/compte-courant"
import { AvatarCompte, ElementsMenuCompte } from "@/components/nav-user"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { formatDepuis } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Recherche rapide : ouvre la liste des dossiers filtrée (numéro, client, service). */
export function RechercheEntete({ className, onSubmit }: { className?: string; onSubmit?: () => void }) {
  return (
    <Form action="/dossiers" role="search" onSubmit={onSubmit} className={cn("relative w-full max-w-xs", className)}>
      <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        name="q"
        type="search"
        aria-label="Rechercher un dossier ou un client"
        placeholder="Rechercher un dossier…"
        className="h-10 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring/50"
      />
    </Form>
  )
}

function Notifications({ notifications, nonLues }: Pick<CompteCourant, "notifications" | "nonLues">) {
  const [, demarrer] = React.useTransition()
  const lire = (ids?: string[]) => demarrer(() => marquerNotificationsLues(ids))

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon" className="relative size-10 rounded-lg border border-border bg-card [&_svg]:size-5" aria-label={nonLues ? `Notifications, ${nonLues} non lue(s)` : "Notifications"} />
        }
      >
        <BellIcon />
        {nonLues > 0 && (
          <span aria-hidden className="absolute top-0 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-4 font-semibold text-accent-foreground ring-2 ring-background">
            {nonLues > 9 ? "9+" : nonLues}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] gap-0 p-0">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
          <PopoverTitle>Notifications</PopoverTitle>
          {nonLues > 0 && (
            <button type="button" onClick={() => lire()} className="text-xs font-medium text-muted-foreground hover:text-foreground">
              Tout marquer comme lu
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">Aucune notification</p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {notifications.map((n) => {
              const contenu = (
                <>
                  <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.lue ? "bg-transparent" : "bg-accent")} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className={cn("text-sm", !n.lue && "font-medium")}>{n.titre}</span>
                    {n.message && <span className="line-clamp-2 text-xs text-muted-foreground">{n.message}</span>}
                    <span className="text-xs text-muted-foreground">{formatDepuis(n.date)}</span>
                  </span>
                  {!n.lue && <span className="sr-only">Non lue</span>}
                </>
              )
              const classe = "flex gap-2.5 px-3 py-2.5 transition-colors hover:bg-muted/60"
              return (
                <li key={n.id}>
                  {n.lien ? (
                    <Link href={n.lien} className={classe} onClick={() => !n.lue && lire([n.id])}>{contenu}</Link>
                  ) : (
                    <div className={classe}>{contenu}</div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Partie droite de la barre du haut : recherche, notifications, compte. */
export function OutilsEntete() {
  const compte = useCompteCourant()
  const [rechercheOuverte, setRechercheOuverte] = React.useState(false)
  if (!compte) return null
  const { utilisateur } = compte

  return (
    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
      {compte.recherche && <>
        <RechercheEntete className="hidden w-56 xl:block 2xl:w-80" />
        <Popover open={rechercheOuverte} onOpenChange={setRechercheOuverte}>
          <PopoverTrigger render={<Button size="icon" variant="ghost" className="size-10 rounded-lg border border-border bg-card xl:hidden" aria-label="Rechercher" />}><SearchIcon className="size-5" aria-hidden /></PopoverTrigger>
          <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] xl:hidden">
            <PopoverTitle>Rechercher un dossier</PopoverTitle>
            <RechercheEntete className="max-w-none" onSubmit={() => setRechercheOuverte(false)} />
          </PopoverContent>
        </Popover>
      </>}
      <Notifications notifications={compte.notifications} nonLues={compte.nonLues} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button type="button" className="flex h-10 items-center gap-2 rounded-lg border border-border bg-card p-1 pr-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:bg-muted sm:pr-2" />}
          aria-label="Mon compte"
        >
          <AvatarCompte utilisateur={utilisateur} className="size-8" />
          <span className="hidden max-w-40 text-left leading-tight md:grid">
            <span className="truncate text-sm font-medium">{utilisateur.nom}</span>
            <span className="truncate text-xs text-muted-foreground">{utilisateur.roles}</span>
          </span>
          <ChevronDownIcon aria-hidden className="hidden size-4 text-muted-foreground md:block" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          <ElementsMenuCompte utilisateur={utilisateur} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
