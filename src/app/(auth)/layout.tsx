import localFont from "next/font/local"
import { ShieldCheckIcon } from "lucide-react"
import { Logo } from "@/components/logo"

const manrope = localFont({ src: "./fonts/manrope-latin.woff2", weight: "200 800", display: "swap", variable: "--atlas-auth-sans" })
const playfair = localFont({ src: "./fonts/playfair-display-latin.woff2", weight: "400 900", display: "swap", variable: "--atlas-auth-display" })

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={`${manrope.variable} ${playfair.variable} atlas-auth-shell relative isolate flex min-h-svh flex-col overflow-hidden`}>
      {/* Le logo original reste intact. Le filigrane est produit uniquement par CSS. */}
      <div aria-hidden className="atlas-auth-watermark pointer-events-none absolute" />
      <div aria-hidden className="atlas-auth-grid pointer-events-none absolute inset-0" />
      <div aria-hidden className="atlas-auth-frame pointer-events-none absolute" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 pt-6 sm:px-10 sm:pt-8 lg:px-12 lg:pt-8 xl:px-20">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Logo taille={54} className="rounded-[14px] p-1.5 shadow-lg ring-1 ring-white/20" />
          <div className="min-w-0">
            <p className="text-[15px] font-extrabold tracking-[-0.02em] text-white sm:text-lg">Atlas Africa Group</p>
            <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.24em] text-sidebar-primary sm:text-[10px]">Entreprise · Ressources · Gestion</p>
          </div>
        </div>
        <div className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold tracking-wide text-white/85 sm:flex">
          <span className="size-1.5 rounded-full bg-sidebar-primary" aria-hidden /> Espace professionnel
        </div>
      </header>

      <div className="relative z-10 mx-auto grid w-full max-w-[1600px] flex-1 items-center gap-10 px-5 py-7 sm:px-10 sm:py-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,.85fr)] lg:gap-8 lg:px-12 lg:py-8 xl:px-20">
        <section aria-label="Atlas ERP" className="hidden min-w-0 flex-col justify-center pt-6 lg:flex">
          <div className="mb-7 flex items-center gap-3 text-[10px] font-extrabold uppercase tracking-[0.26em] text-sidebar-primary">
            <span aria-hidden className="h-px w-12 bg-sidebar-primary" /> Votre système de gestion intégré
          </div>
          <h2 className="atlas-auth-display max-w-[710px] text-[clamp(3.15rem,5.25vw,5.5rem)] font-medium leading-[1.015] tracking-[-0.04em] text-white">
            Une gestion à la hauteur <span className="block text-sidebar-primary">de vos ambitions.</span>
          </h2>
          <p className="mt-7 max-w-xl text-[15px] font-medium leading-7 text-white/80 xl:text-base">Un seul espace pour piloter vos opérations, vos finances et vos équipes, avec la clarté qu’exige chaque décision.</p>
          <div className="mt-12 flex max-w-xl flex-wrap gap-x-4 gap-y-4 border-t border-white/15 pt-5 xl:gap-x-8">
            {["Opérations", "Finances", "Organisation"].map((item, index) => (
              <span key={item} className="flex items-center gap-2 text-xs font-bold text-white/80"><span aria-hidden className="atlas-auth-display text-lg font-normal text-sidebar-primary">0{index + 1}</span>{item}</span>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full min-w-0 max-w-[480px] lg:ml-auto lg:mr-0" aria-label="Authentification Atlas ERP">
          <p className="atlas-auth-display mb-5 text-center text-[26px] font-medium leading-tight tracking-tight text-white sm:mb-7 sm:text-3xl lg:hidden">Votre espace Atlas<span className="text-sidebar-primary">.</span></p>
          {children}
          <p className="mt-6 flex items-center justify-center gap-2 text-center text-[11px] font-semibold leading-relaxed text-white/70"><ShieldCheckIcon className="size-4 shrink-0 text-sidebar-primary" aria-hidden /> Accès réservé aux utilisateurs autorisés</p>
        </section>
      </div>

      <footer className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 px-5 pb-5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/60 sm:px-10 lg:px-12 lg:pb-7 xl:px-20">
        <span>Atlas Africa Group · Lubumbashi, RDC</span><span className="hidden sm:inline">Atlas ERP &nbsp; / &nbsp; Accès privé</span>
      </footer>
    </main>
  )
}
