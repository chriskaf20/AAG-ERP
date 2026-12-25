import { DownloadIcon, FileTextIcon } from "lucide-react"
import { Card } from "@/components/ui/card"
import { getTranslations } from "next-intl/server"
import type { Database } from "@/lib/database"
import { formatDate } from "@/lib/format"

type Piece = Database["public"]["Functions"]["portail_documents"]["Returns"][number]

export async function DocumentsPartages({ documents }: { documents: Piece[] }) {
  const t = await getTranslations("documents")
  return <section className="grid gap-3">
    <div className="space-y-1"><h2 className="text-xl font-semibold tracking-tight">Documents partagés</h2><p className="text-sm text-muted-foreground">Pièces mises à votre disposition par Atlas Africa Group.</p></div>
    {documents.length === 0 ? <Card className="flex-row items-center gap-3 p-5"><FileTextIcon aria-hidden className="size-7 shrink-0 text-muted-foreground"/><p className="text-sm text-muted-foreground">Aucun document partagé pour le moment.</p></Card> : (
      <Card className="gap-0 p-0"><ul className="divide-y divide-border">
        {documents.map(d => <li key={d.id}>
          <a href={"/portail/documents/" + d.id} className="group flex min-w-0 items-center gap-3 p-4 transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-primary dark:text-accent"><FileTextIcon className="size-5" aria-hidden /></span>
            <span className="grid min-w-0 flex-1 gap-1"><span className="break-words font-semibold">{d.libelle ?? d.nom_fichier}</span><span className="text-xs text-muted-foreground">{t.has(d.type) ? t(d.type) : d.type} · v{d.version} · {formatDate(d.partage_le)}</span></span>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-primary dark:text-accent"><DownloadIcon className="size-4" aria-hidden /></span>
            <span className="sr-only">Télécharger</span>
          </a>
        </li>)}
      </ul></Card>
    )}
  </section>
}
