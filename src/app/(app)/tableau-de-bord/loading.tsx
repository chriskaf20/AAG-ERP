import { Section } from "@/components/page-body"
import { PageEnChargement } from "@/components/squelettes"
import { Skeleton } from "@/components/ui/skeleton"

export default function Chargement() {
  return (
    <PageEnChargement>
      <Section>
        <Skeleton className="h-60 rounded-2xl bg-sidebar/15" />
      </Section>
      <Section className="grid items-start gap-4 md:gap-6 @4xl/main:grid-cols-[minmax(0,1fr)_20rem] @6xl/main:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="grid gap-4 md:gap-6">
          <div className="grid grid-cols-2 gap-3 @7xl/main:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
        <div className="grid gap-4 md:gap-6">
          <Skeleton className="h-52 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </Section>
    </PageEnChargement>
  )
}
