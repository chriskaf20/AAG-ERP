"use client"

import * as React from "react"
import { toast } from "sonner"

import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { useFormAction } from "@/hooks/use-form-action"
import type { Tables } from "@/lib/database.types"
import { deposerLogo, enregistrerParametres } from "../actions"

export function FormulaireParametres({
  org,
  logoUrl,
  parametres,
}: {
  org: Tables<"organizations">
  logoUrl: string | null
  parametres: {
    seuil_validation_usd: number
    acompte_pct: number
    garantie_jours: number
    tva_pct: number
    taux_cdf: number
    delai_paiement_jours: number
    devis_validite_jours: number
    reception_tacite_jours: number
    conditions_paiement: string
  }
}) {
  const [etat, onSubmit, enCours] = useFormAction(enregistrerParametres)
  const err = etat?.erreurs ?? {}

  React.useEffect(() => {
    if (etat?.ok) toast.success(etat.message)
    else if (etat?.message) toast.error(etat.message)
  }, [etat])

  const champ = (nom: string, libelle: string, defaut: string | number | null, props: React.ComponentProps<typeof Input> = {}) => (
    <Field data-invalid={!!err[nom]}>
      <FieldLabel htmlFor={`o-${nom}`}>{libelle}</FieldLabel>
      <Input id={`o-${nom}`} name={nom} defaultValue={defaut ?? ""} aria-invalid={!!err[nom]} {...props} />
      <FieldError>{err[nom]?.[0]}</FieldError>
    </Field>
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Entreprise</CardTitle>
          <CardDescription>Identité légale imprimée sur les devis, factures, reçus et PV.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {champ("nom", "Raison sociale", org.nom)}
            {champ("sigle", "Sigle", org.sigle)}
            {champ("rccm", "RCCM", org.rccm)}
            {champ("nif", "NIF", org.nif)}
            {champ("id_nat", "Id. Nat.", org.id_nat)}
            {champ("telephone", "Téléphone", org.telephone, { type: "tel" })}
            {champ("email", "Email", org.email, { type: "email" })}
            {champ("adresse", "Adresse", org.adresse)}
          </FieldGroup>
          <LogoOrganisation logoUrl={logoUrl} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Règles de gestion</CardTitle>
          <CardDescription>Utilisées par les contrôles en base (devis, acompte, garantie).</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="o-devise">Devise par défaut</FieldLabel>
              <NativeSelect id="o-devise" name="devise" defaultValue={org.devise} className="w-full">
                <NativeSelectOption value="USD">USD</NativeSelectOption>
                <NativeSelectOption value="CDF">CDF</NativeSelectOption>
              </NativeSelect>
            </Field>
            <Field data-invalid={!!err.prefixe_dossier}>
              <FieldLabel htmlFor="o-prefixe_dossier">Préfixe des dossiers</FieldLabel>
              <Input id="o-prefixe_dossier" name="prefixe_dossier" defaultValue={org.prefixe_dossier} maxLength={6} />
              <FieldDescription>Ex. AAG → AAG-2026-001</FieldDescription>
              <FieldError>{err.prefixe_dossier?.[0]}</FieldError>
            </Field>
            {champ("seuil_validation_usd", "Seuil de validation du gérant (USD)", parametres.seuil_validation_usd, {
              type: "number",
              min: 0,
              step: "0.01",
              inputMode: "decimal",
            })}
            {champ("acompte_pct", "Acompte (%)", parametres.acompte_pct, { type: "number", min: 0, max: 100 })}
            {champ("garantie_jours", "Garantie (jours)", parametres.garantie_jours, { type: "number", min: 0 })}
            {champ("tva_pct", "TVA (%)", parametres.tva_pct, { type: "number", min: 0, max: 100, step: "0.01" })}
            {champ("taux_cdf", "Taux du jour (CDF pour 1 USD)", parametres.taux_cdf, { type: "number", min: 1, step: "0.01" })}
            {champ("delai_paiement_jours", "Délai de paiement des factures (jours)", parametres.delai_paiement_jours, { type: "number", min: 0 })}
            {champ("devis_validite_jours", "Validité des devis (jours)", parametres.devis_validite_jours, { type: "number", min: 1 })}
            {champ("reception_tacite_jours", "Délai de réception tacite (jours)", parametres.reception_tacite_jours, { type: "number", min: 1, max: 60 })}
            <div className="sm:col-span-2">
              {champ("conditions_paiement", "Conditions de paiement par défaut", parametres.conditions_paiement)}
            </div>
          </FieldGroup>
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" disabled={enCours}>
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  )
}

function LogoOrganisation({ logoUrl }: { logoUrl: string | null }) {
  const [enCours, setEnCours] = React.useState(false)
  const choisir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichier = e.target.files?.[0]
    e.target.value = ""
    if (!fichier) return
    setEnCours(true)
    const fd = new FormData()
    fd.set("logo", fichier)
    const r = await deposerLogo(fd)
    setEnCours(false)
    if (r?.ok) toast.success(r.message)
    else if (r?.message) toast.error(r.message)
  }
  return (
    <Field className="mt-4">
      <FieldLabel htmlFor="o-logo">Logo (PDF)</FieldLabel>
      <div className="flex items-center gap-3">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire
          <img src={logoUrl} alt="Logo de l’organisation" className="size-14 rounded-md border bg-white object-contain p-1" />
        ) : (
          <Logo taille={56} />
        )}
        <Input id="o-logo" type="file" accept="image/png,image/jpeg" onChange={choisir} disabled={enCours} className="max-w-xs" />
      </div>
      <FieldDescription>PNG ou JPEG, 1 Mo au plus, fond blanc ou transparent.</FieldDescription>
    </Field>
  )
}
