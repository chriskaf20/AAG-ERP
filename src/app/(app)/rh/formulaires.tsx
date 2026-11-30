"use client"

import { Champ, FormulaireOperation } from "@/components/formulaire-operation"
import { ChoixFonctions } from "@/components/choix-fonctions"
import type { Fonction } from "@/lib/organigramme"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { useAction } from "@/hooks/use-action"
import { Button } from "@/components/ui/button"
import type { Tables } from "@/lib/database.types"
import { ajouterContrat, ajouterDocument, enregistrerEmploye, enregistrerPersonnel, enregistrerSortie, supprimerDocument } from "./actions"

type Option = { id: string; nom: string }
const aujourdhui = () => new Date().toISOString().slice(0, 10)

export const TYPES_DOCUMENT: Record<string, string> = {
  permis_conduire: "Permis de conduire",
  aptitude_medicale: "Aptitude médicale",
  piece_identite: "Pièce d’identité",
  diplome: "Diplôme",
  contrat_signe: "Contrat signé",
  autre: "Autre",
}
export const TYPES_CONTRAT: Record<string, string> = {
  cdi: "CDI", cdd: "CDD", stage: "Stage", journalier: "Journalier", consultant: "Consultant",
}

export function FormulaireEmploye({ employe: e, departements, comptes, fonctions = [] }: {
  fonctions?: Fonction[]
  employe?: Pick<Tables<"employes">, "id" | "nom" | "prenom" | "poste" | "department_id" | "telephone" | "email" | "date_embauche" | "user_id">
  departements: { id: string; code: string; nom: string }[]
  comptes: Option[]
}) {
  return (
    <FormulaireOperation bouton={e ? "Enregistrer la fiche" : "Créer l’employé"} enregistrer={enregistrerEmploye.bind(null, e?.id ?? null)} reinitialiser={!e}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ nom="Prénom"><Input name="prenom" required maxLength={100} defaultValue={e?.prenom} /></Champ>
        <Champ nom="Nom"><Input name="nom" required maxLength={100} defaultValue={e?.nom} /></Champ>
        <Champ nom="Poste principal"><Input name="poste" maxLength={150} defaultValue={e?.poste} placeholder="À défaut, première fonction choisie" /></Champ>
        <Champ nom="Département principal">
          <NativeSelect name="department_id" defaultValue={e?.department_id ?? ""} className="w-full">
            <NativeSelectOption value="">—</NativeSelectOption>
            {departements.map((d) => <NativeSelectOption key={d.id} value={d.id}>{d.code} — {d.nom}</NativeSelectOption>)}
          </NativeSelect>
        </Champ>
        <Champ nom="Téléphone"><Input name="telephone" type="tel" defaultValue={e?.telephone ?? ""} /></Champ>
        <Champ nom="E-mail"><Input name="email" type="email" defaultValue={e?.email ?? ""} /></Champ>
        <Champ nom="Date d’embauche"><Input name="date_embauche" type="date" required defaultValue={e?.date_embauche ?? aujourdhui()} /></Champ>
        <Champ nom="Compte utilisateur">
          <NativeSelect name="user_id" defaultValue={e?.user_id ?? ""} className="w-full">
            <NativeSelectOption value="">Aucun (pas d’accès à l’ERP)</NativeSelectOption>
            {comptes.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.nom}</NativeSelectOption>)}
          </NativeSelect>
        </Champ>
      </div>
      <input type="hidden" name="fonctions_initiales" value={[...fonctions].sort().join(",")} />
      <ChoixFonctions key={fonctions.join(",")} selection={fonctions} />
    </FormulaireOperation>
  )
}

