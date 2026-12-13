import type { Metadata } from "next"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { chargerPage, criteresListe, parametre } from "@/lib/listes"
import { exiger } from "@/lib/contexte"
import { ListeFinance } from "../finance/liste-finance"

export const metadata: Metadata = { title: "Factures" }

export default async function PageFactures({ searchParams }: PageProps<"/factures">) {
  const { supabase, organisation } = await exiger("factures.read")
  const params = await searchParams
  const criteres = criteresListe(params, ["numero", "statut", "client", "date", "echeance", "montant", "reste"])
  const { lignes, liste } = await chargerPage(criteres, (de, a) =>
    supabase.rpc("liste_factures", {
      p_org: organisation.id, p_q: criteres.q, p_statut: parametre(params, "statut"),
    }, { count: "exact" })
      .order(criteres.tri, { ascending: !criteres.desc })
      .order("id")
      .range(de, a)
  )

  return (
    <>
      <SiteHeader titre="Factures" sousTitre={`${liste.total} facture${liste.total > 1 ? "s" : ""}`} />
      <PageBody>
        <Section>
          <ListeFinance genre="factures" lignes={lignes.map((l) => ({ ...l, lien: "/pdf/factures/" + l.id }))} liste={liste} />
        </Section>
      </PageBody>
    </>
  )
}
