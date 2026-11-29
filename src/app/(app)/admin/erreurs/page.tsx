import type { Metadata } from "next"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { exiger } from "@/lib/contexte"
import { formatDateHeure } from "@/lib/format"

export const metadata: Metadata = { title: "Erreurs serveur" }

type ErreurServeur = { id: number; created_at: string; message: string; digest: string | null; chemin: string | null; methode: string | null }

export default async function ErreursServeur() {
  const ctx = await exiger("admin.settings")
  const { data: brut, error } = await ctx.supabase.rpc("erreurs_recentes", { p_limite: 200 })
  const data = brut as ErreurServeur[] | null

  return (
    <>
      <SiteHeader titre="Erreurs serveur" sousTitre="200 dernières erreurs (conservées 30 jours)" />
      <PageBody>
        <Section>
          {error ? (
            <p className="text-sm text-muted-foreground">Réservé à l’administrateur système et au gérant.</p>
          ) : !data?.length ? (
            <p className="text-sm text-muted-foreground">Aucune erreur enregistrée.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader className="bg-muted">
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Requête</TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead>Référence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap">{formatDateHeure(e.created_at)}</TableCell>
                      <TableCell className="max-w-64 truncate">
                        {e.methode && <Badge variant="outline" className="mr-2">{e.methode}</Badge>}
                        {e.chemin ?? "—"}
                      </TableCell>
                      <TableCell className="max-w-[32rem] whitespace-normal break-words text-muted-foreground">
                        {e.message}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{e.digest ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Section>
      </PageBody>
    </>
  )
}
