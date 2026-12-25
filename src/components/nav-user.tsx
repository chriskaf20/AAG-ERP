"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useTheme } from "@/components/theme-provider"
import Link from "next/link"
import { CircleUserRoundIcon, EllipsisVerticalIcon, LogOutIcon, MoonIcon, SunIcon } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { initiales } from "@/lib/format"
import { cn } from "@/lib/utils"

export type CompteAffiche = { nom: string; email: string; roles: string; photo?: string | null }

/** Photo de profil, ou initiales sur fond or à défaut. */
export function AvatarCompte({ utilisateur, className }: { utilisateur: Pick<CompteAffiche, "nom" | "photo">; className?: string }) {
  return (
    <Avatar className={cn("size-8", className)}>
      {utilisateur.photo && <AvatarImage src={utilisateur.photo} alt="" />}
      <AvatarFallback className="bg-sidebar-primary font-medium text-sidebar-primary-foreground">
        {initiales(utilisateur.nom)}
      </AvatarFallback>
    </Avatar>
  )
}

/** Contenu du menu du compte : identité, profil, thème, déconnexion. */
export function ElementsMenuCompte({ utilisateur }: { utilisateur: CompteAffiche }) {
  const { resolvedTheme, setTheme } = useTheme()
  const t = useTranslations()
  const router = useRouter()

  const seDeconnecter = async () => {
    await fetch("/auth/deconnexion", { method: "POST" })
    router.replace("/connexion")
    router.refresh()
  }

  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex items-center gap-2.5 font-normal">
          <AvatarCompte utilisateur={utilisateur} className="size-9" />
          <span className="grid min-w-0">
            <span className="truncate font-medium text-foreground">{utilisateur.nom}</span>
            <span className="truncate text-xs text-muted-foreground">{utilisateur.email}</span>
          </span>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href="/profil" />}>
          <CircleUserRoundIcon />
          {t("nav.profil")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
          {t("nav.theme")}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={seDeconnecter}>
        <LogOutIcon />
        {t("nav.deconnexion")}
      </DropdownMenuItem>
    </>
  )
}

export function NavUser({ utilisateur }: { utilisateur: CompteAffiche }) {
  const { isMobile } = useSidebar()

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="gap-3 rounded-lg bg-sidebar-accent/40 data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
              />
            }
          >
            <AvatarCompte utilisateur={utilisateur} />
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate text-[13px] font-medium">{utilisateur.nom}</span>
              <span className="truncate text-xs text-sidebar-foreground/70">
                {utilisateur.roles}
              </span>
            </div>
            <EllipsisVerticalIcon className="ml-auto size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <ElementsMenuCompte utilisateur={utilisateur} />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
