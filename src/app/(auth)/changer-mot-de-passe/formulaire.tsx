"use client"

import { useActionState } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { changerMotDePasse } from "./actions"

export function FormulaireChangement() {
  const [etat, action, enCours] = useActionState(changerMotDePasse, null)
  return (
    <form action={action} className="grid gap-3">
      <Field>
        <FieldLabel htmlFor="password">Nouveau mot de passe</FieldLabel>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required />
        <FieldDescription>12 caractères minimum, différent de l’ancien.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="confirmation">Confirmer</FieldLabel>
        <Input id="confirmation" name="confirmation" type="password" autoComplete="new-password" required />
      </Field>
      {etat?.message && <p role="alert" className="text-sm text-destructive">{etat.message}</p>}
      <Button type="submit" disabled={enCours}>{enCours ? "Enregistrement…" : "Changer mon mot de passe"}</Button>
    </form>
  )
}
