import Link from "next/link"
import { ArrowLeftIcon, CalendarDaysIcon } from "lucide-react"
import { Card } from "@/components/ui/card"
import { notFound } from "next/navigation"
import { z } from "zod"

import { StatutBadge } from "@/components/statut-badge"
import { formatDate } from "@/lib/format"
import { exigerPortail } from "@/lib/portail"
import { DocumentsPartages } from "../../documents-partages"

export default async function DossierPortail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const { supabase, organisation } = await exigerPortail()
  const args = { p_org: organisation.id, p_dossier: id }
  const { data, error } = await supabase.rpc("portail_dossiers", args).maybeSingle()
  if (error) throw error
  if (!data) notFound()
  const documents = await supabase.rpc("portail_documents", args)
  if (documents.error) throw documents.error
  return <>
    <div className="grid gap-3">
      <Link href="/portail" className="flex w-fit items-center gap-2 text-sm font-semibold text-primary hover:underline dark:text-accent"><ArrowLeftIcon className="size-4" aria-hidden /> Mes dossiers</Link>
      <Card className="gap-3 p-5 sm:p-7"><p className="atlas-eyebrow">{data.numero}</p><h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">{data.service}</h1>
      <div className="flex flex-wrap items-center gap-3"><span className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDaysIcon className="size-4" aria-hidden /> {formatDate(data.date_reception)}</span><StatutBadge statut={data.statut}/></div></Card>
    </div>
    <DocumentsPartages documents={documents.data} />
  </>
}