export function FormulairePersonnel({ employeId, p }: { employeId: string; p: Tables<"employes_personnel"> | null }) {
  return (
    <FormulaireOperation bouton="Enregistrer" enregistrer={enregistrerPersonnel.bind(null, employeId)} reinitialiser={false}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ nom="Date de naissance"><Input name="date_naissance" type="date" defaultValue={p?.date_naissance ?? ""} /></Champ>
        <Champ nom="N° CNSS"><Input name="numero_cnss" defaultValue={p?.numero_cnss ?? ""} /></Champ>
        <Champ nom="Adresse"><Input name="adresse" defaultValue={p?.adresse ?? ""} /></Champ>
        <Champ nom="Contact d’urgence"><Input name="contact_urgence" defaultValue={p?.contact_urgence ?? ""} /></Champ>
        <Champ nom="Salaire de base"><Input name="salaire_base" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={p?.salaire_base ?? ""} /></Champ>
        <Champ nom="Devise">
          <NativeSelect name="devise" defaultValue={p?.devise ?? "USD"} className="w-full">
            <NativeSelectOption value="USD">USD</NativeSelectOption>
            <NativeSelectOption value="CDF">CDF</NativeSelectOption>
          </NativeSelect>
        </Champ>
      </div>
    </FormulaireOperation>
  )
}

export function FormulaireContrat({ employeId }: { employeId: string }) {
  return (
    <FormulaireOperation bouton="Ajouter le contrat" enregistrer={ajouterContrat.bind(null, employeId)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Champ nom="Type">
          <NativeSelect name="type" defaultValue="cdi" className="w-full">
            {Object.entries(TYPES_CONTRAT).map(([v, l]) => <NativeSelectOption key={v} value={v}>{l}</NativeSelectOption>)}
          </NativeSelect>
        </Champ>
        <Champ nom="Début"><Input name="date_debut" type="date" required defaultValue={aujourdhui()} /></Champ>
        <Champ nom="Fin (CDD obligatoire)"><Input name="date_fin" type="date" /></Champ>
        <Champ nom="Salaire mensuel"><Input name="salaire_mensuel" type="number" min={0} step="0.01" inputMode="decimal" /></Champ>
        <Champ nom="Devise">
          <NativeSelect name="devise" defaultValue="USD" className="w-full">
            <NativeSelectOption value="USD">USD</NativeSelectOption>
            <NativeSelectOption value="CDF">CDF</NativeSelectOption>
          </NativeSelect>
        </Champ>
      </div>
    </FormulaireOperation>
  )
}

export function FormulaireDocument({ employeId }: { employeId: string }) {
  return (
    <FormulaireOperation bouton="Ajouter le document" enregistrer={ajouterDocument.bind(null, employeId)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Champ nom="Type">
          <NativeSelect name="type" defaultValue="permis_conduire" className="w-full">
            {Object.entries(TYPES_DOCUMENT).map(([v, l]) => <NativeSelectOption key={v} value={v}>{l}</NativeSelectOption>)}
          </NativeSelect>
        </Champ>
        <Champ nom="Numéro"><Input name="numero" /></Champ>
        <Champ nom="Catégorie (permis)"><Input name="categorie" placeholder="B, C, D…" /></Champ>
        <Champ nom="Délivré le"><Input name="date_delivrance" type="date" /></Champ>
        <Champ nom="Expire le (permis, aptitude : obligatoire)"><Input name="date_expiration" type="date" /></Champ>
        <Champ nom="Justificatif (PDF, JPEG, PNG)"><Input name="fichier" type="file" accept="application/pdf,image/jpeg,image/png" /></Champ>
      </div>
    </FormulaireOperation>
  )
}

export function BoutonSupprimerDocument({ documentId, employeId }: { documentId: string; employeId: string }) {
  const { enCours, run } = useAction()
  return (
    <Button size="sm" variant="ghost" disabled={enCours}
      onClick={() => window.confirm("Supprimer ce document ?") && run(() => supprimerDocument(documentId, employeId))}>
      Supprimer
    </Button>
  )
}

export function FormulaireSortie({ employeId, aUnCompte }: { employeId: string; aUnCompte: boolean }) {
  return (
    <FormulaireOperation bouton="Enregistrer la sortie" enregistrer={enregistrerSortie.bind(null, employeId)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ nom="Date de sortie"><Input name="date_sortie" type="date" required defaultValue={aujourdhui()} /></Champ>
        <Champ nom="Motif"><Input name="motif" required minLength={3} placeholder="Démission, fin de contrat…" /></Champ>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirmation" required className="mt-1" />
        <span>
          Je confirme la sortie : la fiche est close et les contrats terminés
          {aUnCompte ? " ; les rôles de son compte sont retirés et sa connexion est bloquée" : ""}. Cette opération est définitive.
        </span>
      </label>
    </FormulaireOperation>
  )
}
