import { getTranslations } from "next-intl/server"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"
import { Skeleton } from "@/components/ui/skeleton"

/** Affiché immédiatement pendant le chargement d'une page de l'application (Suspense de Next.js). */
export default async function Chargement() {
  const t = await getTranslations("common")
  return (
    <>
      <SiteHeader titre={t("chargement")} />
      <PageBody>
        <div role="status" aria-label={t("chargement")} className="flex flex-col gap-4 md:gap-6">
          <Section className="grid gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </Section>
          <Section className="grid gap-2">
            <Skeleton className="h-9 w-full max-w-sm" />
            {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-11" />)}
          </Section>
        </div>
      </PageBody>
    </>
  )
}
