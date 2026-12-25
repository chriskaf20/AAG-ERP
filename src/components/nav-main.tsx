"use client"

import * as React from "react"
import Link, { useLinkStatus } from "next/link"
import { usePathname } from "next/navigation"
import {
  BanknoteIcon,
  BarChart3Icon,
  CalendarDaysIcon,
  ClipboardListIcon,
  BugIcon,
  ChevronRightIcon,
  IdCardIcon,
  HistoryIcon,
  Building2Icon,
  FilePlus2Icon,
  FileSignatureIcon,
  FolderKanbanIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LoaderCircleIcon,
  PackageIcon,
  ReceiptTextIcon,
  Settings2Icon,
  ShieldCheckIcon,
  TruckIcon,
  UsersIcon,
} from "lucide-react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

import type { IconeNav, NavGroupe } from "@/lib/navigation"
import { cn } from "@/lib/utils"

const LIBELLE = "h-8 text-[10px] font-semibold tracking-[0.13em] text-sidebar-foreground/65 uppercase"

const ICONES: Record<IconeNav, React.ComponentType> = {
  tableau: LayoutDashboardIcon,
  missions: ClipboardListIcon,
  planning: CalendarDaysIcon,
  rapports: BarChart3Icon,
  audit: HistoryIcon,
  erreurs: BugIcon,
  employes: IdCardIcon,
  dossiers: FolderKanbanIcon,
  nouveau: FilePlus2Icon,
  clients: Building2Icon,
  finance: LandmarkIcon,
  fournisseurs: TruckIcon,
  stock: PackageIcon,
  portail: FolderKanbanIcon,
  "bons-commande": ClipboardListIcon,
  devis: FileSignatureIcon,
  factures: ReceiptTextIcon,
  paiements: BanknoteIcon,
  services: PackageIcon,
  utilisateurs: UsersIcon,
  roles: ShieldCheckIcon,
  parametres: Settings2Icon,
}

/** Indicateur discret pendant que la page demandée se charge. */
function EnCours() {
  const { pending } = useLinkStatus()
  return pending ? <LoaderCircleIcon aria-hidden className="ml-auto animate-spin text-sidebar-foreground/60" /> : null
}

export function NavMain({ groupes }: { groupes: NavGroupe[] }) {
  const pathname = usePathname()
  const { setOpenMobile, state, isMobile } = useSidebar()
  const iconesSeules = state === "collapsed" && !isMobile
  // Groupes repliables ouverts ou fermés à la main ; sinon, ouverts s’ils contiennent la page active
  const [ouverts, setOuverts] = React.useState<Record<string, boolean>>({})
  // Entrée cliquée : active tout de suite, sans attendre la nouvelle page
  const [clic, setClic] = React.useState<{ url: string; depuis: string } | null>(null)

  // L'élément actif est celui dont l'URL est le préfixe le plus long du chemin courant
  const toutes = groupes.flatMap((g) => g.items.map((i) => i.url))
  const actuelle = toutes
    .filter((u) => pathname === u || pathname.startsWith(`${u}/`))
    .sort((a, b) => b.length - a.length)[0]
  const active = clic?.depuis === pathname ? clic.url : actuelle

  const menu = (groupe: NavGroupe) => (
    <SidebarMenu className="gap-0.5">
      {groupe.items.map((item) => {
        const Icone = ICONES[item.icone]
        return (
          <SidebarMenuItem key={item.url}>
            <SidebarMenuButton
              tooltip={item.titre}
              isActive={item.url === active}
              className="h-9 rounded-lg px-2.5 text-[13px] font-medium text-sidebar-foreground/90 [&_svg]:text-sidebar-foreground/70 hover:[&_svg]:text-sidebar-accent-foreground data-active:bg-sidebar-primary data-active:text-sidebar-primary-foreground data-active:[&_svg]:text-sidebar-primary-foreground"
              render={
                <Link
                  href={item.url}
                  aria-current={item.url === active ? "page" : undefined}
                  onClick={() => {
                    setOpenMobile(false)
                    if (item.url !== actuelle) setClic({ url: item.url, depuis: pathname })
                  }}
                />
              }
            >
              <Icone />
              <span>{item.titre}</span>
              <EnCours />
            </SidebarMenuButton>
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )

  return (
    <>
      {groupes.map((groupe) => {
        if (!groupe.repliable) {
          return (
            <SidebarGroup key={groupe.titre} className="px-3 py-1.5 group-data-[collapsible=icon]:px-2">
              <SidebarGroupLabel className={LIBELLE}>{groupe.titre}</SidebarGroupLabel>
              {menu(groupe)}
            </SidebarGroup>
          )
        }
        // Groupe secondaire : replié sauf s’il contient la page ouverte ; toujours déplié en mode icônes
        const contientActive = groupe.items.some((i) => i.url === active)
        const ouvert = iconesSeules || (ouverts[groupe.titre] ?? contientActive)
        return (
          <SidebarGroup key={groupe.titre} className="px-3 py-1.5 group-data-[collapsible=icon]:px-2">
            <Collapsible open={ouvert} onOpenChange={(o) => setOuverts((e) => ({ ...e, [groupe.titre]: o }))}>
              <SidebarGroupLabel
                render={<CollapsibleTrigger />}
                className={cn(LIBELLE, "group/libelle w-full cursor-pointer transition-colors hover:text-sidebar-foreground")}
              >
                {groupe.titre}
                <ChevronRightIcon aria-hidden className="ml-auto transition-transform duration-200 group-data-panel-open/libelle:rotate-90" />
              </SidebarGroupLabel>
              <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0">
                {menu(groupe)}
              </CollapsibleContent>
            </Collapsible>
          </SidebarGroup>
        )
      })}
    </>
  )
}
