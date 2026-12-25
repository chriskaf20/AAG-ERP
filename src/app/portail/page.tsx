import type { Metadata } from "next"
import Link from "next/link"
import { ArrowUpRightIcon, FolderOpenIcon } from "lucide-react"
import { Card } from "@/components/ui/card"

import { StatutBadge } from "@/components/statut-badge"
import { formatDate } from "@/lib/format"
import { exigerPortail } from "@/lib/portail"
import { DocumentsPartages } from "./documents-partages"

export const metadata: Metadata = { title: "Portail client" }

export default async function PagePortail() {
  const { supabase, organisation } = await exigerPortail()
  const [dossiers, documents] = await Promise.all([
    supabase.rpc("portail_dossiers", { p_org: organisation.id }),
    supabase.rpc("portail_documents", { p_org: organisation.id }),
  ])
  if (dossiers.error) throw dossiers.error
  if (documents.error) throw documents.error
  return <>
    <section className="grid gap-4">
      <div className="space-y-2"><p className="atlas-eyebrow">Votre espace personnel</p><h1 className="text-3xl font-semibold tracking-[-0.04em]">Mes dossiers</h1><p className="text-sm text-muted-foreground">Suivez l’avancement de vos prestations et retrouvez les documents partagés.</p></div>
      {dossiers.data.length === 0 && <Card className="items-center gap-2 p-8 text-center"><FolderOpenIcon className="size-8 text-muted-foreground" aria-hidden /><p className="font-semibold">Aucun dossier disponible</p><p className="text-sm text-muted-foreground">Les nouveaux dossiers apparaîtront ici lorsqu’ils seront accessibles à votre compte.</p></Card>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {dossiers.data.map(d => <li key={d.id} className="min-w-0">
          <Link href={"/portail/dossiers/" + d.id} className="group flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-[var(--atlas-surface-shadow)] transition-colors hover:border-ring focus-visible:ring-2 focus-visible:ring-ring/50">
            <div className="flex items-start justify-between gap-3"><span className="flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-primary dark:text-accent"><FolderOpenIcon className="size-5" aria-hidden /></span><ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground group-hover:text-primary dark:group-hover:text-accent" aria-hidden /></div>
            <div className="grid min-w-0 gap-1"><span className="text-xs font-medium text-muted-foreground">{d.numero}</span><span className="break-words text-base font-semibold">{d.service}</span></div>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"><span className="text-xs text-muted-foreground">{formatDate(d.date_reception)}</span><StatutBadge statut={d.statut}/></div>
          </Link>
        </li>)}
      </ul>
    </section>
    <DocumentsPartages documents={documents.data} />
  </>
}
