"use client"

import { useActionState, useState } from "react"
import { EyeIcon, EyeOffIcon, ArrowRightIcon, LoaderCircleIcon } from "lucide-react"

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
      <FieldGroup>
        {etat?.message && (
          <Alert variant="destructive">
            <AlertDescription>{etat.message}</AlertDescription>
          </Alert>
        )}
        <Field data-invalid={!!etat?.erreurs?.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="prenom@atlasafricagroup.com"
            className="h-12 bg-background md:h-12"
            required
            aria-invalid={!!etat?.erreurs?.email}
          />
          <FieldError>{etat?.erreurs?.email?.[0]}</FieldError>
        </Field>
        <Field data-invalid={!!etat?.erreurs?.password}>
          <FieldLabel htmlFor="password">Mot de passe</FieldLabel>
          <div className="relative">
          <Input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            placeholder="Votre mot de passe"
            className="h-12 bg-background pr-12 md:h-12"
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
        <Button type="submit" size="lg" disabled={enCours} className="h-12 w-full justify-center gap-2 text-sm font-semibold">
          {enCours ? <><LoaderCircleIcon aria-hidden className="animate-spin" /> Connexion…</> : <>Se connecter <ArrowRightIcon aria-hidden /></>}
        </Button>
      </FieldGroup>
    </form>
  )
}
