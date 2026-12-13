import type { Metadata } from "next"

import { ButtonLink } from "@/components/button-link"
import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { exiger } from "@/lib/contexte"
import { chargerPage, criteresListe, parametre } from "@/lib/listes"
import { toutesLesLignes } from "@/lib/pagination"
import { a, LECTURE_DOSSIERS } from "@/lib/permissions"
import { DossiersView } from "./dossiers-view"

export const metadata: Metadata = { title: "Dossiers" }

export default async function PageDossiers({ searchParams }: PageProps<"/dossiers">) {
  const [sp, ctx] = await Promise.all([searchParams, exiger(...LECTURE_DOSSIERS)])
  const { permissions, supabase, organisation, departementsOrg } = ctx
  const criteres = criteresListe(sp, ["numero", "client", "statut", "departement", "responsable", "date_reception", "budget_indicatif"])
  const kanban = parametre(sp, "vue") === "kanban"
  const responsable = parametre(sp, "responsable")
  const filtres = {
    p_org: organisation.id,
    p_q: criteres.q,
    p_statut: kanban ? "" : parametre(sp, "statut"),
    p_dept: parametre(sp, "departement"),
    p_resp: responsable === "moi" ? ctx.userId : responsable,
  }

  const requete = (de: number, a: number) => supabase
    .rpc("liste_dossiers", filtres, kanban ? {} : { count: "exact" })
    .order(criteres.tri, { ascending: !criteres.desc })
    .order("id")
    .range(de, a)

  async function tableauKanban() {
    const { data, error } = await toutesLesLignes(requete)
    if (error) throw error
    return { lignes: data, liste: { ...criteres, page: 1, total: data.length } }
  }
  const [{ lignes, liste }, responsables] = await Promise.all([
    kanban ? tableauKanban() : chargerPage(criteres, requete),
    toutesLesLignes((de, a) => supabase.rpc("responsables_visibles", { p_org: organisation.id })
      .order("nom").order("id").range(de, a)),
  ])
  if (responsables.error) throw responsables.error

  return (
    <>
      <SiteHeader
        titre="Dossiers"
        sousTitre={`${liste.total} dossier${liste.total > 1 ? "s" : ""}`}
        actions={
          a(permissions, "dossiers.create") ? (
            <ButtonLink href="/dossiers/nouveau" size="sm">
              Nouveau dossier
            </ButtonLink>
          ) : null
        }
      />
      <PageBody>
        <Section>
          <DossiersView
            dossiers={lignes}
            departements={departementsOrg}
            responsables={responsables.data}
            liste={liste}
          />
        </Section>
      </PageBody>
    </>
  )
}
