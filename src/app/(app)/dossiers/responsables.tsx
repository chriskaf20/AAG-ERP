"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { Membre } from "@/lib/membres"
import { modifierResponsables } from "./actions"

type Equipe = {
  membres: Membre[]
  departement: string
  departements: { id: string; code: string }[]
  userId: string
  principal?: string | null
  autres?: string[]
  /** Choix proposé à l’ouverture d’un dossier, s’il est éligible. */
  defaut?: string
}

export function ChoixResponsables({ membres, departement, departements, userId, principal, autres = [], defaut }: Equipe) {
  const candidats = membres.filter(m => m.roles.includes("super_admin") || m.departementsOperations.length)
  const pilotes = candidats.filter(m => m.roles.includes("super_admin") || m.departementsOperations.includes(departement))
  const [choix, setChoix] = useState(pilotes.find(m => m.id === (principal ?? defaut))?.id ?? "")
  const [selection, setSelection] = useState(autres)
  const disponibles = candidats.filter(m => m.id !== choix)
  const libelle = (m: Membre) => {
    const codes = departements.filter(d => m.departementsOperations.includes(d.id)).map(d => d.code)
    if (m.roles.includes("super_admin")) codes.push("Admin")
    return m.nom + (m.id === userId ? " (moi)" : "") + (codes.length ? " · " + codes.join(", ") : "")
  }
  return (
    <div className="grid min-w-0 gap-4">
      <Field>
        <FieldLabel htmlFor="responsable_id">Responsable principal</FieldLabel>
        <NativeSelect id="responsable_id" name="responsable_id" className="w-full"
          disabled={!departement} value={choix} required={principal !== undefined}
          onChange={e => {
            const id = e.target.value
            setChoix(id)
            setSelection(ids => id ? ids.filter(u => u !== id) : [])
          }}>
          <NativeSelectOption value="">{departement ? "À désigner" : "Choisir un département d’abord"}</NativeSelectOption>
          {pilotes.map(m => <NativeSelectOption key={m.id} value={m.id}>{libelle(m)}</NativeSelectOption>)}
        </NativeSelect>
        {principal && !pilotes.some(m => m.id === principal) &&
          <FieldDescription>Le responsable actuel n’est plus éligible. Choisissez un remplaçant.</FieldDescription>}
      </Field>
      {choix && disponibles.length > 0 && (
        <FieldSet>
          <FieldLegend variant="label">Coresponsables</FieldLegend>
          <FieldDescription>Vous pouvez choisir plusieurs départements. Les mêmes droits de suivi s’appliquent à ce dossier.</FieldDescription>
          <div className="grid max-h-56 gap-2 overflow-y-auto rounded-md border p-3">
            {disponibles.map(m => (
              <Field key={m.id} orientation="horizontal">
                <Checkbox id={`co-${m.id}`} name="coresponsables" value={m.id}
                  checked={selection.includes(m.id)}
                  onCheckedChange={v => setSelection(ids => v === true ? [...ids, m.id] : ids.filter(u => u !== m.id))} />
                <FieldLabel htmlFor={`co-${m.id}`} className="font-normal">{libelle(m)}</FieldLabel>
              </Field>
            ))}
          </div>
        </FieldSet>
      )}
    </div>
  )
}

export function ModifierEquipe({ dossier, ...equipe }: Equipe & { dossier: string; autres: string[] }) {
  const [enCours, lancer] = useTransition()
  const [edition, ouvrir] = useState(false)
  if (!edition) return <Button className="mt-3" variant="outline" size="sm" onClick={() => ouvrir(true)}>Modifier les responsables</Button>
  return (
    <form className="mt-4 grid gap-3" onSubmit={e => {
      e.preventDefault()
      const fd = new FormData(e.currentTarget)
      const attendus = equipe.principal ? [equipe.principal, ...equipe.autres] : equipe.autres
      lancer(async () => {
        const r = await modifierResponsables(dossier, attendus, fd)
        if (!r?.ok) return void toast.error(r?.message ?? "Échec de l’enregistrement")
        toast.success("Responsables enregistrés")
        ouvrir(false)
      })
    }}>
      <fieldset disabled={enCours} className="min-w-0">
        <ChoixResponsables {...equipe} />
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={enCours} size="sm">{enCours ? "Enregistrement…" : "Enregistrer"}</Button>
        <Button type="button" variant="outline" disabled={enCours} size="sm" onClick={() => ouvrir(false)}>Annuler</Button>
      </div>
    </form>
  )
}
