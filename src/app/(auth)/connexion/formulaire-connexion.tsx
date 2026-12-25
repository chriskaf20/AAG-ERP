"use client"

import { useActionState, useState } from "react"
import { EyeIcon, EyeOffIcon, ArrowRightIcon, LoaderCircleIcon, MailIcon, LockKeyholeIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { seConnecter } from "./actions"

export function FormulaireConnexion({ suivant }: { suivant?: string }) {
  const [etat, action, enCours] = useActionState(seConnecter, null)
  const [visible, setVisible] = useState(false)
  return (
    <form action={action} noValidate>
      <input type="hidden" name="suivant" value={suivant ?? ""} />
      <FieldGroup className="gap-6">
        {etat?.message && (
          <Alert variant="destructive">
            <AlertDescription>{etat.message}</AlertDescription>
          </Alert>
        )}
        <Field data-invalid={!!etat?.erreurs?.email}>
          <FieldLabel htmlFor="email" className="text-xs font-bold tracking-wide">Email</FieldLabel>
          <div className="relative">
          <MailIcon aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="prenom@atlasafricagroup.com"
            className="atlas-login-field h-14 rounded-xl bg-background dark:bg-background pl-12 pr-4 text-sm font-medium md:h-14"
            required
            aria-invalid={!!etat?.erreurs?.email}
          />
          </div>
          <FieldError>{etat?.erreurs?.email?.[0]}</FieldError>
        </Field>
        <Field data-invalid={!!etat?.erreurs?.password}>
          <FieldLabel htmlFor="password" className="text-xs font-bold tracking-wide">Mot de passe</FieldLabel>
          <div className="relative">
          <LockKeyholeIcon aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            placeholder="Votre mot de passe"
            className="atlas-login-field h-14 rounded-xl bg-background dark:bg-background pl-12 pr-12 text-sm font-medium md:h-14"
            autoComplete="current-password"
            required
            aria-invalid={!!etat?.erreurs?.password}
          />
          <button type="button" className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50" onClick={() => setVisible(v => !v)} aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={visible}>
            {visible ? <EyeOffIcon className="size-5" aria-hidden /> : <EyeIcon className="size-5" aria-hidden />}
          </button>
          </div>
          <FieldError>{etat?.erreurs?.password?.[0]}</FieldError>
        </Field>
        <Button type="submit" size="lg" disabled={enCours} className="atlas-login-submit mt-1 h-14 w-full justify-between gap-3 rounded-xl border-accent bg-accent px-5 text-[15px] font-extrabold text-accent-foreground hover:bg-accent/90">
          {enCours ? <><LoaderCircleIcon aria-hidden className="animate-spin" /> Connexion…</> : <>Se connecter <ArrowRightIcon aria-hidden className="size-5" /></>}
        </Button>
      </FieldGroup>
    </form>
  )
}
