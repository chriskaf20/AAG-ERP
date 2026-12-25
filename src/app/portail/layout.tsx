import Link from "next/link"
import { Building2Icon, LogOutIcon, Repeat2Icon } from "lucide-react"
import { Logo } from "@/components/logo"
import { ButtonLink } from "@/components/button-link"
import { Button } from "@/components/ui/button"
import { exigerPortail } from "@/lib/portail"

export default async function LayoutPortail({ children }: { children: React.ReactNode }) {
  const ctx = await exigerPortail()
  return <div className="min-h-svh bg-background">
    <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
      <nav aria-label="Portail client" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/portail" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/50">
          <Logo taille={40} />
          <div className="min-w-0"><p className="truncate text-sm font-semibold sm:text-base">{ctx.organisation.nom}</p><p className="atlas-eyebrow">Portail client</p></div>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {ctx.organisations.length > 1 && <ButtonLink href="/choisir-organisation?suivant=/portail" variant="outline"><Repeat2Icon aria-hidden /> Changer d’organisation</ButtonLink>}
          {ctx.permissions.length > 0 && <ButtonLink href="/profil" variant="outline"><Building2Icon aria-hidden /> Espace interne</ButtonLink>}
          <form action="/auth/deconnexion" method="post"><Button variant="outline" type="submit"><LogOutIcon aria-hidden /><span className="hidden min-[420px]:inline">Se déconnecter</span><span className="sr-only min-[420px]:hidden">Se déconnecter</span></Button></form>
        </div>
      </nav>
    </header>
    <main className="mx-auto grid w-full min-w-0 max-w-6xl gap-6 px-4 py-6 sm:px-6 md:py-10 lg:px-8">{children}</main>
  </div>
}
