import type { Metadata } from "next"

import { ButtonLink } from "@/components/button-link"
import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { chargerPage, criteresListe, parametre } from "@/lib/listes"
import { exiger } from "@/lib/contexte"
import { a } from "@/lib/permissions"
import { ClientsTable } from "./clients-table"

export const metadata: Metadata = { title: "Clients" }

export default async function PageClients({ searchParams }: PageProps<"/clients">) {
  const { supabase, permissions, organisation } = await exiger("clients.read")
  const params = await searchParams
  const criteres = criteresListe(params, ["raison_sociale", "type", "rccm", "nb_dossiers"], "raison_sociale")
  const { lignes, liste } = await chargerPage(criteres, (de, a) =>
    supabase.rpc("liste_clients", {
      p_org: organisation.id, p_q: criteres.q, p_type: parametre(params, "type"),
    }, { count: "exact" })
      .order(criteres.tri, { ascending: !criteres.desc })
      .order("id")
      .range(de, a)
  )

  return (
    <>
      <SiteHeader
        titre="Clients"
        sousTitre={`${liste.total} client${liste.total > 1 ? "s" : ""}`}
        actions={
          a(permissions, "clients.write") ? (
            <ButtonLink href="/clients/nouveau" size="sm">
              Nouveau client
            </ButtonLink>
          ) : null
        }
      />
      <PageBody>
        <Section>
          <ClientsTable clients={lignes} liste={liste} />
        </Section>
      </PageBody>
    </>
  )
}
