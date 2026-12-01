import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { exiger } from "@/lib/contexte"
import { libelleFonctions } from "@/lib/organigramme"
import { NouvelUtilisateur } from "./nouvel-utilisateur"
import { UtilisateursTable } from "./utilisateurs-table"

export const metadata: Metadata = { title: "Utilisateurs" }

export default async function PageUtilisateurs() {
  const ctx = await exiger("admin.users")
  const t = await getTranslations("roles")
  const [{ data: roles }, { data: departements }, affectations] = await Promise.all([
    ctx.supabase
      .from("user_roles")
      .select("user_id, role, departments(code), profiles(id, nom_complet, email, fonction, telephone, desactive_le)")
      .eq("organization_id", ctx.organisation.id),
    ctx.supabase.from("departments").select("id, code, nom").eq("organization_id", ctx.organisation.id).order("code"),
    ctx.supabase.from("fonctions_membres").select("user_id, fonctions").eq("organization_id", ctx.organisation.id),
  ])
  if (affectations.error) throw affectations.error
  const fonctions = new Map(affectations.data.map((a) => [a.user_id, libelleFonctions(a.fonctions, { avecDepartement: true })]))

  const parId = new Map<
    string,
    { id: string; nom: string; email: string; fonction: string | null; organigramme: string; telephone: string | null; desactive: boolean; roles: string[] }
  >()
  for (const r of roles ?? []) {
    if (!r.profiles) continue
    const u = parId.get(r.user_id) ?? {
      id: r.profiles.id,
      nom: r.profiles.nom_complet,
      email: r.profiles.email ?? "",
      fonction: r.profiles.fonction,
      organigramme: fonctions.get(r.user_id) ?? "",
      telephone: r.profiles.telephone,
      desactive: !!r.profiles.desactive_le,
      roles: [],
    }
    u.roles.push(r.departments ? `${t(r.role)} (${r.departments.code})` : t(r.role))
    parId.set(r.user_id, u)
  }
  const utilisateurs = [...parId.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"))

  return (
    <>
      <SiteHeader
        titre="Utilisateurs"
        sousTitre={`${utilisateurs.length} membre${utilisateurs.length > 1 ? "s" : ""} de ${ctx.organisation.nom}`}
        actions={
          <NouvelUtilisateur
            departements={departements ?? []}
            peutAdmin={ctx.roles.includes("admin_systeme")}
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
