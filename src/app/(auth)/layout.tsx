import { FolderKanbanIcon, LandmarkIcon, ShieldCheckIcon, UsersRoundIcon } from "lucide-react"
import { Logo } from "@/components/logo"

const modules = [
  { icone: FolderKanbanIcon, libelle: "Opérations", detail: "Dossiers, missions et suivi des prestations" },
  { icone: LandmarkIcon, libelle: "Finance", detail: "Devis, factures et gestion financière" },
  { icone: UsersRoundIcon, libelle: "Organisation", detail: "Équipe, achats et ressources" },
]

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh bg-background lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden min-h-svh flex-col overflow-hidden border-r border-sidebar-border bg-sidebar px-10 py-10 text-sidebar-foreground lg:flex xl:px-16 xl:py-14" aria-label="Atlas Africa Group">
        <div aria-hidden className="atlas-auth-pattern pointer-events-none absolute inset-0 opacity-70" />
        <div aria-hidden className="pointer-events-none absolute -right-28 -top-28 size-[28rem] rotate-12 rounded-[5rem] border border-sidebar-primary/15" />
        <div aria-hidden className="pointer-events-none absolute -right-48 -top-48 size-[39rem] rotate-12 rounded-[6rem] border border-sidebar-foreground/10" />
        <div className="relative flex items-center gap-4">
          <Logo taille={52} className="rounded-xl p-1" />
          <div className="grid gap-0.5">
            <span className="text-base font-semibold tracking-tight">Atlas Africa Group</span>
            <span className="text-[11px] font-medium uppercase tracking-[0.22em] text-sidebar-primary">Enterprise resource planning</span>
          </div>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col justify-center py-12">
          <div className="mb-7 inline-flex w-fit items-center gap-2 rounded-full border border-sidebar-primary/35 bg-sidebar-accent/45 px-3 py-1.5 text-xs font-medium text-sidebar-primary">
            <span className="size-1.5 rounded-full bg-sidebar-primary" aria-hidden /> Espace de travail intégré
          </div>
          <h2 className="max-w-lg text-[clamp(2.4rem,4vw,4rem)] font-semibold leading-[1.09] tracking-[-0.055em]">Une vision claire de votre entreprise.</h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-sidebar-foreground/75 xl:text-lg">Centralisez vos opérations, votre finance et vos ressources dans un espace de gestion unique.</p>
          <div className="mt-10 grid gap-3">
            {modules.map(m => <div key={m.libelle} className="flex items-center gap-4 rounded-xl border border-sidebar-border bg-sidebar-accent/35 p-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-sidebar-primary/25 text-sidebar-primary"><m.icone className="size-5" aria-hidden /></span>
              <span className="grid min-w-0 flex-1 gap-0.5"><span className="font-semibold text-sidebar-foreground">{m.libelle}</span><span className="text-sm text-sidebar-foreground/70">{m.detail}</span></span>

            </div>)}
          </div>
        </div>
        <div className="relative flex items-center gap-2 border-t border-sidebar-border pt-5 text-xs text-sidebar-foreground/65"><ShieldCheckIcon aria-hidden className="size-4 text-sidebar-primary" /> Accès professionnel sécurisé · Lubumbashi, RDC</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-7 px-5 py-8 sm:px-10 lg:px-12">
        <div className="flex items-center gap-3 lg:hidden">
          <Logo taille={52} className="rounded-xl bg-card p-1 ring-1 ring-border" />
          <div><div className="font-semibold text-foreground">Atlas Africa Group</div><div className="atlas-eyebrow">ERP · Gestion d’entreprise</div></div>
        </div>
        <div className="w-full max-w-[450px]">{children}</div>
        <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground"><ShieldCheckIcon className="size-4 shrink-0" aria-hidden /> Réservé aux utilisateurs autorisés</p>
      </div>
    </main>
  )
}
