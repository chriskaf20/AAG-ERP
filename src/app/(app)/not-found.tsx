import Link from "next/link"
import { FileQuestionMarkIcon } from "lucide-react"
import { getTranslations } from "next-intl/server"

import { PageBody, Section } from "@/components/page-body"
import { SiteHeader } from "@/components/site-header"

/** Ressource introuvable (notFound) : la navigation de l'application reste disponible. */
export default async function Introuvable() {
  const t = await getTranslations("introuvable")
  return (
    <>
      <SiteHeader titre={t("titre")} />
      <PageBody>
        <Section className="flex flex-col items-center gap-3 py-10 text-center">
          <FileQuestionMarkIcon className="size-10 text-muted-foreground" aria-hidden />
          <p className="max-w-sm text-sm text-muted-foreground">{t("message")}</p>
          <Link href="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            {t("retour")}
          </Link>
        </Section>
      </PageBody>
    </>
  )
}
