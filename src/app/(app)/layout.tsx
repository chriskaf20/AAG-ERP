import { AppSidebar } from "@/components/app-sidebar"
import { CompteCourantProvider, type CompteCourant } from "@/components/compte-courant"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { getTranslations } from "next-intl/server"
import { forbidden } from "next/navigation"

import { getContexte } from "@/lib/contexte"
import { menuNavigation } from "@/lib/navigation"
import { aUne, LECTURE_DOSSIERS } from "@/lib/permissions"
import { liensPhotos } from "@/lib/photos"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContexte()
  if (ctx.permissions.length === 0) forbidden()
  const notifications = () => ctx.supabase.from("notifications")
  const [groupes, t, photos, recentes, nonLues] = await Promise.all([
    menuNavigation(ctx.permissions, ctx.roles.includes("client")),
    getTranslations("roles"),
    liensPhotos(ctx.supabase, [ctx.profil?.photo]),
    notifications().select("id, titre, message, lien, lu_le, created_at")
      .eq("organization_id", ctx.organisation.id).eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(8),
    notifications().select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organisation.id).eq("user_id", ctx.userId).is("lu_le", null),
  ])
  const compte: CompteCourant = {
    utilisateur: {
      nom: ctx.profil?.nom_complet || ctx.email,
      email: ctx.email,
      roles: ctx.roles.map((r) => t(r)).join(", "),
      photo: ctx.profil?.photo ? photos.get(ctx.profil.photo) ?? null : null,
    },
    recherche: aUne(ctx.permissions, ...LECTURE_DOSSIERS),
    notifications: (recentes.data ?? []).map((n) => ({
      id: n.id, titre: n.titre, message: n.message, lien: n.lien, lue: !!n.lu_le, date: n.created_at,
    })),
    nonLues: nonLues.count ?? 0,
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 66)",
          "--header-height": "calc(var(--spacing) * 16)",
        } as React.CSSProperties
      }
    >
      <AppSidebar
        variant="inset"
        organisation={{
          id: ctx.organisation.id,
          nom: ctx.organisation.nom,
          sigle: ctx.organisation.sigle,
        }}
        organisations={ctx.organisations}
        utilisateur={compte.utilisateur}
        groupes={groupes}
      />
      <SidebarInset className="atlas-workspace md:peer-data-[variant=inset]:rounded-2xl">
        <CompteCourantProvider valeur={compte}>{children}</CompteCourantProvider>
      </SidebarInset>
    </SidebarProvider>
  )
}
