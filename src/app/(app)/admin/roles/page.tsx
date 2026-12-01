import type { Metadata } from "next"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { exiger } from "@/lib/contexte"
import type { Fonction } from "@/lib/organigramme"
import { MatriceRoles } from "./matrice-roles"

export const metadata: Metadata = { title: "Rôles" }

export default async function PageRoles() {
  const ctx = await exiger("admin.users")
  const [{ data: roles }, { data: departements }, affectations] = await Promise.all([
    ctx.supabase
      .from("user_roles")
      .select("id, user_id, role, department_id, departments(code), profiles(nom_complet, email)")
      .eq("organization_id", ctx.organisation.id),
    ctx.supabase.from("departments").select("id, code, nom").eq("organization_id", ctx.organisation.id).order("code"),
    ctx.supabase.from("fonctions_membres").select("user_id, fonctions").eq("organization_id", ctx.organisation.id),
  ])
  if (affectations.error) throw affectations.error
  const parMembre = new Map(affectations.data.map((a) => [a.user_id, a.fonctions]))

  const parId = new Map<
    string,
    { id: string; nom: string; email: string; fonctions: Fonction[]; roles: { id: string; role: string; dept: string | null }[] }
  >()
  for (const r of roles ?? []) {
    const u = parId.get(r.user_id) ?? {
      id: r.user_id,
      nom: r.profiles?.nom_complet ?? "—",
      email: r.profiles?.email ?? "",
      fonctions: parMembre.get(r.user_id) ?? [],
      roles: [],
    }
    u.roles.push({ id: r.id, role: r.role, dept: r.departments?.code ?? null })
    parId.set(r.user_id, u)
  }

  return (
    <>
      <SiteHeader titre="Rôles et fonctions" sousTitre="Fonctions dans l’organigramme et droits d’accès des membres" />
      <PageBody>
        <Section>
          <MatriceRoles
            utilisateurs={[...parId.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"))}
            departements={departements ?? []}
            peutAdmin={ctx.roles.includes("admin_systeme")}
            peutSuper={ctx.roles.includes("super_admin")}
            moi={ctx.userId}
          />
        </Section>
      </PageBody>
    </>
  )
}
