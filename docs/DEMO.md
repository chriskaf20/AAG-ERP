# Démonstration de l’ERP Atlas — 10 minutes

URL : https://aag-erp.vercel.app · Organisation : **ATLAS AFRICA GROUP SARL**
Comptes : `gerant@`, `dir.commercial@`, `daf@`, `resp.dossier@`, `agent.terrain@` (domaine `atlas-erp.test`, mot de passe communiqué à part).
Conseil : un navigateur ou une fenêtre privée par compte ; le compte agent sur un téléphone.

## Dossiers préparés

| Dossier | Client | Étape | À montrer |
|---|---|---|---|
| AAG-2026-001, 002, 010 | divers | Nouveau | Réception F-01 |
| AAG-2026-003, 006 | divers | En vérification | Fiche F-02 |
| AAG-2026-004 | Résidence Hôtelière du Kenya | Complément requis | Pièces demandées |
| AAG-2026-005 | Centre Médical Bel-Air | Accepté, devis envoyé | Signature à distance du devis |
| AAG-2026-007 / 008 | — | Refusé / classé sans suite | Motif obligatoire |
| AAG-2026-009 | Centre Médical Bel-Air | Devis envoyé | Devis signés |
| AAG-2026-011 | Centre Médical Bel-Air | En cours | Mission terrain **du jour**, point d’avancement |
| AAG-2026-012 | Résidence Hôtelière du Kenya | Réceptionné à facturer | PV F-06, réserve levée avec justificatif, **solde brouillon 2 030 USD** |
| AAG-2026-013 | Katanga Cuivre Ressources | Clôturé | Circuit complet, avis client 5/5 |

## Scénario

1. **Gérant — vue d’ensemble (2 min)**
   - Tableau de bord : indicateurs, alertes, devis à valider.
   - Dossiers : vue kanban, un dossier par étape du circuit.
   - Ouvrir **AAG-2026-013** : historique des statuts, devis signé, acompte et solde normalisés et payés, PV de réception, avis client. Télécharger le PDF de la facture et du reçu.
2. **Directeur commercial — commercial (1 min 30)**
   - Clients : fiches et contacts.
   - Devis et catalogue de services (prix indicatifs « à valider »).
   - Rapports : chiffre d’affaires et marges.
3. **Responsable de dossier — exécution (2 min 30)**
   - **AAG-2026-005** : devis envoyé ; copier le lien de signature (ou le régénérer) et le faire signer sur un téléphone, comme le ferait le client.
   - **AAG-2026-011** : missions, agent affecté, point d’avancement hebdomadaire ; tenter « Livré » → refusé tant que le rapport n’est pas signé (règle bloquante en base).
4. **Agent terrain — téléphone (2 min)**
   - Mes missions → « Désinfection des salles de soins » (aujourd’hui).
   - Rapport d’intervention : travaux, deux photos, position GPS, signature du client au doigt.
   - Ouvrir le PDF du rapport.
5. **DAF — facturation (2 min)**
   - **AAG-2026-012** : solde brouillon de 2 030 USD calculé automatiquement (devis 2 900 − acompte 870).
   - « Actualiser le montant », puis émettre (le montant affiché est confirmé), normaliser e-DEF, enregistrer le paiement, télécharger le reçu.
   - Montrer qu’une clôture sans avis client ou avec un montant restant à facturer est refusée.

6. **Gérant — personnel (bonus, 1 min)**
   - Employés : EMP-0001 Patrick Ngoy, chauffeur ; alerte « permis à renouveler » (moins de 30 jours).
   - Fiche : apte à conduire (permis + aptitude médicale valides), contrat, salaire visible seulement pour gérant, RH et DAF.
   - Sortie d'un employé : rôles retirés et connexion bloquée après confirmation.

## Messages clés

- Les règles bloquantes du circuit sont dans la base : aucun écran ne peut les contourner.
- Chaque utilisateur ne voit que ce que son rôle autorise (l’agent ne voit que ses missions).
- Documents signés figés, numérotation sans trou (DEV, FAC, AV, REC), normalisation DGI.

## À venir (non montré)

AAG Mobilité, AAG Cleaning, Digital et LED, pointage et congés, mode hors ligne, tableaux de bord par rôle, export comptable, WhatsApp.
