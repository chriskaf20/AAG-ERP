"use client"

import * as React from "react"
import { useActionState, startTransition } from "react"
import { useTranslations } from "next-intl"
import { UserPlusIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { ChoixFonctions } from "@/components/choix-fonctions"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ROLES, ROLES_DEPARTEMENT, type AppRole } from "@/lib/permissions"
import { creerUtilisateur } from "../actions"

export function NouvelUtilisateur({
  departements,
  peutAdmin,
  peutSuper,
  serviceRoleOk,
}: {
  departements: { id: string; code: string; nom: string }[]
  peutAdmin: boolean
  peutSuper: boolean
  serviceRoleOk: boolean
}) {
  const t = useTranslations("roles")
  const [ouvert, setOuvert] = React.useState(false)
  const [role, setRole] = React.useState<AppRole | "">("")
  const [supplementaires, setSupplementaires] = React.useState<AppRole[]>([])
  const permis = (r: AppRole) => (peutAdmin || r !== "admin_systeme") && (peutSuper || r !== "super_admin")
  const besoinDepartement = [role, ...supplementaires].some((r) => r !== "" && ROLES_DEPARTEMENT.includes(r))
  const [etat, dispatch, enCours] = useActionState(creerUtilisateur, null)
  const err = etat?.erreurs ?? {}

  return (
    <>
      <Button size="sm" onClick={() => setOuvert(true)}>
        <UserPlusIcon /> Ajouter un utilisateur
      </Button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {etat?.ok ? (
            <>
              <DialogHeader>
                <DialogTitle>Utilisateur ajouté</DialogTitle>
                <DialogDescription>{etat.message}</DialogDescription>
              </DialogHeader>
              <DialogFooter><Button onClick={() => window.location.reload()}>Terminer</Button></DialogFooter>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const fd = new FormData(e.currentTarget)
                startTransition(() => dispatch(fd))
              }}
              noValidate
            >
              <DialogHeader>
                <DialogTitle>Ajouter un utilisateur</DialogTitle>
                <DialogDescription>
                  La personne se connectera avec son adresse et le mot de passe temporaire que vous lui communiquerez.
                  Elle devra le remplacer dès sa première connexion.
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
                  <FieldLabel htmlFor="u-email">Email</FieldLabel>
                  <Input id="u-email" name="email" type="email" inputMode="email" />
                  <FieldError>{err.email?.[0]}</FieldError>
                </Field>
                <Field data-invalid={!!err.password}>
                  <FieldLabel htmlFor="u-password">Mot de passe temporaire (12 caractères minimum)</FieldLabel>
                  <Input id="u-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required />
                  <FieldError>{err.password?.[0]}</FieldError>
                </Field>
                {role !== "client" && <ChoixFonctions />}
                <Field>
                  <FieldLabel htmlFor="u-role">Rôle d’accès principal</FieldLabel>
                  <NativeSelect
                    id="u-role"
                    name="role"
                    value={role}
                    onChange={(e) => {
                      setRole(e.target.value as AppRole)
                      setSupplementaires([])
                    }}
                    className="w-full"
                  >
                    <NativeSelectOption value="">Choisir un rôle d’accès…</NativeSelectOption>
                    {ROLES.filter(permis).map((r) => (
                      <NativeSelectOption key={r} value={r}>
                        {t(r)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {role && role !== "client" && (
                  <Field>
                    <FieldLabel>Rôles supplémentaires</FieldLabel>
                    <div className="grid grid-cols-2 gap-1 text-sm">
                      {ROLES.filter((r) => permis(r) && r !== role && r !== "client").map((r) => (
                        <label key={r} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            name="roles_sup"
                            value={r}
                            checked={supplementaires.includes(r)}
                            onChange={(e) =>
                              setSupplementaires((l) => (e.target.checked ? [...l, r] : l.filter((x) => x !== r)))
                            }
                          />
                          {t(r)}
                        </label>
                      ))}
                    </div>
                  </Field>
                )}
                {besoinDepartement && (
                  <Field data-invalid={!!err.department_id}>
                    <FieldLabel htmlFor="u-dept">Département</FieldLabel>
                    <NativeSelect id="u-dept" name="department_id" className="w-full" defaultValue="">
                      <NativeSelectOption value="">— Choisir —</NativeSelectOption>
                      {departements.map((d) => (
                        <NativeSelectOption key={d.id} value={d.id}>
                          {d.code} — {d.nom}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <FieldError>{err.department_id?.[0]}</FieldError>
                  </Field>
                )}
              </FieldGroup>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOuvert(false)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={enCours || !serviceRoleOk || !role}>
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
