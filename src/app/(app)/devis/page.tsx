import type { Metadata } from "next"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { chargerPage, criteresListe, parametre } from "@/lib/listes"
import { exiger } from "@/lib/contexte"
import { ListeFinance } from "../finance/liste-finance"

export const metadata: Metadata = { title: "Devis" }

export default async function PageDevis({ searchParams }: PageProps<"/devis">) {
  const { supabase, organisation } = await exiger("devis.read")
  const params = await searchParams
  const criteres = criteresListe(params, ["numero", "statut", "client", "date", "echeance", "montant"])
  const { lignes, liste } = await chargerPage(criteres, (de, a) =>
    supabase.rpc("liste_devis", {
      p_org: organisation.id, p_q: criteres.q, p_statut: parametre(params, "statut"),
    }, { count: "exact" })
      .order(criteres.tri, { ascending: !criteres.desc })
      .order("id")
      .range(de, a)
  )

  return (
    <>
      <SiteHeader titre="Devis" sousTitre={`${liste.total} devis`} />
      <PageBody>
        <Section>
          <ListeFinance genre="devis" lignes={lignes.map((l) => ({ ...l, lien: "/pdf/devis/" + l.id }))} liste={liste} />
        </Section>
      </PageBody>
    </>
  )
}
