"use client"

import * as React from "react"
import { Trash2Icon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useFormAction } from "@/hooks/use-form-action"
import { supprimerDossier } from "../actions"

/** Suppression définitive (administrateur) : numéro retapé et motif obligatoire. */
export function SupprimerDossier({ dossierId, numero }: { dossierId: string; numero: string }) {
  const [ouvert, setOuvert] = React.useState(false)
  const [saisie, setSaisie] = React.useState("")
  const [motif, setMotif] = React.useState("")
  const [etat, action, enCours] = useFormAction(supprimerDossier.bind(null, dossierId))
  const pret = saisie.trim() === numero && motif.trim().length >= 5

  return (
    <>
      <Button variant="ghost" size="icon-sm" onClick={() => setOuvert(true)} aria-label={`Supprimer le dossier ${numero}`}
        title="Supprimer le dossier">
        <Trash2Icon className="text-destructive" />
      </Button>
      <Dialog open={ouvert} onOpenChange={(o) => !enCours && setOuvert(o)}>
        <DialogContent>
          <form onSubmit={action} noValidate>
            <DialogHeader>
              <DialogTitle>Supprimer le dossier {numero}</DialogTitle>
              <DialogDescription>
                Suppression définitive : fiche, historique, vérification, devis non signés et fichiers. Impossible si le
                dossier a une facture, un paiement, un avoir, un bon de commande ou un document signé : classez-le alors
                sans suite. Le motif reste dans le journal d’audit.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup className="py-4">
              {etat?.message && !etat.ok && (
                <Alert variant="destructive">
                  <AlertDescription>{etat.message}</AlertDescription>
                </Alert>
              )}
              <Field data-invalid={!!etat?.erreurs?.numero}>
                <FieldLabel htmlFor="suppr-numero">Retapez le numéro {numero}</FieldLabel>
                <Input id="suppr-numero" name="numero" autoComplete="off" spellCheck={false} value={saisie}
                  onChange={(e) => setSaisie(e.target.value)} aria-invalid={!!etat?.erreurs?.numero} />
                <FieldError>{etat?.erreurs?.numero?.[0]}</FieldError>
              </Field>
              <Field data-invalid={!!etat?.erreurs?.motif}>
                <FieldLabel htmlFor="suppr-motif">Motif</FieldLabel>
                <Textarea id="suppr-motif" name="motif" rows={2} value={motif} placeholder="Ex. : doublon de AAG-2026-017"
                  onChange={(e) => setMotif(e.target.value)} aria-invalid={!!etat?.erreurs?.motif} />
                <FieldError>{etat?.erreurs?.motif?.[0]}</FieldError>
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={enCours} onClick={() => setOuvert(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="destructive" disabled={!pret || enCours}>
                {enCours ? "Suppression…" : "Supprimer définitivement"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
