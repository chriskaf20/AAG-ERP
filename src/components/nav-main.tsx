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

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

import type { IconeNav, NavGroupe } from "@/lib/navigation"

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
  const { setOpenMobile } = useSidebar()
  // Entrée cliquée : active tout de suite, sans attendre la nouvelle page
  const [clic, setClic] = React.useState<{ url: string; depuis: string } | null>(null)

  // L'élément actif est celui dont l'URL est le préfixe le plus long du chemin courant
  const toutes = groupes.flatMap((g) => g.items.map((i) => i.url))
  const actuelle = toutes
    .filter((u) => pathname === u || pathname.startsWith(`${u}/`))
    .sort((a, b) => b.length - a.length)[0]
  const active = clic?.depuis === pathname ? clic.url : actuelle

  return (
    <>
      {groupes.map((groupe) => (
        <SidebarGroup key={groupe.titre}>
          <SidebarGroupLabel>{groupe.titre}</SidebarGroupLabel>
          <SidebarMenu>
            {groupe.items.map((item) => {
              const Icone = ICONES[item.icone]
              return (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton
                  tooltip={item.titre}
                  isActive={item.url === active}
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
        </SidebarGroup>
      ))}
    </>
  )
}
