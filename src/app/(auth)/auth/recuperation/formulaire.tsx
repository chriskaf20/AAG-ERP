"use client"

import { useActionState } from "react"

import { Button } from "@/components/ui/button"
import { ouvrirRecuperation } from "./actions"

export function FormulaireRecuperation({ jeton }: { jeton: string }) {
  const [etat, action, enCours] = useActionState(ouvrirRecuperation, null)
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="token_hash" value={jeton} />
      {etat?.message && <p role="alert" className="text-sm text-destructive">{etat.message}</p>}
      <Button type="submit" disabled={enCours}>Continuer</Button>
    </form>
  )
}
