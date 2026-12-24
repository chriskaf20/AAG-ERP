import type { MergeDeep } from "type-fest"

import type { Database as DatabaseGeneree, Tables as TablesGenerees } from "./database.types"
import type { ContenuF03 } from "./f03"
import type { Indicateurs, Tendances } from "./indicateurs"
import type { FicheMission, MissionResume } from "./missions"
import type { AppRole, DossierStatut, DroitsDossier } from "./permissions"

/*
 * Contrat TypeScript de la base.
 *
 * `database.types.ts` est généré depuis Supabase et ne se modifie pas à la main.
 * Le générateur type en `Json` les fonctions SQL qui renvoient du jsonb : leur forme
 * est déclarée ici, une seule fois, au lieu d'être convertie à chaque appel.
 * Modèle documenté par Supabase : https://supabase.com/docs/guides/api/rest/generating-types
 */

type ClientRef = { raison_sociale: string } | null

/** Retour de `contexte_utilisateur` : rôles, profil, organisation et permissions en un aller-retour. */
export type ContexteUtilisateur = {
  roles: {
    role: AppRole
    department_id: string | null
    organization_id: string
    organizations: { id: string; nom: string; sigle: string | null } | null
  }[]
  profil: TablesGenerees<"profiles"> | null
  organisation: TablesGenerees<"organizations"> | null
  permissions: string[] | null
  departements: { id: string; code: string; nom: string }[]
}

/** Retour de `donnees_accueil` : blocs du tableau de bord, filtrés par la base selon les droits. */
export type DonneesAccueil = {
  dossiers: {
    id: string
    numero: string
    statut: DossierStatut
    service: string
    date_reception: string
    responsable_id: string | null
    coresponsable: boolean
    clients: ClientRef
  }[] | null
  verifs: {
    id: string
    decision: "accepte" | "complement_requis" | "refuse"
    dossiers: { id: string; numero: string; clients: ClientRef }
  }[] | null
  devis_a_valider: {
    id: string
    numero: string
    version: number
    total_ttc_usd: number
    dossier_id: string
    dossiers: { numero: string; clients: ClientRef }
  }[] | null
  devis_a_envoyer: {
    id: string
    numero: string
    version: number
    statut: string
    depasse_seuil: boolean
    total_ttc: number
    devise: string
    dossier_id: string
    dossiers: { numero: string; clients: ClientRef }
  }[] | null
  factures: {
    id: string
    type: string
    statut: string
    solde_du: number | null
    devise: string
    taux_cdf: number
    echeance: string | null
  }[] | null
  notifications: { id: string; titre: string; message: string | null; lien: string | null }[]
  indicateurs: Indicateurs | null
  missions_jour: MissionResume[] | null
  reserves_echeance: { id: string; description: string; date_limite: string; dossier_id: string; numero: string }[] | null
  points_retard: { id: string; numero: string; client: string | null; dernier_point: string | null; depuis: string }[] | null
}

type ObjetSignable = "devis" | "pv_lancement" | "pv_reception"

/** Retour de `lien_signature_info` : un lien inconnu ne renvoie que le motif du refus. */
export type LienSignatureInfo =
  | {
      valide: boolean
      raison: string | null
      objet_type: ObjetSignable
      objet_id: string
      dossier_id: string
      organization_id: string
    }
  | { valide: false; raison: string }

/** Retour de `enregistrer_point_avancement`. */
export type PointAvancement = {
  id: string
  email_statut: string
  destinataire: string | null
  dossier: string
  client: string
  organisation: string
}

export type Database = MergeDeep<
  DatabaseGeneree,
  {
    public: {
      Tables: {
        f03_versions: { Row: { contenu: ContenuF03 } }
      }
      Functions: {
        contexte_utilisateur: { Returns: ContexteUtilisateur }
        donnees_accueil: { Returns: DonneesAccueil }
        droits_dossier: { Returns: DroitsDossier }
        enregistrer_point_avancement: { Returns: PointAvancement }
        envoyer_devis: { Returns: { devis_id: string; numero: string; version: number; token: string } }
        lien_signature_info: { Returns: LienSignatureInfo }
        mes_missions: { Returns: MissionResume[] }
        mission_detail: { Returns: FicheMission | null }
        rapport_indicateurs: { Returns: Indicateurs }
        rapport_tendances: { Returns: Tendances }
        signer_par_lien: {
          // inet : PostgREST accepte l'adresse en texte ou null
          Args: { p_ip: string | null }
          Returns: { objet_type: ObjetSignable; objet_id: string; dossier_id: string; signature_id: string }
        }
        // dossier_stockage : préfixe {organisation}/{numéro} du compartiment « dossiers »
        supprimer_dossier: { Returns: { numero: string; dossier_stockage: string } }
      }
    }
  }
>

type SchemaPublic = Database["public"]

/** Ligne d'une table, colonnes jsonb typées comme ci-dessus. */
export type Tables<T extends keyof SchemaPublic["Tables"]> = SchemaPublic["Tables"][T]["Row"]
