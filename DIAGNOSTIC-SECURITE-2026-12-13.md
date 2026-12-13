# Diagnostic des alertes Supabase du 13 décembre 2026

Projet Atlas Africa Group, version `adb4e17`, dernière migration `20261213060422`. Ce document décrit l’état avant correction. La comparaison des noms de fonctions du fichier transmis et du conseiller Supabase retrouve les mêmes 102 fonctions. La 103ᵉ alerte concerne le service d’authentification.

## Priorités

1. Isoler les quatre fonctions de rattachement au dossier `devis_dossier`, `facture_dossier`, `contrat_dossier` et `pv_reception_dossier`. Les politiques utilisent ces fonctions sans que l’interface ait besoin de les appeler directement.
2. Réduire les droits sur les dix fonctions de la première section. Vérifier séparément les deux anciens parcours de comptes.
3. Pour les appels nécessaires, conserver les types des paramètres, les valeurs par défaut, les résultats et les droits propres à chaque rôle. Vérifier les refus entre organisations, entre départements et entre clients du portail.
4. Rejouer les tests hors production, notamment le refus avant changement du mot de passe, la double authentification, le cumul des rôles et la création de comptes multi-départements. Contrôler ensuite les avis de sécurité.

## Interprétation

Le conseiller signale des droits d’exécution accordés au rôle technique des utilisateurs connectés. Une alerte ne démontre pas un accès indu aux données. Les 102 fonctions ont un chemin de recherche configuré. Aucune alerte de ce type ne concerne le rôle anonyme.

Les colonnes RLS et Tests comptent les politiques dépendantes et les fichiers de tests mentionnant explicitement le nom de la fonction. Un zéro ne permet pas d’exclure un usage indirect. Les références proviennent du code applicatif, des fonctions Edge et du catalogue PostgreSQL. Les intégrations hors du dépôt ne sont pas couvertes.

Sept fonctions référencées par le code n’ont pas de mention directe dans les tests analysés. Il faut notamment couvrir la modification des clients, les droits du dossier, les versions et refus de devis, les liens de signature, les comptes du portail et les indicateurs.

## Accès directs à réexaminer (10)

Retirer le droit d’exécution directe une fois les usages indirects et les intégrations externes vérifiés. Les fonctions utilisées par d’autres traitements doivent rester disponibles pour leur propriétaire.

| Fonction | RLS | Tests | Exemple de fichier applicatif |
|---|---:|---:|---|
| `can_see_finance` | 0 | 0 | — |
| `devis_totaux` | 0 | 0 | — |
| `domaine_test_tolere` | 0 | 0 | — |
| `est_gerant` | 0 | 0 | — |
| `facture_totaux` | 0 | 0 | — |
| `has_dept_role` | 0 | 0 | — |
| `has_role_global` | 0 | 0 | — |
| `is_direction` | 0 | 0 | — |
| `role_a` | 0 | 0 | — |
| `role_effectif` | 0 | 0 | — |

## Anciens parcours de comptes (2)

Conserver le parcours courant à plusieurs départements via `preparer_compte_atlas`. Vérifier les invitations en attente et les tests historiques avant de fermer les anciens points d’entrée.

| Fonction | RLS | Tests | Exemple de fichier applicatif |
|---|---:|---:|---|
| `preparer_creation_compte` | 0 | 1 | — |
| `preparer_invitation` | 0 | 2 | — |

## Règles d’accès et fonctions internes (34)

Isoler ces fonctions de l’API en conservant les appels internes et les règles de sécurité par ligne (RLS). Contrôler les références qualifiées dans les autres fonctions et les accès aux fichiers.

