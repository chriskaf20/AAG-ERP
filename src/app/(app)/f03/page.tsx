import type { Metadata } from "next"
import Link from "next/link"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ButtonLink } from "@/components/button-link"
import { Badge } from "@/components/ui/badge"
import { chargerPage, criteresListe, parametre, PAR_PAGE } from "@/lib/listes"
import { exiger } from "@/lib/contexte"
import { LECTURE_DOSSIERS } from "@/lib/permissions"

export const metadata: Metadata = { title: "Cahiers des charges F-03" }

const etapes: Record<string, string> = {
  brouillon: "Brouillon", soumis: "À valider", a_corriger: "À corriger", valide: "Accord client attendu",
}

export default async function CahiersDesCharges({ searchParams }: PageProps<"/f03">) {
  const { supabase, organisation, departementsOrg } = await exiger(...LECTURE_DOSSIERS)
  const params = await searchParams
  const departement = parametre(params, "departement")
  const { lignes: data, liste } = await chargerPage(criteresListe(params, [], "numero"), (de, a) => {
    const requete = supabase.rpc("dossiers_f03", { p_org: organisation.id }, { count: "exact" })
    if (departement) requete.eq("departement", departement)
    return requete.order("numero", { ascending: false }).order("id").range(de, a)
  })
  const lien = (page: number) => "/f03?" + new URLSearchParams({ departement, page: String(page) })

  return (
    <>
      <SiteHeader titre="Cahiers des charges F-03" />
      <PageBody>
        <Section>
          <Card>
            <CardHeader className="gap-3">
              <CardTitle>{liste.total} dossier{liste.total > 1 ? "s" : ""}</CardTitle>
              <nav className="flex flex-wrap gap-2" aria-label="Filtrer par département">
                <ButtonLink href="/f03" size="sm" variant={departement ? "outline" : "default"}>Tous</ButtonLink>
                {departementsOrg.map(d =>
                  <ButtonLink key={d.id} href={"/f03?departement=" + encodeURIComponent(d.code)}
                    size="sm" variant={departement === d.code ? "default" : "outline"}>{d.code}</ButtonLink>
                )}
              </nav>
            </CardHeader>
            <CardContent>
              {!data?.length ? <p className="text-sm text-muted-foreground">Aucun dossier accessible pour cette sélection.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Dossier</TableHead><TableHead>Département</TableHead><TableHead>Client</TableHead><TableHead>Service</TableHead><TableHead>Suivi du F-03</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {data.map(d => <TableRow key={d.id}>
                      <TableCell><Link className="font-medium text-primary underline underline-offset-2" href={`/f03/${d.id}`}>{d.numero}</Link></TableCell>
                      <TableCell><Badge variant="outline">{d.departement}</Badge></TableCell>
                      <TableCell>{d.client}</TableCell>
                      <TableCell className="max-w-xs whitespace-normal">{d.service}</TableCell>
                      <TableCell>
                        {d.etat === "valide" && d.accord ? "Validé et accepté"
                          : etapes[d.etat] ?? (d.version ? "À réviser" : d.obligatoire ? "À préparer" : "Facultatif")}
                      </TableCell>
                    </TableRow>)}
                  </TableBody>
                </Table>
              )}
              {liste.total > PAR_PAGE && <div className="mt-4 flex items-center justify-end gap-3">
                {liste.page > 1 && <ButtonLink variant="outline" size="sm" href={lien(liste.page - 1)}>Précédent</ButtonLink>}
                <span className="text-sm">Page {liste.page} sur {Math.ceil(liste.total / PAR_PAGE)}</span>
                {liste.page * PAR_PAGE < liste.total && <ButtonLink variant="outline" size="sm" href={lien(liste.page + 1)}>Suivant</ButtonLink>}
              </div>}
            </CardContent>
          </Card>
        </Section>
      </PageBody>
    </>
  )
}
