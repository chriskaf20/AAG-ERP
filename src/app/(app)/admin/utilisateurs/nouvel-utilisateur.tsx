"use client"

import { AccesTemporaire } from "./acces-temporaire"
import * as React from "react"
import { useFormAction } from "@/hooks/use-form-action"
import { useTranslations } from "next-intl"
import { UserPlusIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ROLES, ROLES_DEPARTEMENT, type AppRole } from "@/lib/permissions"
import { creerUtilisateur } from "../actions"

export function NouvelUtilisateur({
  departements,
  peutSuper,
  serviceRoleOk,
}: {
  departements: { id: string; code: string; nom: string }[]
  peutSuper: boolean
  serviceRoleOk: boolean
}) {
  const t = useTranslations("roles")
  const [ouvert, setOuvert] = React.useState(false)
  const [roles, setRoles] = React.useState<AppRole[]>([])
  const besoinDepartement = roles.some((role) => ROLES_DEPARTEMENT.includes(role))
  const [etat, action, enCours] = useFormAction(creerUtilisateur)
  const err = etat?.erreurs ?? {}

  function changerOuverture(ouvrir: boolean) {
    if (enCours) return
    if (!ouvrir && etat?.ok) {
      window.location.reload()
      return
    }
    if (!ouvrir) setRoles([])
    setOuvert(ouvrir)
  }

  return (
    <>
      <Button size="sm" onClick={() => setOuvert(true)}>
        <UserPlusIcon /> Ajouter un utilisateur
      </Button>
      <Dialog open={ouvert} onOpenChange={changerOuverture}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          {etat?.ok ? (
            <>
              <DialogHeader>
                <DialogTitle>Utilisateur ajouté</DialogTitle>
                <DialogDescription>{etat.message}</DialogDescription>
              </DialogHeader>
              {etat.secretTemporaire && <AccesTemporaire secret={etat.secretTemporaire} />}
              <DialogFooter><Button onClick={() => window.location.reload()}>Terminer</Button></DialogFooter>
            </>
          ) : (
            <form onSubmit={action} noValidate>
              <DialogHeader>
                <DialogTitle>Ajouter un utilisateur</DialogTitle>
                <DialogDescription>
                  Un mot de passe unique sera affiché après la création. Le titulaire devra le remplacer dès sa première connexion.
                </DialogDescription>
              </DialogHeader>
              <FieldGroup className="py-4">
                {!serviceRoleOk && (
                  <Alert variant="destructive">
                    <AlertDescription>
                      La création de comptes est indisponible. Vérifiez la configuration serveur.
                    </AlertDescription>
                  </Alert>
                )}
                {etat?.message && !etat.ok && (
                  <Alert variant="destructive">
                    <AlertDescription>{etat.message}</AlertDescription>
                  </Alert>
                )}
                <Field data-invalid={!!err.nom_complet}>
                  <FieldLabel htmlFor="u-nom">Nom complet</FieldLabel>
                  <Input id="u-nom" name="nom_complet" />
                  <FieldError>{err.nom_complet?.[0]}</FieldError>
                </Field>
                <Field data-invalid={!!err.email}>
                  <FieldLabel htmlFor="u-email">Adresse de connexion Atlas</FieldLabel>
                  <Input id="u-email" name="email" type="email" inputMode="email" placeholder="prenom.nom@atlasafricagroup.com" required />
                  <FieldError>{err.email?.[0]}</FieldError>
                </Field>
                <FieldSet className="gap-2">
                  <FieldLegend variant="label">Rôles d’accès</FieldLegend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ROLES.filter((r) => peutSuper || r !== "super_admin").map((r) => (
                      <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
                        <input
                          className="size-4 accent-primary"
                          type="checkbox"
                          name="role"
                          value={r}
                          checked={roles.includes(r)}
                          onChange={(e) => {
                            const coche = e.target.checked
                            setRoles((liste) => coche ? [...liste, r] : liste.filter((x) => x !== r))
                          }}
                        />
                        {t(r)}
                      </label>
                    ))}
                  </div>
                  <FieldError>{err.roles?.[0]}</FieldError>
                </FieldSet>
                {besoinDepartement && (
                  <FieldSet className="gap-2" data-invalid={!!err.department_id}>
                    <FieldLegend variant="label">Départements pour Opérations</FieldLegend>
                    {departements.map((d) => (
                      <label key={d.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5">
                        <input className="size-4 shrink-0 accent-primary" type="checkbox" name="department_id" value={d.id} />
                        <span className="w-9 shrink-0 font-semibold">{d.code}</span>
                        {d.nom}
                      </label>
                    ))}
                    {!departements.length && <FieldError>Aucun département disponible.</FieldError>}
                    <FieldError>{err.department_id?.[0]}</FieldError>
                  </FieldSet>
                )}
              </FieldGroup>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => changerOuverture(false)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={enCours || !serviceRoleOk || !roles.length || (besoinDepartement && !departements.length)}>
                  {enCours ? "Création…" : "Créer le compte"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
