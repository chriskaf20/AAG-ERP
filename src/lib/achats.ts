import type { Tables } from "./database.types"

export type ArticleStock = Pick<Tables<"stock_articles">, "id" | "code" | "nom" | "unite">
export type EmplacementStock = Pick<Tables<"stock_emplacements">, "id" | "nom" | "par_defaut">
/** Noms de colonnes d'une liste `select` ("a, b, c" → "a" | "b" | "c"). */
type Champs<S extends string> = S extends `${infer A}, ${infer B}` ? A | Champs<B> : S

// Colonnes lues par l'écran Achats : la traçabilité (created_*, updated_at) reste en base.
export const COLONNES_BON = "id, numero, objet, statut, devise, total_ht, total_ttc, fournisseur_id, dossier_id, department_id, bon_origine_id, emis_le, valide_le, motif_annulation, reliquat_annule_le"
export const COLONNES_LIGNE_BON = "id, bon_id, article_id, description, quantite, prix_unitaire"
export const COLONNES_RECEPTION = "id, bon_id, date_reception, reference, observations, emplacement_id"
export const COLONNES_LIGNE_RECEPTION = "id, bon_id, reception_id, ligne_id, quantite"

export type ReceptionAchat = Pick<Tables<"receptions_achat">, Champs<typeof COLONNES_RECEPTION>> & {
  lignes: Pick<Tables<"reception_achat_lignes">, Champs<typeof COLONNES_LIGNE_RECEPTION>>[]
}
export type BonCommande = Pick<Tables<"bons_commande">, Champs<typeof COLONNES_BON>> & {
  lignes: Pick<Tables<"bon_commande_lignes">, Champs<typeof COLONNES_LIGNE_BON>>[]
  receptions: ReceptionAchat[]
}
export const STATUTS_BON: Record<string, string> = {
  brouillon: "Brouillon", a_valider: "À valider", valide: "Prêt à émettre", emis: "Émis", annule: "Annulé",
  recu_partiel: "Reçu partiellement", recu: "Reçu en totalité", reliquat_annule: "Reliquat annulé",
}
