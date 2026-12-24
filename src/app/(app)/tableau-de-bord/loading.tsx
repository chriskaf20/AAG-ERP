import { Section } from "@/components/page-body"
import { PageEnChargement } from "@/components/squelettes"
import { Skeleton } from "@/components/ui/skeleton"

// Même disposition que la page : titre, quatre chiffres, courbe et anneau, trois cartes
export default function Chargement() {
  return (
    <PageEnChargement fond>
      <Section className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-40 rounded-lg" />
      </Section>
      <Section className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 @5xl/main:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className={i === 0 ? "h-40 rounded-xl bg-sidebar/20" : "h-40 rounded-xl"} />)}
      </Section>
      <Section className="grid gap-4 @5xl/main:grid-cols-3">
        <Skeleton className="h-80 rounded-xl @5xl/main:col-span-2" />
        <Skeleton className="h-80 rounded-xl" />
      </Section>
      <Section className="grid gap-4 @3xl/main:grid-cols-2 @5xl/main:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
      </Section>
    </PageEnChargement>
  )
}
