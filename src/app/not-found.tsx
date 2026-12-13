import Link from "next/link"
import { FileQuestionMarkIcon } from "lucide-react"
import { getTranslations } from "next-intl/server"

/** Adresse inconnue (aucune route ne correspond). */
export default async function Introuvable() {
  const t = await getTranslations("introuvable")
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center">
      <FileQuestionMarkIcon className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-semibold">{t("titre")}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{t("message")}</p>
      <Link href="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        {t("retour")}
      </Link>
    </main>
  )
}