| Fonction | RLS | Tests | Exemple de fichier applicatif |
|---|---:|---:|---|
| `aal_suffisant` | 54 | 1 | — |
| `achat_autorise` | 1 | 2 | — |
| `can_edit_dossier` | 9 | 0 | — |
| `can_see_client` | 3 | 1 | — |
| `can_see_dossier` | 4 | 0 | — |
| `can_write_clients` | 1 | 0 | — |
| `contrat_dossier` | 5 | 0 | — |
| `devis_dossier` | 5 | 0 | — |
| `dossier_mission_membre` | 1 | 0 | — |
| `dossier_perm` | 65 | 2 | — |
| `dossier_visible_interne` | 8 | 0 | — |
| `est_mon_employe` | 3 | 0 | — |
| `facture_dossier` | 1 | 0 | — |
| `has_permission` | 54 | 6 | — |
| `has_role` | 7 | 4 | — |
| `is_finance` | 8 | 0 | — |
| `is_internal` | 3 | 1 | — |
| `mes_permissions` | 0 | 2 | — |
| `mission_gestion` | 2 | 0 | — |
| `mission_membre` | 2 | 1 | — |
| `mission_redaction` | 4 | 1 | — |
| `mission_visible` | 4 | 0 | — |
| `peut_rediger_f03` | 1 | 0 | — |
| `peut_sur` | 3 | 0 | — |
| `peut_valider_f03` | 1 | 0 | — |
| `portail_fichier_autorise` | 1 | 0 | — |
| `pv_reception_dossier` | 6 | 0 | — |
| `rapport_redaction` | 4 | 0 | — |
| `rapport_visible` | 3 | 0 | — |
| `reserve_justificatif_depot` | 2 | 0 | — |
| `storage_client_acces` | 3 | 0 | — |
| `storage_dossier_acces` | 3 | 0 | — |
| `storage_terrain_acces` | 3 | 2 | — |
| `user_org_ids` | 4 | 0 | — |

## Appels de l’ERP (56)

Conserver les signatures nécessaires aux écrans, vérifier les droits dans chaque traitement et privilégier les droits de l’appelant. Quand des privilèges élevés restent nécessaires, isoler le traitement et vérifier l’autorisation métier côté base.

