import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { exiger } from "@/lib/contexte"
import { liensPhotos } from "@/lib/photos"
import { NouvelUtilisateur } from "./nouvel-utilisateur"
import { UtilisateursTable } from "./utilisateurs-table"

export const metadata: Metadata = { title: "Utilisateurs" }

export default async function PageUtilisateurs() {
  const ctx = await exiger("admin.users")
  const t = await getTranslations("roles")
  const { data: roles, error } = await ctx.supabase
    .from("user_roles")
    .select("user_id, role, departments(code), profiles(id, nom_complet, email, telephone, desactive_le, photo)")
    .eq("organization_id", ctx.organisation.id)
  if (error) throw new Error("Impossible de charger les accès des utilisateurs", { cause: error })

  const parId = new Map<
    string,
    { id: string; nom: string; email: string; telephone: string | null; desactive: boolean; roles: string[]; photo: string | null }
  >()
  for (const r of roles ?? []) {
    if (!r.profiles) continue
    const u = parId.get(r.user_id) ?? {
      id: r.profiles.id,
      nom: r.profiles.nom_complet,
      email: r.profiles.email ?? "",
      telephone: r.profiles.telephone,
      desactive: !!r.profiles.desactive_le,
      roles: [],
      photo: r.profiles.photo,
    }
    u.roles.push(r.departments ? `${t(r.role)} (${r.departments.code})` : t(r.role))
    parId.set(r.user_id, u)
  }
  const photos = await liensPhotos(ctx.supabase, [...parId.values()].map((u) => u.photo))
  const utilisateurs = [...parId.values()]
    .map((u) => ({ ...u, photo: u.photo ? photos.get(u.photo) ?? null : null }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))

  return (
    <>
      <SiteHeader
        titre="Utilisateurs"
        sousTitre={`${utilisateurs.length} membre${utilisateurs.length > 1 ? "s" : ""} de ${ctx.organisation.nom}`}
        actions={
          <NouvelUtilisateur
            departements={ctx.departementsOrg}
            peutSuper={ctx.roles.includes("super_admin")}
            serviceRoleOk={Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)}
          />
        }
      />
      <PageBody>
        <Section>
          <UtilisateursTable utilisateurs={utilisateurs} moi={ctx.userId} />
        </Section>
      </PageBody>
    </>
  )
}