| Fonction | RLS | Tests | Exemple de fichier applicatif |
|---|---:|---:|---|
| `actualiser_facture_solde` | 0 | 1 | `app/(app)/finance/actions.ts` |
| `alertes_rh` | 0 | 1 | `app/(app)/rh/page.tsx` |
| `change_dossier_status` | 0 | 8 | `app/(app)/dossiers/actions.ts` |
| `client_modifiable` | 9 | 0 | `app/(app)/clients/[id]/page.tsx` |
| `compte_desactive` | 1 | 1 | `lib/supabase/proxy.ts` |
| `compte_restreint` | 118 | 2 | `app/(auth)/connexion/actions.ts` |
| `consigner_accord_f03` | 0 | 1 | `app/(app)/f03/actions.ts` |
| `creer_facture_depuis_devis` | 0 | 5 | `app/(app)/finance/actions.ts` |
| `creer_lien_pv` | 0 | 1 | `app/(app)/finance/actions.ts` |
| `creer_lien_pv_reception` | 0 | 2 | `app/(app)/dossiers/[id]/reception-actions.ts` |
| `decider_f03` | 0 | 1 | `app/(app)/f03/actions.ts` |
| `dossiers_f03` | 0 | 1 | `app/(app)/f03/page.tsx` |
| `droits_dossier` | 0 | 0 | `lib/permissions.ts` |
| `emettre_avoir` | 0 | 5 | `app/(app)/finance/actions.ts` |
| `emettre_facture` | 0 | 6 | `app/(app)/finance/actions.ts` |
| `employe_peut_conduire` | 0 | 1 | `app/(app)/rh/[id]/page.tsx` |
| `enregistrer_bon_commande` | 0 | 4 | `app/(app)/achats/actions.ts` |
| `enregistrer_f03` | 0 | 1 | `app/(app)/f03/actions.ts` |
| `enregistrer_point_avancement` | 0 | 1 | `app/(app)/dossiers/[id]/execution-actions.ts` |
| `enregistrer_sortie_employe` | 0 | 1 | `app/(app)/rh/actions.ts` |
| `envoyer_devis` | 0 | 7 | `app/(app)/finance/actions.ts` |
| `erreurs_recentes` | 0 | 1 | `app/(app)/admin/erreurs/page.tsx` |
| `etat_sauvegardes` | 0 | 1 | `app/(app)/tableau-de-bord/page.tsx` |
| `forcer_reinitialisation` | 0 | 1 | `app/(app)/admin/actions.ts` |
| `lever_reserve` | 0 | 1 | `app/(app)/dossiers/[id]/reception-actions.ts` |
| `marquer_facture_remise` | 0 | 1 | `app/(app)/finance/actions.ts` |
| `mes_missions` | 0 | 1 | `app/(app)/missions/page.tsx` |
| `mission_detail` | 0 | 2 | `lib/pdf/donnees.ts` |
| `mot_de_passe_change` | 0 | 4 | `app/(auth)/changer-mot-de-passe/actions.ts` |
| `normaliser_facture` | 0 | 6 | `app/(app)/finance/actions.ts` |
| `nouvelle_version_devis` | 0 | 0 | `app/(app)/finance/actions.ts` |
| `nouvelle_version_rapport` | 0 | 2 | `app/(app)/missions/actions.ts` |
| `portail_comptes_gerant` | 0 | 0 | `app/(app)/clients/[id]/comptes-portail.tsx` |
| `portail_document_fichier` | 0 | 1 | `app/portail/documents/[id]/route.ts` |
| `portail_documents` | 0 | 1 | `app/portail/documents-partages.tsx` |
| `portail_dossiers` | 0 | 2 | `app/portail/page.tsx` |
| `portail_lier_compte` | 0 | 1 | `app/(app)/documents/actions-portail.ts` |
| `portail_partager_document` | 0 | 1 | `app/(app)/documents/actions-portail.ts` |
| `preparer_modification_compte` | 0 | 2 | `lib/gestion-compte.ts` |
| `rapport_indicateurs` | 0 | 0 | `lib/indicateurs.ts` |
| `receptionner_achat` | 0 | 3 | `app/(app)/achats/actions.ts` |
| `refuser_devis` | 0 | 0 | `app/(app)/finance/actions.ts` |
| `refuser_reception` | 0 | 2 | `app/(app)/dossiers/[id]/reception-actions.ts` |
| `regenerer_lien_devis` | 0 | 0 | `app/(app)/finance/actions.ts` |
| `remplacer_bon_commande` | 0 | 2 | `app/(app)/achats/actions.ts` |
| `signer_pv` | 0 | 2 | `app/(app)/finance/actions.ts` |
| `signer_pv_reception` | 0 | 3 | `app/(app)/dossiers/[id]/reception-actions.ts` |
| `signer_rapport` | 0 | 2 | `app/(app)/missions/actions.ts` |
| `soumettre_devis` | 0 | 1 | `app/(app)/finance/actions.ts` |
| `stock_choisir_emplacement_defaut` | 0 | 1 | `app/(app)/stock/actions.ts` |
| `stock_mouvement` | 0 | 1 | `app/(app)/stock/actions.ts` |
| `telecharger_sauvegarde` | 0 | 1 | `app/sauvegardes/[jour]/route.ts` |
| `transition_bon_commande` | 0 | 4 | `app/(app)/achats/actions.ts` |
| `valider_devis` | 0 | 4 | `app/(app)/finance/actions.ts` |
| `valider_rapport` | 0 | 3 | `app/(app)/missions/actions.ts` |
| `valider_verification` | 0 | 1 | `app/(app)/dossiers/actions.ts` |

## Mots de passe

La [protection Supabase contre les mots de passe compromis](https://supabase.com/docs/guides/auth/password-security) exige le forfait Pro ou supérieur. Aucun changement de forfait n’a été effectué. Le changement obligatoire à la première connexion ne protège pas contre l’utilisation d’un mot de passe initial partagé avant la première connexion du titulaire. Privilégier un secret initial unique et temporaire par compte.

Les recommandations suivent les guides Supabase sur les [fonctions PostgreSQL](https://supabase.com/docs/guides/database/functions) et la [sécurité par ligne](https://supabase.com/docs/guides/database/postgres/row-level-security).
